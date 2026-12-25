"""Track B step 1: fit the detector and persist everything the live scorer needs (model +
thresholds + per-program baselines). Run once: python train_model.py"""
import os
import pandas as pd
import numpy as np
import joblib
from sklearn.ensemble import IsolationForest

OUTPUT_DIR = os.environ.get("OPSIS_MODEL_OUTPUT_DIR", "artifacts")
FEATURES_CSV = os.path.join(OUTPUT_DIR, "features.csv")

# CpuAccel/RamAccel dropped: leadtime.py proved they carry no predictive signal, so in the
# forest they were pure noise dimensions diluting every split.
FEATURES = ["CpuZ", "RamZ", "CpuShare", "RamShare",
            "CpuRate", "RamRate", "SystemCpuRate", "SystemRamRate"]
# Rates are heavy-tailed (normal RamRate reaches ~1,886): raw extremes make the forest's random
# splits coarse. Signed log1p compresses the tail while keeping sign and ordering. The scorer
# applies the identical transform at inference.
RATE_COLS = ["CpuRate", "RamRate", "SystemCpuRate", "SystemRamRate"]
# A name needs this many rows before its own 1st-percentile iso score is a stable threshold.
MIN_THR_SAMPLES = 500

df = pd.read_csv(FEATURES_CSV)
df[RATE_COLS] = np.sign(df[RATE_COLS]) * np.log1p(np.abs(df[RATE_COLS]))

# --- forest + thresholds ---
# 300 trees (default 100): averages out per-tree noise so scores near the 1%-cutoff are stable
# between retrains. Costs a slower one-off fit, nothing at inference.
# Two-pass fit: the raw data is ~0.4-2.5% contaminated (contamination.py), so a first forest +
# the z-rules flag the dirtiest rows, and the final forest learns "normal" from the remainder.
pass1 = IsolationForest(n_estimators=300, random_state=42).fit(df[FEATURES])
s1 = pass1.score_samples(df[FEATURES])
clean = df[(s1 >= np.percentile(s1, 1)) & (df["RamZ"] <= 8.0) & (df["CpuZ"] <= 8.0)]
model = IsolationForest(n_estimators=300, random_state=42).fit(clean[FEATURES])

# Global threshold still calibrated on ALL real rows: "flag the weirdest 1% of reality."
scores = model.score_samples(df[FEATURES])
threshold = float(np.percentile(scores, 1))
ram_climb_thr = float(np.nanpercentile(df["RamZClimb"], 99.5))
cpu_climb_thr = float(np.nanpercentile(df["CpuZClimb"], 99.5))

# --- per-program iso thresholds (falsecheck: false alarms concentrate in a few heavy apps) ---
# For any name with enough rows, cap its threshold at its OWN 1st percentile, but never loosen
# past the global one (min of the two). Heavy apps whose everyday behaviour the forest finds
# weird get a stricter cutoff; everyone else keeps the global cutoff.
by_name = pd.Series(scores, index=df["Name"].values).groupby(level=0)
name_thresholds = (by_name.quantile(0.01)[by_name.count() >= MIN_THR_SAMPLES]
                   .clip(upper=threshold).to_dict())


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
    "name_thresholds": name_thresholds,           # Name -> stricter per-program iso cutoff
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
    # climb_min_z: the climb rule only fires once Z is above this - a slope climbing from
    # -3 toward -1 is still BELOW the app's own normal, not a building spike. A real leak
    # passes 2 sigma long before it's visible at 5, so this costs no meaningful lead time.
    "config": {"trend_window": 10, "n_sustain": 3, "min_system_cpu_percent": 1.0,
               "climb_min_z": 2.0},
}

os.makedirs(OUTPUT_DIR, exist_ok=True)
model_output_path = os.path.join(OUTPUT_DIR, "opsis_detector.joblib")
joblib.dump(bundle, model_output_path)
print(f"saved {model_output_path}  "
      f"(threshold={threshold:.3f}, ram_climb={ram_climb_thr:.3f}, "
      f"cpu_climb={cpu_climb_thr:.3f}, programs={len(baselines):,}, "
      f"per-name thresholds={len(name_thresholds):,}, "
      f"clean rows={len(clean):,}/{len(df):,})")
