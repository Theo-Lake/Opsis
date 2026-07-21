# Argus model and policy

Argus is split into diagnosis, policy, and actuation. Keeping those responsibilities separate is
a core safety and product invariant.

```text
Python scorer           PolicyEngine             ProcessManager
diagnoses behaviour  -> chooses permitted action -> performs or confirms it
```

## Diagnosis

The scorer returns a `ProcessDiagnosis` for each process. Important fields include:

- `Anomaly`: current behaviour is unusual;
- `Predicted`: a sustained Z-score climb indicates a developing problem;
- `Reactive`: the forest or hard Z rule indicates a problem already present;
- `Sustained`: the diagnosis has remained anomalous for the configured streak;
- `Driver`: CPU or RAM is the primary cause.

The scorer never chooses a process action. Its live features, thresholds, training, and streak
logic are separate from `PolicyEngine`.

## Predictiveness firewall

Argus's predictive value comes from the scorer detecting gradual CPU or RAM climbs before their
peak. Policy-side convenience features must not be counted as predicted or reactive actions.

When changing policy:

- do not rewrite diagnosis fields;
- do not alter scorer thresholds or feature computation as a side effect;
- do not change `_state`, `HOLD`, `COOLDOWN`, or streak counting unless the task explicitly owns
  the anomaly ladder;
- do not send idle convenience suspensions through predicted/reactive metrics or history;
- preserve the RAM fast path unless explicitly redesigning anomaly containment.

## Anomaly ladder

The reversible escalation ladder is:

```text
None -> BelowNormal -> Idle -> Suspended
```

An anomalous process enters at `BelowNormal`. It is held at each rung before escalating. Clean
ticks step restrictions down gradually rather than restoring full speed immediately.

RAM leaks have a fast path because lowering CPU priority does not stop memory allocation. The
current suspend shield may cap a new or recently foreground application at `Idle`; diagnosis and
ladder counters continue, so a still-anomalous process can suspend promptly when protection
expires.

## Suspend protections

There are two distinct mechanisms:

### Anomaly suspend shield

- A newly observed application is protected from anomaly suspension for two minutes.
- An application genuinely seen in the foreground within ten minutes is protected.
- A seeded foreground timestamp alone is not proof of use; foreground membership is required.
- The ladder may still use `BelowNormal` and `Idle`.
- Static-risk kills are evaluated before this shield and are unaffected.

### Suspend unused processes

This user-configured rule applies only to non-anomalous applications that have owned the
foreground and later remained unused past the chosen threshold. It has separate state and is not
part of predicted/reactive accounting. It is disabled when a mode or priority is active.

If an idle-suspended process becomes anomalous, it is resumed and handed to the anomaly ladder.

## Priorities and exclusions

- Built-in `NeverTouch` names and the backend's own PID are never managed.
- User exclusions are diagnose-only.
- Prioritized applications are protected from restriction and receive ranked priority boosts.
- A manual release forgives the PID temporarily.

These checks occur before anomaly escalation.

## Safe Mode and confirmation

`ProcessManager.AIautomation` is the action boundary:

- Safe Mode requires confirmation for normal Argus actions.
- Kills always require confirmation, even when Safe Mode is off.
- Argus enabled state and its generation are checked again after approval, preventing an old
  confirmation from acting after Argus has been turned off.
- Unanswered confirmations expire after ten minutes.

## Kill policy

Argus requests a kill only when static risk is at least 90 and the diagnosis is sustained and
reactive. The separate `ArgusKillAllowed` permission defaults off after backend startup. When kill
permission is disabled, PolicyEngine emits a one-time notice per PID and falls through to the
normal restraint ladder.

## Attribution

Executed anomaly actions use the existing action type and preserve the diagnosis's predicted
flag. Denied, expired, and policy-denied actions are recorded as denials rather than executions.
Idle convenience suspensions deliberately do not enter predicted/reactive metrics.

