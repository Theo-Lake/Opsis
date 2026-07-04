"""Start the Argus scoring server - the HTTP service the C# backend polls each tick.

    python run.py

Serves scorer.py on 127.0.0.1:8077 (the address MlEndpoint.cs posts to). The trained bundle
is loaded ONCE at startup, so after a retrain (retrain.py) this must be restarted.
"""
import os
import sys

MODEL_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.chdir(MODEL_DIR)                # scorer.py loads artifacts/opsis_detector.joblib relative to here
sys.path.insert(0, MODEL_DIR)

import uvicorn

if __name__ == "__main__":
    uvicorn.run("scorer:app", host="127.0.0.1", port=8077)
