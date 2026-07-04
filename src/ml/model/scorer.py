"""Track B step 2: localhost scoring service.

C# POSTs the current snapshot each tick (system totals + one row per process). We keep a short
per-PID history, compute the SAME features the model was trained on (z / share / squashed rate /
climb), score with the persisted forest + rules, and return per-PID flags. Diagnosis only - no
actions here.

    pip install fastapi uvicorn
    uvicorn scorer:app --port 8077
"""
import math
from collections import defaultdict, deque
import pandas as pd
import joblib
from fastapi import FastAPI
from pydantic import BaseModel

B = joblib.load("artifacts/opsis_detector.joblib")
MODEL, THR, FEAT = B["model"], B["threshold"], B["feature_order"]
NAME_THR = B["name_thresholds"]            # per-program iso cutoff (stricter for heavy apps)
BASE, GBASE = B["baselines"], B["global_baseline"]
K = B["config"]["trend_window"]            # 10-tick climb window
N_SUS = B["config"]["n_sustain"]           # 3 consecutive ticks
CLIMB_MIN_Z = B["config"]["climb_min_z"]   # climb rule needs Z above this (below = not a spike)
MAXGAP = 5.0                               # seconds; a bigger gap voids rates

# Least-squares slope weights for the K+1 window points (same fit as explore.add_trend_features).
LS_W = [i - K / 2 for i in range(K + 1)]
LS_DENOM = sum(w * w for w in LS_W)

hist = defaultdict(lambda: deque(maxlen=K + 1))   # per-PID recent computed rows
streak = defaultdict(int)                          # per-PID consecutive-anomaly count
sys_prev = {}                                      # last system snapshot (for system rates)
app = FastAPI()


class Sys(BaseModel):
    cpu: float          # system CPU %
    ram_pct: float      # system RAM %
    ram_used_mb: float  # system RAM used (MB) - RamShare denominator
    ts: float           # epoch seconds


class Proc(BaseModel):
    pid: int
    name: str
    cpu: float          # process CPU %
    ram: float          # process RAM (MB)


class Req(BaseModel):
    system: Sys
    processes: list[Proc]


def baseline(name):
    if name in BASE.index:
        r = BASE.loc[name]
        return r.cpu_mean, r.cpu_std, r.ram_mean, r.ram_std
    g = GBASE
    return g["cpu_mean"], g["cpu_std"], g["ram_mean"], g["ram_std"]


def squash(x):
    """Signed log1p - the same rate compression applied at training time."""
    return math.copysign(math.log1p(abs(x)), x)


@app.post("/score")
def score(req: Req):
    s = req.system
    sp = sys_prev.get("v")
    sdt = (s.ts - sp["ts"]) if sp else None
    sok = sdt is not None and 0 < sdt <= MAXGAP
    sys_cpu_rate = (s.cpu - sp["cpu"]) / sdt if sok else 0.0
    sys_ram_rate = (s.ram_pct - sp["ram_pct"]) / sdt if sok else 0.0
    sys_prev["v"] = {"cpu": s.cpu, "ram_pct": s.ram_pct, "ts": s.ts}

    live_pids, out, rows, pend = set(), [], [], []
    for p in req.processes:
        live_pids.add(p.pid)
        cm, cs, rm, rs = baseline(p.name)
        cpu_z, ram_z = (p.cpu - cm) / cs, (p.ram - rm) / rs
        cpu_share = p.cpu / max(s.cpu, 1.0)
        ram_share = p.ram / s.ram_used_mb if s.ram_used_mb else 0.0

        h = hist[p.pid]
        prev = h[-1] if h else None
        dt = (s.ts - prev["ts"]) if prev else None
        ok = dt is not None and 0 < dt <= MAXGAP
        cpu_rate = (p.cpu - prev["cpu"]) / dt if ok else 0.0
        ram_rate = (p.ram - prev["ram"]) / dt if ok else 0.0
        # climb voided if the K-tick window straddles a sampling/sleep gap (same gate as training)
        climb_ok = len(h) >= K and (s.ts - h[-K]["ts"]) <= K * MAXGAP
        if climb_ok:
            window = list(h)[-K:] + [{"cpu_z": cpu_z, "ram_z": ram_z}]
            cpu_climb = sum(w * r["cpu_z"] for w, r in zip(LS_W, window)) / LS_DENOM
            ram_climb = sum(w * r["ram_z"] for w, r in zip(LS_W, window)) / LS_DENOM
        else:
            cpu_climb = ram_climb = 0.0

        f = {"CpuZ": cpu_z, "RamZ": ram_z, "CpuShare": cpu_share, "RamShare": ram_share,
             "CpuRate": squash(cpu_rate), "RamRate": squash(ram_rate),
             "SystemCpuRate": squash(sys_cpu_rate), "SystemRamRate": squash(sys_ram_rate)}
        rows.append([f[k] for k in FEAT])

        by_ram = ram_z > B["ram_z_rule"]
        by_cpu = cpu_z > B["cpu_z_rule"]
        ram_climbing = ram_climb > B["ram_climb_thr"] and ram_z > CLIMB_MIN_Z
        cpu_climbing = cpu_climb > B["cpu_climb_thr"] and cpu_z > CLIMB_MIN_Z
        # driver: which axis is responsible - the policy engine picks its action by this
        # (priority rungs slow a CPU hog; only suspend stops a RAM leak). When only the
        # forest fired, no single rule points anywhere, so the weirder axis is a best guess.
        if by_ram or ram_climbing:
            driver = "ram"
        elif by_cpu or cpu_climbing:
            driver = "cpu"
        else:
            driver = "ram" if ram_z > cpu_z else "cpu"
        pend.append((p, by_ram or by_cpu, ram_climbing or cpu_climbing, driver))

        h.append({"cpu": p.cpu, "ram": p.ram, "cpu_z": cpu_z, "ram_z": ram_z, "ts": s.ts})

    # one batched forest call for the whole tick instead of one per process
    isos = MODEL.score_samples(pd.DataFrame(rows, columns=FEAT)) if rows else []
    for iso, (p, by_rule, by_climb, driver) in zip(isos, pend):
        iso = float(iso)
        reactive = iso < NAME_THR.get(p.name, THR) or by_rule
        anomaly = reactive or by_climb
        streak[p.pid] = streak[p.pid] + 1 if anomaly else 0
        out.append({"pid": p.pid, "name": p.name, "anomaly": bool(anomaly), "iso_score": round(iso, 3),
                    "predicted": bool(by_climb), "reactive": bool(reactive),
                    "sustained": bool(streak[p.pid] >= N_SUS),
                    "driver": driver if anomaly else ""})

    for dead in [pid for pid in hist if pid not in live_pids]:   # forget exited processes
        hist.pop(dead, None)
        streak.pop(dead, None)
    return out
