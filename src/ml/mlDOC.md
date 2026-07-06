# GOAL
--
The ML predictive model, AKA Argus' goal is to notice what is behaving abnormally and why, explicitly before it turns into lag or something that hinders the computer's computational performance. 

It works via a "Three legged stool":
- The anomaly detector (Unsupervised Anomaly forest)
- Risk Evaluator (A rule based algorithm "anti-virus")
- Policy Engine (Rule based Algorithm that determines what happens after the anomaly detector's prediction is recieved)

#### Features
-- 
A feature is just a number that describes a moment for one process. Raw telemetry only gives us two honest numbers: CPU usage and RAM usage. On their own those are weak — a game using lots of CPU is normal, not a problem. So we engineer better clues out of them:

Share (CpuShare, RamShare) — this process's slice of the whole system's load. "Is it using 5% of the machine, or 90%?"
Rate (CpuRate, RamRate) — how fast usage is changing per second. Like a speedometer. A flat 2 GB is calm; 2 GB climbing fast is interesting. Rates are heavy-tailed (normal RamRate spikes to ~1,886), so before feeding the forest they're compressed with a signed log — keeps the ordering, tames the extremes so they can't dominate the forest's splits.
Acceleration (CpuAccel, RamAccel) — Is the speedometer needle itself climbing? This is the difference between "cruising at high speed" (fine) and "flooring the accelerator" (about to spike). We *thought* this would be our main predictive clue — but the lead-time test proved instantaneous acceleration is too noisy to predict with (see "Predictiveness" below). Since it carried no signal, it was pure noise diluting the forest's splits — so accel is NO LONGER fed to the model at all (explore.py still computes it for the offline analysis scripts). The real predictive signal turned out to be the Z-climb.
System rate (SystemCpuRate, SystemRamRate) — is the whole machine ramping, or just this one process? Tells "everything's busy" apart from "this one thing is misbehaving." Log-compressed like the per-process rates.
### Z - Score
--
This is the key idea, so slow down here. CpuZ / RamZ don't measure "big" — they measure "unusual for this specific program."

Think of it like grading each app on its own curve. We learn each program's personal normal (its average, and how much it usually wobbles). Then a Z-score says how many steps away from its own normal a reading is.

Chrome using 1 GB → totally normal for Chrome → Z near 0.
Notepad suddenly using 1 GB → wildly abnormal for Notepad → huge Z.
In your real data, rider64 showed up at 53 sigma — meaning "Rider is using 53 steps more CPU than Rider ever normally does." That's not "Rider is heavy" (it always is); it's "Rider is being weird." That distinction is the whole point — we don't want to flag heavy apps, we want to flag out-of-character behaviour.

(Small detail: when we learn each app's "normal", we ignore its most extreme 1% of readings — otherwise a genuine leak would poison the very baseline meant to catch it.)

# The Model
--

The model works by utilizing isolation forest which repeatedly splits the plotted graph to find points that sit out in empty or relatively empty spaces, labelling them as an anomaly.

iso_score > = more normal
iso_score < = weirder

The forest is fit in TWO passes. Our data isn't perfectly clean (~0.4–2.5% of it is real anomalies — contamination.py), and a forest that learns from dirty data learns that dirt as "normal". So: fit once, drop the rows that first forest + the z-rules flag as dirty, then fit the final forest on the cleaned remainder. The final threshold is still calibrated against ALL real readings, so the flag rate stays ~1%.

#### The threshold: where we draw the line

The score is a spectrum, so we need a cutoff. We pick the worst 1% (IF_PERCENTILE = 1). Anything in the most-anomalous 1% of all readings gets flagged. This is a dial, not a law — turn it down for fewer, higher-confidence alerts; up for more sensitivity.

One global cutoff has a fairness problem though: falsecheck.py showed the false alarms concentrate in a few heavy apps (Code, chrome, a game) whose *everyday* behaviour the forest finds weird. So each program with enough history (500+ rows) also gets its OWN cutoff — its personal 1st percentile — and we use the stricter of the two (per-name capped at the global, never looser). A heavy app is then graded against its own curve at the forest level too, the same way Z already grades it for level. Real faults still get caught: the z-rules below don't care about the forest cutoff at all.

Isolation Forest looks at all clues together and averages them. That has a weakness: a pure memory leak moves only RAM and leaves everything else calm, so the "average" can wash it out. So we bolt on one hard rule: if RAM is >8 steps above the app's own normal, flag it — no matter what the forest thinks. We first thought this had to be RAM-only (CPU seemed too jumpy), but the data disproved that: CpuZ>8 fires on only 0.43% of real rows, and the forest catches only ~12% of developed CPU spikes on its own. So there's a matching CPU rule (CpuZ > 8) too. Together the two z-rules pushed detection recall to 100% on developed faults.

A single weird reading might just be noise — one hiccup. What we actually care about is a problem that sticks around and grows. So the "rolling score" averages a process's anomaly score over its last ~10 readings.

Our whole approach assumes "the data we learn 'normal' from is mostly actually normal." If it were secretly full of anomalies, the model would learn that garbage as normal.

# Predictiveness — the whole point (and what we learned)
--
Argus is meant to warn *before* lag, not just report it. Testing that honestly (leadtime.py) gave a blunt answer:

**Instantaneous rate/acceleration CANNOT predict.** Normal rate/acceleration are wildly noisy — real RamRate spikes as high as ~1,886 during totally normal use. A leak that's only just starting looks tame next to that noise, so the forest can't tell them apart early. The only clean signal is the *level* (Z), and the level is only high once it's already too late. Even a fully-consistent accelerating leak fired 2 ticks *after* it was already visible.

**Persistence CAN predict.** The fix (persistence.py) is to stop looking at a single instant and instead ask: *has this program's Z been climbing steadily over the last 10 ticks?* One fast tick is noise; a sustained, one-directional climb is not. That is the `RamZClimb` / `CpuZClimb` feature — the least-squares slope of Z fitted through the window's 11 points (z per tick). It used to be a simple endpoint difference (Z now minus Z ten ticks ago), but a fitted slope uses *every* point in the window, so one noisy endpoint barely moves it — steadier signal, same false-alarm budget.

Two conditions gate the climb rule firing (`predicted`):
- the slope exceeds its threshold (calibrated to the top 0.5% of real climbs), AND
- Z itself is above 2 — a Z climbing from −3 toward −1 is still *below* the app's own normal; that's recovery to baseline, not a building spike. A real leak passes 2σ long before it's visible at 5σ, so this filter costs almost no lead time and removes the silliest false positives.

Result, at a 1% false-alarm rate:
- **76% of gradual leaks caught BEFORE they become visible**, with a ~10-second head start.
- ~39% across *all* leak speeds (fast spikes drag it down — they go visible before the 10-tick window can even fill, so nobody can predict them; they just get caught reactively).

So the split is: **slow creep = predicted early (climb rule); sudden spike = reacted to (forest + z-rules).**

## Sustained gating
Even after all that, raw flags fire ~2% of the time, mostly on genuinely heavy apps (Code, chrome, a game). To hand the policy engine a cleaner signal, a flag only counts as *high-confidence* if it holds for 3 consecutive ticks (`sustained`). A real developing problem survives that; a one-off blip does not. The policy engine can act mildly on a raw flag but aggressively only on a sustained one.

# What the model returns
The model is a **diagnostician, not a decision-maker** — it never says "kill process X." Per process, per tick, it returns:
- `anomaly` — is anything wrong (yes/no)
- `iso_score` — how anomalous (lower = weirder)
- `predicted` — the climb rule fired: a spike is *building* (early warning)
- `reactive` — the forest / z-rule fired: it is *already* bad
- `sustained` — held for 3+ ticks (high-confidence)

That diagnosis goes to the Policy Engine, which combines it with the risk score and your ranked app list to pick the actual action. **Model diagnoses → policy prescribes → actuator acts.**

## Folder structure: 
--

Three groups: the real runtime files, the validation file you re-run to check quality, and the throwaway testing scripts (their findings are already written into AI_PLAN.md + memory).

### Real — keep (runtime + retraining)
explore.py → reads the raw database, builds all the features above, saves features.csv. (Prep the ingredients.)

train_model.py → fits the Isolation Forest and SAVES the whole detector into artifacts/. This is the real trainer that replaces train.py.

scorer.py → the live service. C# sends the current snapshot each tick over localhost HTTP; scorer.py computes the same features, scores them, and returns the per-process diagnosis (anomaly / predicted / reactive / sustained).

artifacts/ → the OUTPUT folder for the trained detector. It holds `opsis_detector.joblib` — a single saved bundle containing the fitted Isolation Forest, the thresholds, the rule cut-offs, and every program's learned baseline (its normal mean/std). "joblib" is just Python's standard way of saving a trained model to disk, so you don't retrain every time — scorer.py loads this file on startup instead of re-fitting on 1.5M rows. If `features.csv` is the ingredients, `artifacts/opsis_detector.joblib` is the finished, packaged detector. It's regenerated whenever you run train_model.py, so it doesn't belong in git.

### Validation — keep (re-run to prove the model still works after retraining)
evaluate.py → the report card. Builds a labelled test set and computes:
- Recall — of all real faults, what % did we catch? ("did we miss dangerous stuff?")
- False-alarm rate — of normal activity, what % did we wrongly flag? ("how annoying is it?")
- Precision — of everything we flagged, what % were real? ("when it cries wolf, is there a wolf?")
- F1 — a blended score of precision + recall.
- Predictive rate — 39% of all leaks / 76% of gradual leaks caught EARLY (the prediction number).

### Testing / feasibility — throwaway (findings recorded in AI_PLAN.md + memory)
train.py → early diagnostic printer that lists the most anomalous processes. Superseded by train_model.py.
validate.py → severity sweep: how developed must a fault be before we catch it (z = 3,5,8,12,18)?
leadtime.py → proved instantaneous features can't predict.
persistence.py → proved the Z-climb CAN predict.
contamination.py → checked the "data is mostly normal" assumption holds (~0.4–2.5%, fine).
falsecheck.py → checked where the false alarms land (concentrated in heavy apps).