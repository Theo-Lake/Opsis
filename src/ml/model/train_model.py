"""Track B step 1: fit the detector and persist everything the live scorer needs (model +
thresholds + per-program baselines). Run once: python train_model.py"""
import os
import pandas as pd
import numpy as np
import joblib
from sklearn.ensemble import IsolationForest

FEATURES = ["CpuZ", "RamZ", "CpuShare", "RamShare",
            "CpuRate", "RamRate", "CpuAccel", "RamAccel", "SystemCpuRate", "SystemRamRate"]
df = pd.read_csv("features.csv")

# --- forest + thresholds (same as train.py) ---
model = IsolationForest(random_state=42).fit(df[FEATURES])
threshold = float(np.percentile(model.score_samples(df[FEATURES]), 1))
ram_climb_thr = float(np.nanpercentile(df["RamZClimb"], 99.5))
cpu_climb_thr = float(np.nanpercentile(df["CpuZClimb"], 99.5))


# --- per-program baselines: winsorized mean/std, floored (same math as explore.add_process_baseline) ---
def baseline(col, floor):
    g = df.groupby("Name")[col]
    lo, hi = g.transform(lambda s: s.quantile(0.01)), g.transform(lambda s: s.quantile(0.99))
    stats = df[col].clip(lo, hi).groupby(df["Name"]).agg(["mean", "std"])
    stats["std"] = stats["std"].clip(lower=floor)
    return stats


baselines = (baseline("CpuUsage", 0.5).rename(columns={"mean": "cpu_mean", "std": "cpu_std"})
             .join(baseline("RamUsage", 5.0).rename(columns={"mean": "ram_mean", "std": "ram_std"})))

bundle = {
    "model": model,
    "threshold": threshold,
    "ram_z_rule": 8.0,
    "cpu_z_rule": 8.0,
    "ram_climb_thr": ram_climb_thr,
    "cpu_climb_thr": cpu_climb_thr,
    "baselines": baselines,                       # index = Name -> cpu_mean, cpu_std, ram_mean, ram_std
    "global_baseline": {                          # fallback for unseen / <30-sample programs
        "cpu_mean": float(df.CpuUsage.mean()), "cpu_std": float(max(df.CpuUsage.std(), 0.5)),
        "ram_mean": float(df.RamUsage.mean()), "ram_std": float(max(df.RamUsage.std(), 5.0)),
    },
    "feature_order": FEATURES,
    "config": {"trend_window": 10, "n_sustain": 3, "min_system_cpu_percent": 1.0},
}

os.makedirs("artifacts", exist_ok=True)
joblib.dump(bundle, "artifacts/opsis_detector.joblib")
print(f"saved artifacts/opsis_detector.joblib  "
      f"(threshold={threshold:.3f}, ram_climb={ram_climb_thr:.3f}, "
      f"cpu_climb={cpu_climb_thr:.3f}, programs={len(baselines):,})")
