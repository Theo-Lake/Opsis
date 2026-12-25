"""Track B step 2: localhost scoring service.

C# POSTs the current snapshot each tick (system totals + one row per process). We keep a short
per-PID history, compute the SAME features the model was trained on (z / share / squashed rate /
climb), score with the persisted forest + rules, and return per-PID flags. Diagnosis only - no
actions here.

    pip install fastapi uvicorn
    uvicorn scorer:app --port 8077
"""
import hashlib
import json
import math
import os
import subprocess
import sys
import threading
import time
from collections import defaultdict, deque
import pandas as pd
import joblib
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel

MAXGAP = 5.0                               # seconds; a bigger gap voids rates


def _bundle_root():
    """PyInstaller extracts bundled data under _MEIPASS; source runs use this file's folder."""
    return getattr(sys, "_MEIPASS", os.path.dirname(os.path.abspath(__file__)))


DATA_DIR = os.environ.get(
    "OPSIS_DATA_DIR",
    os.path.join(os.environ.get("LOCALAPPDATA", os.path.expanduser("~")), "Opsis"),
)
os.makedirs(DATA_DIR, exist_ok=True)
BUNDLED_ARTIFACTS_DIR = os.path.join(_bundle_root(), "artifacts")


def _artifact_path(name):
    writable = os.path.join(DATA_DIR, name)
    return writable if os.path.exists(writable) else os.path.join(BUNDLED_ARTIFACTS_DIR, name)


def _load_bundle():
    """Load (or reload) the persisted detector into module globals. Runs at startup and again on
    POST /retrain after retrain.py writes a fresh bundle - so a retrain needs no server restart."""
    global B, MODEL, THR, FEAT, NAME_THR, BASE, GBASE, BASE_D, K, N_SUS, CLIMB_MIN_Z, LS_W, LS_DENOM
    B = joblib.load(_artifact_path("opsis_detector.joblib"))
    MODEL, THR, FEAT = B["model"], B["threshold"], B["feature_order"]
    NAME_THR = B["name_thresholds"]            # per-program iso cutoff (stricter for heavy apps)
    BASE, GBASE = B["baselines"], B["global_baseline"]
    # Plain-dict copy of the baselines: pandas .loc costs ~0.2ms per lookup, and at ~400 processes
    # per tick that dominates scoring latency. Built once here, O(1) lookups forever after.
    BASE_D = {name: (r.cpu_mean, r.cpu_std, r.ram_mean, r.ram_std) for name, r in BASE.iterrows()}
    K = B["config"]["trend_window"]            # 10-tick climb window
    N_SUS = B["config"]["n_sustain"]           # 3 consecutive ticks
    CLIMB_MIN_Z = B["config"]["climb_min_z"]   # climb rule needs Z above this (below = not a spike)
    # Least-squares slope weights for the K+1 window points (same fit as explore.add_trend_features).
    LS_W = [i - K / 2 for i in range(K + 1)]
    LS_DENOM = sum(w * w for w in LS_W)


_load_bundle()


def _load_evaluation():
    """Load metrics only when they belong to the detector currently on disk.

    evaluate.py writes atomically, and the model hash prevents an evaluation from an older
    retrain being presented as the accuracy of a newer detector.
    """
    global EVALUATION, EVALUATION_REASON
    evaluation_path = _artifact_path("model_evaluation.json")
    model_path = _artifact_path("opsis_detector.joblib")
    try:
        with open(evaluation_path, encoding="utf-8") as source:
            evaluation = json.load(source)
        with open(model_path, "rb") as model_artifact:
            model_sha256 = hashlib.sha256(model_artifact.read()).hexdigest()
        if evaluation.get("modelArtifactSha256") != model_sha256:
            print("[metrics] model evaluation is stale; accuracy will remain unavailable", flush=True)
            EVALUATION = None
            EVALUATION_REASON = "model-evaluation-sha-mismatch"
            return
        EVALUATION = evaluation
        EVALUATION_REASON = None
    except FileNotFoundError as exc:
        print(f"[metrics] model evaluation unavailable: {exc}", flush=True)
        EVALUATION = None
        EVALUATION_REASON = "evaluation-artifact-missing"
    except (OSError, ValueError, json.JSONDecodeError) as exc:
        print(f"[metrics] model evaluation unavailable: {exc}", flush=True)
        EVALUATION = None
        EVALUATION_REASON = "evaluation-artifact-invalid"


_load_evaluation()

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


@app.get("/model-metrics")
def model_metrics():
    """Return the cached evaluation; never calculate metrics in a request."""
    if EVALUATION is None:
        raise HTTPException(status_code=404, detail=EVALUATION_REASON or "model-not-evaluated")
    return EVALUATION


def baseline(name):
    """Returns (cpu_mean, cpu_std, ram_mean, ram_std, known). `known` is False when the process
    has no per-program baseline and we fall back to the global one - its z-scores are then NOT
    'unusual for this program', just 'big', so the hard z-rules must not fire on them."""
    hit = BASE_D.get(name)
    if hit is not None:
        return (*hit, True)
    g = GBASE
    return g["cpu_mean"], g["cpu_std"], g["ram_mean"], g["ram_std"], False


def squash(x):
    """Signed log1p - the same rate compression applied at training time."""
    return math.copysign(math.log1p(abs(x)), x)


