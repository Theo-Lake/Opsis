import os
import sqlite3
import numpy as np
import pandas as pd

# Anchored to this script's folder, not the shell's cwd, so retrain.py (or a direct run from
# anywhere) always finds the backend DB and writes features.csv next to the other model files.
_HERE = os.path.dirname(os.path.abspath(__file__))
_DATA_DIR = os.environ.get(
    "OPSIS_DATA_DIR",
    os.path.join(os.environ.get("LOCALAPPDATA", os.path.expanduser("~")), "Opsis"),
)
DB_PATH = os.path.join(_DATA_DIR, "opsis.db")
FEATURES_CSV = os.path.join(_DATA_DIR, "features.csv")

# A gap larger than this between two consecutive readings for the same Pid isn't a real-time
# trend (it's a sampling gap or a sleep/wake cycle) — deltas across it get discarded, not computed.
MAX_GAP_SECONDS = 5

# Floor for the gap used as a rate denominator — guards against a near-zero gap (e.g. two
# rows landing within the same tick) blowing up into an absurd rate. Not currently observed
# in real data (StorageService dedupes by Pid per tick), but cheap insurance if that changes.
MIN_GAP_SECONDS = 0.1

# A program needs at least this many readings before its per-program baseline (mean/std) is
# trustworthy — fewer than this and the z-scores are noise, so they get dropped.
MIN_BASELINE_SAMPLES = 30

# Floor for system CPU% when used as the CpuShare denominator. When the system is nearly idle
# the raw percentage rounds toward 0, and dividing by it explodes the share into garbage
# (e.g. 7797). Treating the system as "at least 1% busy" bounds the ratio without distorting
# the normal range, where system CPU sits well above this.
MIN_SYSTEM_CPU_PERCENT = 1.0

# Window (ticks) for the rolling z-score climb - the predictive/persistence feature. ~10s at
# 1 reading/sec. Validated in persistence.py as the signal that gives lead time on slow leaks.
TREND_WINDOW = 10


def load_tables(conn: sqlite3.Connection):
    process_df = pd.read_sql_query("SELECT * FROM ProcessReadings", conn)
    cpu_df = pd.read_sql_query("SELECT Timestamp, Usage AS SystemCpuUsage FROM CpuReadings", conn)
    # UsedGb gives a real MB denominator for RamShare — process RamUsage is in MB, so dividing
    # by the system's percentage (the old denominator) was mixing units into a meaningless number.
    ram_df = pd.read_sql_query(
        "SELECT Timestamp, UsagePercentage AS SystemRamUsage, UsedGb AS SystemRamUsedGb FROM RamReadings", conn)
    #TODO: per-process GpuUsage excluded — it's a hardcoded stub returning 0.0 for everyone,
    # not a reflection of actual usage. Add it back once ETW-based per-process GPU collection
    # is implemented in ProcessCollector.cs. System-wide GpuReadings could still be added as
    # context in the meantime (see AI_PLAN.md).

    for frame in (process_df, cpu_df, ram_df):
        frame["Timestamp"] = pd.to_datetime(frame["Timestamp"], format="ISO8601")
        frame.sort_values("Timestamp", inplace=True)

    return process_df, cpu_df, ram_df


def add_system_context(process_df: pd.DataFrame, cpu_df: pd.DataFrame, ram_df: pd.DataFrame) -> pd.DataFrame:
    """Join each process row to the nearest system-wide CPU/RAM reading, and compute each
    process's share of total system load at that moment."""
    # direction="backward" (not "nearest") so a process row never joins a system reading
    # from the future — matches what's available at live inference time (no train/serve skew).
    merged = pd.merge_asof(process_df, cpu_df, on="Timestamp", direction="backward")
    merged = pd.merge_asof(merged, ram_df, on="Timestamp", direction="backward")

    # CpuShare: floor the system-CPU denominator so a near-idle system can't blow the ratio up.
    merged["CpuShare"] = merged["CpuUsage"] / merged["SystemCpuUsage"].clip(lower=MIN_SYSTEM_CPU_PERCENT)

    # RamShare: process RAM (MB) over the system's in-use RAM (UsedGb → MB) — both in MB now, so
    # this is a real "fraction of in-use memory." Guard the rare zero/NaN denominator.
    used_mb = (merged["SystemRamUsedGb"] * 1024).replace(0, pd.NA)
    merged["RamShare"] = (merged["RamUsage"] / used_mb).fillna(0)
    return merged


