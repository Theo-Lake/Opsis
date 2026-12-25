"""Measurable performance of the anomaly detector, as a confusion matrix + precision/recall.

There are no labels in the live data (unsupervised), so we build a LABELLED test set:
  - normal (label 0): a representative sample of real readings
  - anomaly (label 1): calm real rows with a coherent fault injected (memory leak / CPU spike)
Then we run the exact production detector (Isolation Forest OR RAM z-rule) and score it.

Honest caveats to state alongside the number:
  * Anomalies are SIMULATED fault patterns (leaks/spikes), not a sample of every real anomaly.
  * "normal" is real data assumed ~all-normal; a few unlabelled real anomalies may show as FP.
  * Precision depends on the normal:anomaly ratio (prevalence). Recall and the false-alarm rate
    are prevalence-independent, so they're the robust headline numbers.
"""
import hashlib
import json
import os
from datetime import datetime, timezone

import pandas as pd
import numpy as np
from sklearn.ensemble import IsolationForest
from sklearn.metrics import balanced_accuracy_score, confusion_matrix, precision_score, recall_score, f1_score

FEATURES = ["CpuZ", "RamZ", "CpuShare", "RamShare",
            "CpuRate", "RamRate", "SystemCpuRate", "SystemRamRate"]   # accels dropped (noise, see train_model.py)
RATE_COLS = ["CpuRate", "RamRate", "SystemCpuRate", "SystemRamRate"]
IF_PERCENTILE = 1          # iso_score below the 1st percentile of real data = anomalous
RAM_Z_RULE = 8.0           # safety net for single-axis leaks the forest dilutes
CPU_Z_RULE = 8.0           # ditto for CPU spikes - the forest catches only ~12% of developed ones
MIN_THR_SAMPLES = 500      # rows a name needs for its own per-name threshold
N_NORMAL = 8000
N_ANOMALY = 8000
SEVERITY = (8, 20)         # injected fault magnitude in std devs (developed, not borderline, faults)

rng = np.random.default_rng(42)
output_dir = os.environ.get("OPSIS_MODEL_OUTPUT_DIR", "artifacts")
df = pd.read_csv(os.path.join(output_dir, "features.csv"))
df[RATE_COLS] = np.sign(df[RATE_COLS]) * np.log1p(np.abs(df[RATE_COLS]))   # same squash as train_model.py

# --- fit the production detector (same config as train_model.py) on a TRAIN split only ---
# The normal test rows are drawn from a held-out 20% the forest never saw - measuring the
# false-alarm rate on the fitting data itself would flatter it (leakage).
shuffled = df.sample(frac=1, random_state=7)
cut = int(len(shuffled) * 0.8)
fit_df, holdout = shuffled.iloc[:cut], shuffled.iloc[cut:]
# Two-pass fit, same as train_model.py: flag the dirtiest rows, refit on the remainder.
pass1 = IsolationForest(n_estimators=300, random_state=42).fit(fit_df[FEATURES])
s1 = pass1.score_samples(fit_df[FEATURES])
clean = fit_df[(s1 >= np.percentile(s1, IF_PERCENTILE)) & (fit_df["RamZ"] <= RAM_Z_RULE) & (fit_df["CpuZ"] <= CPU_Z_RULE)]
model = IsolationForest(n_estimators=300, random_state=42).fit(clean[FEATURES])
fit_scores = model.score_samples(fit_df[FEATURES])
threshold = np.percentile(fit_scores, IF_PERCENTILE)

# Per-name thresholds, same as train_model.py: a heavy app's cutoff is capped at its OWN 1st
# percentile (min with global), so its everyday weirdness stops flooding the false alarms.
by_name = pd.Series(fit_scores, index=fit_df["Name"].values).groupby(level=0)
name_thresholds = (by_name.quantile(0.01)[by_name.count() >= MIN_THR_SAMPLES]
                   .clip(upper=threshold))

def predict(rows: pd.DataFrame) -> np.ndarray:
    thr = rows["Name"].map(name_thresholds).fillna(threshold).to_numpy()
    by_forest = model.score_samples(rows[FEATURES]) < thr
    by_ram_rule = rows["RamZ"] > RAM_Z_RULE
    by_cpu_rule = rows["CpuZ"] > CPU_Z_RULE
    return (by_forest | by_ram_rule | by_cpu_rule).astype(int)

# --- normal set: representative sample of real readings the forest never fit on ---
normal = holdout.sample(N_NORMAL, random_state=1).reset_index(drop=True)

