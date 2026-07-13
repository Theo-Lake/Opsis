"""Rebuild the detector end-to-end (pipeline.md steps 1-2):

    python retrain.py

1. explore.py     - reads the backend DB, rebuilds features.csv
2. train_model.py - fits the two-pass forest + thresholds, saves artifacts/opsis_detector.joblib
3. evaluate.py    - evaluates that retrain once and saves artifacts/model_evaluation.json

Stops at the first failing step so a broken feature build can't silently train a stale model.
Restart run.py afterwards - the server only loads the bundle at startup (pipeline.md step 3).
"""
import os
import subprocess
import sys

MODEL_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

if __name__ == "__main__":
    for step in ("explore.py", "train_model.py", "evaluate.py"):
        print(f"\n=== {step} ===", flush=True)
        if subprocess.run([sys.executable, step], cwd=MODEL_DIR).returncode != 0:
            sys.exit(f"\n{step} FAILED - stopped; the saved model was NOT updated by later steps.")
    print("\nDone. Restart run.py so the server picks up the new bundle.")