def add_rate_features(merged: pd.DataFrame) -> pd.DataFrame:
    """Per-Pid rate-of-change features (per second), gated against sampling/sleep gaps.

    NOTE: grouping by Pid alone is a known simplification — Windows reuses PIDs after a
    process exits, so a handful of rows could in theory splice together two unrelated
    processes that happened to share a Pid. Acceptable for now; would need a proper
    "session" boundary (e.g. a large time gap = new instance) if this graduates beyond
    an exploration script.
    """
    merged = merged.sort_values(["Pid", "Timestamp"])

    # Single grouped pass for all three diffs instead of one groupby per column.
    deltas = merged.groupby("Pid")[["Timestamp", "CpuUsage", "RamUsage"]].diff()
    time_gap = deltas["Timestamp"].dt.total_seconds()
    cpu_delta = deltas["CpuUsage"]
    ram_delta = deltas["RamUsage"]

    safe_gap = time_gap.clip(lower=MIN_GAP_SECONDS)
    merged["CpuRate"] = cpu_delta / safe_gap
    merged["RamRate"] = ram_delta / safe_gap
    merged.loc[time_gap > MAX_GAP_SECONDS, ["CpuRate", "RamRate"]] = None

    # Acceleration = rate-of-change of the rate itself (second derivative), on the same per-Pid,
    # gap-gated basis as the rates above. This is the predictive feature: a flat-but-heavy program
    # (a running game) sits at ~0 acceleration, while one *ramping* toward a spike shows positive
    # acceleration before its absolute usage looks alarming — "getting worse," not just "big now."
    # diff() naturally yields NaN for the first two rows of each Pid (accel needs three points),
    # which build_feature_table then drops.
    rate_deltas = merged.groupby("Pid")[["CpuRate", "RamRate"]].diff()
    merged["CpuAccel"] = rate_deltas["CpuRate"] / safe_gap
    merged["RamAccel"] = rate_deltas["RamRate"] / safe_gap
    merged.loc[time_gap > MAX_GAP_SECONDS, ["CpuAccel", "RamAccel"]] = None

    return merged


def add_system_rate_features(merged: pd.DataFrame, cpu_df: pd.DataFrame, ram_df: pd.DataFrame) -> pd.DataFrame:
    """Rate-of-change of the *system-wide* totals themselves, not just each process's share of
    them — distinguishes "the whole system is ramping" from "just this one process is."""
    cpu_df = cpu_df.copy()
    ram_df = ram_df.copy()

    cpu_gap = cpu_df["Timestamp"].diff().dt.total_seconds()
    ram_gap = ram_df["Timestamp"].diff().dt.total_seconds()

    cpu_df["SystemCpuRate"] = cpu_df["SystemCpuUsage"].diff() / cpu_gap.clip(lower=MIN_GAP_SECONDS)
    ram_df["SystemRamRate"] = ram_df["SystemRamUsage"].diff() / ram_gap.clip(lower=MIN_GAP_SECONDS)
    cpu_df.loc[cpu_gap > MAX_GAP_SECONDS, "SystemCpuRate"] = None
    ram_df.loc[ram_gap > MAX_GAP_SECONDS, "SystemRamRate"] = None

    # merge_asof requires the left side sorted by the join key — add_rate_features left
    # `merged` sorted by [Pid, Timestamp], not globally by Timestamp.
    merged = merged.sort_values("Timestamp")

    merged = pd.merge_asof(merged, cpu_df[["Timestamp", "SystemCpuRate"]], on="Timestamp", direction="backward")
    merged = pd.merge_asof(merged, ram_df[["Timestamp", "SystemRamRate"]], on="Timestamp", direction="backward")
    return merged