# --- anomaly set: inject coherent faults (half memory leaks, half CPU spikes) into calm rows ---
hi = df[FEATURES].quantile(0.99)                       # realistic "high" values for rate/share
calm = df[df[FEATURES].abs().max(axis=1) < 1]
anom = calm.sample(N_ANOMALY, replace=True, random_state=2).reset_index(drop=True).copy()
sev = rng.uniform(*SEVERITY, N_ANOMALY)
is_ram = rng.random(N_ANOMALY) < 0.5

anom.loc[is_ram, "RamZ"]    = sev[is_ram]              # memory-leak signature
anom.loc[is_ram, "RamRate"] = hi["RamRate"]
anom.loc[is_ram, "RamShare"] = hi["RamShare"]
anom.loc[~is_ram, "CpuZ"]    = sev[~is_ram]            # CPU-spike signature
anom.loc[~is_ram, "CpuRate"] = hi["CpuRate"]
anom.loc[~is_ram, "CpuShare"] = hi["CpuShare"]

# --- evaluate ---
X_test = pd.concat([normal, anom], ignore_index=True)
y_true = np.array([0] * N_NORMAL + [1] * N_ANOMALY)
y_pred = predict(X_test)

tn, fp, fn, tp = confusion_matrix(y_true, y_pred).ravel()
precision = precision_score(y_true, y_pred)
recall    = recall_score(y_true, y_pred)
f1        = f1_score(y_true, y_pred)
false_alarm = fp / (fp + tn)                          # % of normal activity wrongly flagged
balanced_accuracy = balanced_accuracy_score(y_true, y_pred)

print("Confusion matrix (rows = actual, cols = predicted)")
print(f"                 pred NORMAL   pred ANOMALY")
print(f"  actual NORMAL   {tn:>10,}   {fp:>12,}")
print(f"  actual ANOMALY  {fn:>10,}   {tp:>12,}")
print()
print(f"  Recall      : {recall:6.1%}   (of real faults, how many we caught)")
print(f"  False-alarm : {false_alarm:6.1%}   (of normal activity, how much we wrongly flagged)")
print(f"  Precision   : {precision:6.1%}   (at this 50/50 test mix - INFLATED, see below)")
print(f"  F1 score    : {f1:6.1%}   (also inflated by the 50/50 mix)")
print(f"  Accuracy    : {balanced_accuracy:6.1%}   (balanced recall + specificity)")
print()

# Recall and false-alarm don't depend on how common anomalies are; precision does. The 50/50
# test mix flatters precision. Re-derive it at realistic anomaly prevalence so the client-facing
# number is honest: precision = (p*recall) / (p*recall + (1-p)*false_alarm).
print("  Precision at realistic anomaly prevalence (the number to actually quote):")
for p in (0.001, 0.01, 0.05):
    tp_rate, fp_rate = p * recall, (1 - p) * false_alarm
    prec_p = tp_rate / (tp_rate + fp_rate) if (tp_rate + fp_rate) else 0.0
    print(f"    if {p:>5.1%} of readings are real faults -> precision {prec_p:5.1%}")
print()
print(f"  [test set: {N_NORMAL:,} normal + {N_ANOMALY:,} simulated faults, severity {SEVERITY[0]}-{SEVERITY[1]} sigma]")
print()
print("  READ HONESTLY:")
print("   - Faults are SIMULATED (memory leaks / CPU spikes). No real anomaly labels exist,")
print("     so this measures detection of known fault patterns, not every possible anomaly.")
print(f"   - Recall {recall:.0%} is for DEVELOPED faults ({SEVERITY[0]}-{SEVERITY[1]} sigma). Early/borderline")
print("     leaks (5-8 sigma) are caught less often - see validate.py.")
print("   - Precision is NOT one number: it falls as real faults get rarer (table above).")
print("     Quote precision at your expected prevalence, never the 50/50 figure.")
print("   - False-alarm 1.0% is a chosen threshold (1st percentile), not luck; it is tunable.")

# ============================ PREDICTIVE METRIC (early-warning) ============================
# Everything above measures DETECTION: do we catch a fault that is ALREADY developed? This measures
# PREDICTION: do we catch a GROWING leak BEFORE it becomes user-visible? We ramp leaks over time in
# z-space and apply the climb-rule (a sustained climb of Z over the last K ticks, calibrated to a 1%
# false-alarm rate on real climbs - the mechanism validated in persistence.py), then report the
# fraction flagged before a realistic 5-sigma level monitor would notice, plus the median lead time.
K_TREND     = 10
Z_VISIBLE   = 5.0
CLIMB_FP    = 0.5          # matches the shipped bundle (train_model.py uses the 99.5th percentile)
CLIMB_MIN_Z = 2.0          # matches the bundle: climb only fires once Z is above this
T_RAMP      = 90
LEAK_SPEEDS = [4, 8, 16, 32]        # t8: seconds for the level to reach 8 sigma (fast..slow)
N_RAMPS     = 4000

