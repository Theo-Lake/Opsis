"""Start the Argus scoring server - the HTTP service the C# backend polls each tick.

    python run.py

Serves scorer.py on 127.0.0.1:8077 (the address MlEndpoint.cs posts to). The trained bundle
is loaded ONCE at startup, so after a retrain (retrain.py) this must be restarted.
"""
import os
import runpy
import sys

MODEL_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, MODEL_DIR)

if __name__ == "__main__" and "--opsis-retrain" in sys.argv:
    bundle_root = getattr(sys, "_MEIPASS", MODEL_DIR)
    for step in ("explore.py", "train_model.py", "evaluate.py"):
        print(f"\n=== {step} ===", flush=True)
        try:
            runpy.run_path(os.path.join(bundle_root, step), run_name="__main__")
        except SystemExit as error:
            raise SystemExit(error.code or f"{step} failed")
    raise SystemExit(0)

if __name__ == "__main__":
    import uvicorn
    from scorer import app

    uvicorn.run(app, host="127.0.0.1", port=8077)