def add_process_baseline(merged: pd.DataFrame) -> pd.DataFrame:
    """Express CpuUsage/RamUsage as z-scores against each *program's* (Name's) own history,
    so 'anomaly' means 'unlike this program's normal' rather than 'large in absolute terms.'

    Baseline mean/std are computed on WINSORIZED data — each program's most extreme 1% is clipped
    to its 1st/99th percentile before the stats are taken. This is the contamination fix: the
    readings we want to detect (rare leaks/spikes) would otherwise inflate the very baseline meant
    to catch them, masking future anomalies. Clipping removes that rare tail from the baseline.

    Winsorizing (vs. the stronger median/MAD) is deliberate: many programs here are multimodal —
    a profiler or bundler sits flat at 40 MB then legitimately balloons to 1800 MB during work.
    MAD treats that regular high mode as anomalous every time; winsorizing keeps it (it's well
    inside the 99th percentile) and only trims the genuinely rare tail. The z itself is measured
    against the ORIGINAL value, so a real anomaly still lands far from the (clean) baseline.

    std_floor guards a program with near-constant usage (std ~ 0): tiny noise would otherwise
    divide into a huge fake z. A genuinely stable program that then spikes still produces a large
    z — that's the real anomaly we want to keep.
    """
    for col, z, std_floor in [("CpuUsage", "CpuZ", 0.5), ("RamUsage", "RamZ", 5.0)]:
        grouped = merged.groupby("Name")[col]
        lo = grouped.transform(lambda s: s.quantile(0.01))
        hi = grouped.transform(lambda s: s.quantile(0.99))
        winsorized = merged[col].clip(lower=lo, upper=hi)

        by_name = winsorized.groupby(merged["Name"])
        mean = by_name.transform("mean")
        std = by_name.transform("std").clip(lower=std_floor)
        count = grouped.transform("count")

        merged[z] = (merged[col] - mean) / std   # original value vs. the clean (winsorized) baseline
        merged.loc[count < MIN_BASELINE_SAMPLES, z] = None  # too few samples to trust the baseline
    return merged


def add_trend_features(merged: pd.DataFrame) -> pd.DataFrame:
    """Rolling climb of each program's z-score over the last TREND_WINDOW ticks, per Pid.
    This is the PREDICTIVE signal validated in persistence.py - a sustained monotonic climb
    (a slow leak) stands out here while the instantaneous level is still modest, which is what
    buys lead time before a spike. Gated against sampling/sleep gaps like the rate features
    (a window straddling a big time gap isn't a real trend).

    The climb is the LEAST-SQUARES slope of Z over the window's K+1 points (z per tick), not the
    old (Z[t] - Z[t-K]) / K endpoint difference. A fitted slope uses every point, so a single
    noisy endpoint barely moves it - the same false-alarm budget buys a steadier, earlier signal.
    For evenly spaced ticks the fit reduces to fixed weights: slope = sum(w_i * Z_i) / sum(w_i^2)
    with w_i = i - K/2, which vectorizes as a few shifted columns (no rolling regression needed).

    Left NaN for the first K rows of each Pid (no window yet) and NOT required by build_feature_table,
    so those rows survive - the climb-rule simply doesn't fire on them (NaN > threshold is False).
    """
    merged = merged.sort_values(["Pid", "Timestamp"])
    grp = merged.groupby("Pid")
    span = (merged["Timestamp"] - grp["Timestamp"].shift(TREND_WINDOW)).dt.total_seconds()
    too_gappy = span > TREND_WINDOW * MAX_GAP_SECONDS

    weights = np.arange(TREND_WINDOW + 1) - TREND_WINDOW / 2
    denom = float((weights ** 2).sum())
    for zcol, climbcol in [("RamZ", "RamZClimb"), ("CpuZ", "CpuZClimb")]:
        slope = sum(w * grp[zcol].shift(TREND_WINDOW - i) for i, w in enumerate(weights)) / denom
        slope[too_gappy] = None
        merged[climbcol] = slope
    return merged


def build_feature_table(merged: pd.DataFrame) -> pd.DataFrame:
    feature_cols = [
        "Pid", "Name", "Timestamp", "CpuUsage", "RamUsage", "CpuShare", "RamShare",
        "CpuRate", "RamRate", "CpuAccel", "RamAccel", "SystemCpuRate", "SystemRamRate", "CpuZ", "RamZ",
        "RamZClimb", "CpuZClimb",
    ]
    required = ["CpuShare", "RamShare", "CpuRate", "RamRate", "CpuAccel", "RamAccel",
                "SystemCpuRate", "SystemRamRate", "CpuZ", "RamZ"]
    return merged.dropna(subset=required)[feature_cols]


def main():
    with sqlite3.connect(DB_PATH) as conn:
        process_df, cpu_df, ram_df = load_tables(conn)

    merged = add_system_context(process_df, cpu_df, ram_df)
    merged = add_rate_features(merged)
    merged = add_system_rate_features(merged, cpu_df, ram_df)
    merged = add_process_baseline(merged)
    merged = add_trend_features(merged)
    features = build_feature_table(merged)

    print(f"Feature table: {features.shape}")
    print(features.describe())

    features.to_csv(FEATURES_CSV, index=False)
    print(f"Saved {FEATURES_CSV}")


if __name__ == "__main__":
    main()