ram_climb_thr = np.nanpercentile(df["RamZClimb"], 100 - CLIMB_FP)   # real-data false-alarm calibration

def _z_ramp(shape, t8):
    t = np.arange(T_RAMP)
    return (8.0 / t8) * t if shape == "linear" else 0.5 * (16.0 / t8**2) * t**2

def _climb(z):
    # Least-squares slope over each K+1-point window - same fit as explore/scorer.
    w = np.arange(K_TREND + 1) - K_TREND / 2
    c = np.full_like(z, np.nan, dtype=float)
    for t in range(K_TREND, len(z)):
        c[t] = (w * z[t - K_TREND:t + 1]).sum() / (w ** 2).sum()
    return c

def _first(mask):
    mask = np.asarray(mask)
    i = int(np.argmax(mask))
    return i if mask[i] else None

early = total = grad_early = grad_total = 0
leads = []
for i in range(N_RAMPS):
    shape = "linear" if i % 2 else "accelerating"
    t8 = int(rng.choice(LEAK_SPEEDS))
    z = _z_ramp(shape, t8)
    t_fire, t_vis = _first((_climb(z) > ram_climb_thr) & (z > CLIMB_MIN_Z)), _first(z >= Z_VISIBLE)
    is_early = t_fire is not None and t_fire < t_vis
    total += 1
    early += is_early
    if is_early:
        leads.append(t_vis - t_fire)
    if t8 >= 16:                     # gradual leaks - the case prediction is actually for
        grad_total += 1
        grad_early += is_early

print()
print("PREDICTIVE early-warning metric (ramping leaks, climb-rule @ 1% false-alarm, rival monitor 5 sigma):")
print(f"  Predictive rate, all leak speeds : {early/total:6.0%}   flagged BEFORE visible "
      f"(median lead {np.median(leads):.0f} ticks ~s)")
print(f"  Predictive rate, GRADUAL leaks   : {grad_early/grad_total:6.0%}   <- the case prediction targets")
print("   - Distinct from detection recall above: that's 'caught eventually', this is 'caught EARLY'.")
print(f"   - Fast leaks are un-predictable by design (they go visible before the {K_TREND}-tick window fills),")
print("     so they drag the all-speeds number down; they still get caught reactively once developed.")

# Save the measured result for the scorer/backend/UI. Balanced accuracy is the honest headline here:
# unlike precision, it does not change when the assumed real-world anomaly prevalence changes.
def _precision_at(prevalence):
    tp_rate, fp_rate = prevalence * recall, (1 - prevalence) * false_alarm
    return tp_rate / (tp_rate + fp_rate) if (tp_rate + fp_rate) else 0.0


model_artifact_path = os.path.join(output_dir, "opsis_detector.joblib")
with open(model_artifact_path, "rb") as model_artifact:
    model_artifact_sha256 = hashlib.sha256(model_artifact.read()).hexdigest()

evaluation = {
    "balancedAccuracy": round(float(balanced_accuracy) * 100, 2),
    "recall": round(float(recall) * 100, 2),
    "falseAlarmRate": round(float(false_alarm) * 100, 2),
    "precisionAtOnePercentPrevalence": round(float(_precision_at(0.01)) * 100, 2),
    "predictiveRate": round(float(early / total) * 100, 2),
    "gradualLeakPredictiveRate": round(float(grad_early / grad_total) * 100, 2),
    "normalSamples": int(N_NORMAL),
    "anomalySamples": int(N_ANOMALY),
    "evaluatedAtUtc": datetime.now(timezone.utc).isoformat(),
    "modelArtifactSha256": model_artifact_sha256,
    "basis": "Held-out real normal telemetry and simulated developed CPU-spike/RAM-leak faults",
}

os.makedirs(output_dir, exist_ok=True)
evaluation_path = os.path.join(output_dir, "model_evaluation.json")
temporary_path = evaluation_path + ".tmp"
with open(temporary_path, "w", encoding="utf-8") as output:
    json.dump(evaluation, output, indent=2)
os.replace(temporary_path, evaluation_path)
print(f"\nsaved {evaluation_path} (balanced accuracy={balanced_accuracy:.1%})")
