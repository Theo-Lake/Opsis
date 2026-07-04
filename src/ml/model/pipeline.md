Two entry points in use/:

- `python use/retrain.py` — full rebuild: explore.py (fresh features from the backend DB) then
  train_model.py (new bundle in artifacts/). Stops at the first failing step.
- `python use/run.py` — starts the scoring server on 127.0.0.1:8077 (what MlEndpoint.cs posts to).

The server loads the bundle once at startup: after a retrain, RESTART run.py.