def _plot_z(z):
    """Clamp a z-score into a chart-friendly range (NaN/inf -> 0). Only for the scatter graph."""
    if z != z or z in (float("inf"), float("-inf")):
        return 0.0
    return round(max(-6.0, min(14.0, z)), 2)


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
        cm, cs, rm, rs, known = baseline(p.name)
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

        # Hard z-rules only fire for KNOWN programs - a z-score against the global fallback
        # baseline just means "bigger than the average process", not "unusual for itself", so
        # applying the rules there flags every heavy service (the false-positive flood).
        by_ram = known and ram_z > B["ram_z_rule"]
        by_cpu = known and cpu_z > B["cpu_z_rule"]
        ram_climbing = known and ram_climb > B["ram_climb_thr"] and ram_z > CLIMB_MIN_Z
        cpu_climbing = known and cpu_climb > B["cpu_climb_thr"] and cpu_z > CLIMB_MIN_Z
        # driver: which axis is responsible - the policy engine picks its action by this
        # (priority rungs slow a CPU hog; only suspend stops a RAM leak). When only the
        # forest fired, no single rule points anywhere, so the weirder axis is a best guess.
        if by_ram or ram_climbing:
            driver = "ram"
        elif by_cpu or cpu_climbing:
            driver = "cpu"
        else:
            driver = "ram" if ram_z > cpu_z else "cpu"
        pend.append((p, by_ram or by_cpu, ram_climbing or cpu_climbing, driver, cpu_z, ram_z))

        h.append({"cpu": p.cpu, "ram": p.ram, "cpu_z": cpu_z, "ram_z": ram_z, "ts": s.ts})

    # one batched forest call for the whole tick instead of one per process
    isos = MODEL.score_samples(pd.DataFrame(rows, columns=FEAT)) if rows else []
    for iso, (p, by_rule, by_climb, driver, cpu_z, ram_z) in zip(isos, pend):
        iso = float(iso)
        reactive = iso < NAME_THR.get(p.name, THR) or by_rule
        anomaly = reactive or by_climb
        streak[p.pid] = streak[p.pid] + 1 if anomaly else 0
        # cpu_z / ram_z are the axes the isolation-forest graph plots on (clamped + NaN-safe so
        # a divide-by-tiny-std can't send a point to infinity off the chart).
        out.append({"pid": p.pid, "name": p.name, "anomaly": bool(anomaly), "iso_score": round(iso, 3),
                    "predicted": bool(by_climb), "reactive": bool(reactive),
                    "sustained": bool(streak[p.pid] >= N_SUS),
                    "driver": driver if anomaly else "",
                    "cpu_z": _plot_z(cpu_z), "ram_z": _plot_z(ram_z)})

    for dead in [pid for pid in hist if pid not in live_pids]:   # forget exited processes
        hist.pop(dead, None)
        streak.pop(dead, None)

    _log_tick(out)
    return out


_retrain_lock = threading.Lock()
_retraining = False


@app.post("/retrain")
def retrain():
    """Retrain the detector (use/retrain.py: explore -> train_model), then hot-reload the fresh
    bundle in-process. The current model keeps serving /score until the swap - so no downtime."""
    global _retraining
    with _retrain_lock:
        if _retraining:
            return {"status": "busy"}          # a retrain is already running
        _retraining = True
    try:
        here = os.path.dirname(os.path.abspath(__file__))       # model/
        env = os.environ.copy()
        env["OPSIS_MODEL_OUTPUT_DIR"] = DATA_DIR
        command = (
            [sys.executable, "--opsis-retrain"]
            if getattr(sys, "frozen", False)
            else [sys.executable, "use/retrain.py"]
        )
        rc = subprocess.run(command, cwd=DATA_DIR if getattr(sys, "frozen", False) else here, env=env).returncode
        if rc != 0:
            return {"status": "failed"}         # retrain.py bailed - the old model stays live
        _load_bundle()                          # swap the new bundle in
        _load_evaluation()                      # expose the matching evaluation from this retrain
        hist.clear()                            # stored z-scores used the OLD baselines
        streak.clear()
        print("[retrain] done - model reloaded", flush=True)
        return {"status": "ok"}
    finally:
        _retraining = False


def _log_tick(out):
    """Print, each tick, exactly what Argus is diagnosing - so the run.py console shows why the
    backend acts. Only the flagged rows are printed (a clean tick is one quiet summary line)."""
    flagged = [o for o in out if o["anomaly"]]
    stamp = time.strftime("%H:%M:%S")
    if not flagged:
        print(f"[{stamp}] {len(out):>3} procs | none flagged", flush=True)
        return
    print(f"[{stamp}] {len(out):>3} procs | {len(flagged)} FLAGGED", flush=True)
    for o in sorted(flagged, key=lambda x: x["iso_score"]):
        tags = "".join(t for t, on in
                       (("R", o["reactive"]), ("P", o["predicted"]), ("S", o["sustained"])) if on)
        # S = sustained -> this is the one the backend acts aggressively on (suspend/kill)
        print(f"         -> {o['name'][:24]:<24} pid={o['pid']:<6} "
              f"driver={o['driver']:<3} [{tags:<3}] iso={o['iso_score']:+.3f}", flush=True)
