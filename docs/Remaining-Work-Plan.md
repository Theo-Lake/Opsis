# Opsis - Remaining Work Plan

This file contains only unfinished work. Completed analytics, risk, database maintenance,
localization, caching, startup behavior, and existing UI wiring have been removed.

## Status snapshot (2026-07-20)

Verified against the code. Per-section status is annotated inline below; the short version:

- **1. Policy recency protection** - NOT done, but the foreground **infrastructure** now exists
  (added by the "suspend unused" feature): `GetForegroundWindow`/`GetWindowThreadProcessId`
  P/Invokes and a per-app `_lastForegroundByApp` recency map in `PolicyEngine`. Only the
  protection **clamp** and action rules are left, so this is now a smaller job than written.
- **2. Historical app catalog** - MOSTLY DONE (`/api/process/catalog` + `useProcessCatalog`
  wired into the pickers). Spec gaps remain (see the section).
- **3a. Analytics comparison range** - NOT done.
- **3b. I/O + responsiveness** - NOT done; disk collector files exist but are unregistered.
- **3c. Risk-event history** - NOT started.
- **Policy Phase 2 / Phase 3** - NOT started.

## 0. Conventions to keep using

- Follow the existing folder structure and naming conventions.
- Keep endpoint -> hook/cache -> page/component boundaries; components should not fetch directly.
- Reuse the shared frontend query cache instead of creating page-specific fetching logic.
- Keep repeated policy/query logic in services or helpers rather than endpoints and components.
- Add SQLite schema through `SchemaEnsurer`; this project does not use runtime migrations.
- Keep long database maintenance out of HTTP request lifetimes and serialize background jobs.
- Store app preferences by stable app identity/name; use PIDs only for current Windows operations.
- Use UTC for persisted timestamps and policy recency state.

---

## 1. Policy-engine app awareness + recent-use protection - NEXT

> **Status:** Phase 1 steps 1-4 (the plumbing) are DONE - the `GetForegroundWindow` /
> `GetWindowThreadProcessId` P/Invokes and the per-app `_lastForegroundByApp` recency map exist in
> `PolicyEngine`, added by the "suspend unused processes" feature. What remains is the **protection
> clamp** (steps 5-6) and the Phase 1 action rules: today the recency map is used only to *suspend
> unused* apps, and nothing yet stops the anomaly ladder from suspending an app the user is actively
> using. Phase 2 and Phase 3 are NOT started.

### Why this is needed

`PolicyEngine.Evaluate()` currently scores and acts on individual PIDs. That is unsafe for modern
multi-process applications: the foreground window may belong to one PID while a renderer, download
worker, GPU helper, or Electron child is the PID that looks anomalous. Argus can therefore suspend
part of an application the user is actively using and leave the rest in a broken half-running state.

The first safety layer should make **policy context app-aware** while leaving anomaly detection
unchanged. The Python scorer, features, thresholds, training data, retraining, and per-PID diagnoses
must remain exactly as they are. Grouping happens only after ML returns its `ProcessDiagnosis` rows:

```text
per-PID ML diagnosis
        -> resolve application group
        -> apply recent-use safety policy
        -> allow, delay, cap, or recommend the action
        -> execute Windows actions against selected PIDs
```

This improves **action precision** without changing **model precision**. The intended trade-off is
fewer disruptive false-positive actions, at the cost of occasionally delaying a valid intervention.

### Phase 1 - foreground recency by application group (ship first)

1. Add `GetForegroundWindow` and `GetWindowThreadProcessId` P/Invokes to
   `Native/NativeMethods.cs`, following the existing `kernel32`/`ntdll` pattern. `Evaluate()` already
   runs away from the collector's critical path, so one foreground lookup per Argus tick is cheap.
2. Build an app grouping lookup from the current `ProcessCache` snapshot. For v1, use a normalized
   process name as the stable key; this matches the name-based priority/exclusion behavior already
   used by `ModesContext` and avoids PID churn:

```csharp
private static string AppKey(string name) => name.Trim().ToLowerInvariant();
```

3. Track recency by app key, not PID:

```csharp
private static readonly TimeSpan RecentUseWindow = TimeSpan.FromMinutes(10);
private readonly ConcurrentDictionary<string, DateTime> _lastForegroundByApp = new();
```

4. Each tick, resolve the foreground PID to its current app key and update that key's UTC timestamp.
   Only accept a foreground PID that exists in the current live snapshot. Build a live app-key set
   and prune missing keys in the same lifecycle cleanup area that already removes exited `_state`,
   `_boosted`, and `_demoted` entries. This prevents stale activity and PID-reuse mistakes without a
   separate cleanup service.
5. A group is recently used if **any** member owned the foreground window within ten minutes. Every
   PID in that group inherits the protection. Keep ten minutes as a policy constant initially, like
   `HOLD`/`COOLDOWN`; do not add a Settings control until behavior is validated.
6. Put the protection in one shared policy clamp used before both routes into suspension: the
   RAM-driven fast path and the normal `level++` ladder. Do not bolt the check onto only one branch.

### Phase 1 action rules

- **CPU-driven anomaly + recently used app:** allow observation and `BelowNormal`; cap automatic
  escalation at `Idle`. Do not suspend.
- **RAM-driven anomaly + recently used app:** do not automatically suspend with the evidence Opsis
  has today. `Idle` does not stop a true leak, but foreground recency alone also cannot distinguish a
  leak from a download, installation, render, compile, unpack, or export. Emit an Argus
  recommendation/warning and require approval instead of silently freezing legitimate work.
- **Kill path:** keep structurally separate. Recent use is not evidence that a high-risk process is
  safe, and the existing kill-confirmation behavior remains in force.
- **Priorities/exclusions/NeverTouch:** remain stronger protections and are checked before the
  recency clamp.
- **Future emergency override:** only bypass recent-use RAM protection after Opsis has an explicit
  system-memory emergency signal and a clearly documented threshold. Do not treat every sustained
  RAM diagnosis as an emergency.

The RAM rule intentionally favors safety. Leaving the RAM fast path completely ungated could repeat
the original failure: legitimate download/install activity can resemble sustained memory growth.
Network and disk activity are the missing signals needed to distinguish those cases confidently.

### Phase 2 - app-level policy state and coordinated actions

Do not immediately suspend every related PID. First introduce an explicit per-tick group model:

```csharp
sealed record AppGroup(
    string Key,
    string DisplayName,
    IReadOnlyList<ProcessReading> Members,
    IReadOnlyList<ProcessDiagnosis> Diagnoses);
```

Then move policy decisions toward one state per app key:

- Aggregate group RAM by summing member footprints.
- Preserve individual ML diagnoses; use the strongest anomaly/risk signal rather than averaging it
  away.
- Require a strong group signal, or multiple anomalous members, before escalating the whole app.
- Ask for one confirmation describing the application and selected members, not one popup per PID.
- Freeze the final eligible PID list at approval time, apply the action as one coordinated operation,
  and roll back/resume the same group consistently if any step fails or is denied.
- Never include protected/system PIDs. Do not group unrelated processes solely because they share a
  parent; launchers, crash handlers, updaters, and shared services need explicit member-selection
  rules.
- Keep OS operations PID-based internally (`SetPriority`, suspend, resume, kill), because that is the
  Windows primitive. App-level describes the decision and coordination boundary, not a new OS API.

Start grouping with normalized executable name because it is predictable and matches current Opsis
configuration. Improve identity later with normalized executable path and trusted product metadata.
Parent-tree grouping alone is not sufficient and can cross application boundaries. Log group keys,
members, the foreground-protection decision, and prevented escalations so behavior can be measured
before app-wide actions are enabled.

### Phase 3 - workload-aware protection

- Add disk and network activity signals.
- Protect active downloads, installs, renders, exports, compiles, and unpack operations even when the
  app has been minimized for longer than ten minutes.
- Use these signals to define the RAM emergency override and distinguish useful sustained work from
  a genuine leak.
- Consider visible-window detection only as a separately tested follow-up. `EnumWindows` requires a
  callback/marshalling path and should not be bundled into the first P/Invoke change.

### Acceptance checks

- Foreground use of one Chrome/Electron member protects sibling members sharing its app key.
- A newly reused PID never inherits another application's recent-use timestamp.
- Both suspension entry paths call the same protection clamp.
- Recently used CPU work can be lowered to `Idle` but is not suspended automatically.
- Recently used RAM growth produces a recommendation/approval path, not an automatic freeze.
- Exited app keys are pruned, and turning Argus off clears/reconciles app policy state.
- ML API payloads, model files, features, predictions, and retraining remain unchanged.

---

## 2. Historical app catalog for priorities, modes, and exclusions

> **Status:** MOSTLY DONE. `/api/process/catalog` (`ProcessEndpoints.cs`) plus the
> `useProcessCatalog` hook are wired into the mode/priority/exclusion pickers, so the acceptance
> check (add a previously observed, now-closed app) is met. Remaining spec gaps: the endpoint
> returns only `{ name }` - no normalized key, last-seen time, or is-running flag - and it queries
> `ProcessReadings` only, **not** `ProcessDailySummaries`, so an app aged out of raw readings drops
> off the picker. Also unbounded and no system-only exclusion.

Saved modes and exclusions are name-based, so they can represent an app that is not currently
running. The picker still needs a catalog that exposes those past apps.

- Add one backend app-catalog query that combines currently running apps with distinct names from
  `ProcessReadings` and `ProcessDailySummaries`.
- Return a normalized key, display name, last-seen time, and whether the app is currently running.
- Add a cached frontend hook and reuse it in priority, mode, and exclusion search.
- Deduplicate live/history results by the same normalization used by policy configuration.
- Keep saved configuration name/app-key based. Resolve matching live PIDs only when applying it.
- Exclude empty/system-only identities and keep the result bounded and indexed.

Acceptance: a previously observed but closed app can be added to a mode or exclusion, persists across
restart, and takes effect the next time the app runs.

---

## 3. Analytics correctness and missing signals

### 3a. Align comparison ranges

> **Status:** NOT done. `/api/analytics/comparison` and the distribution endpoint still aggregate
> **all-time** with no range filter, while `/api/analytics/series` honors the 1d/1w/4w range - so the
> tiles and distribution describe a different window than the chart, exactly as below.

The comparison tiles and distribution series must describe the same time range. Choose one contract
(recommended: the selected recent range) and make `/api/analytics/comparison` return all values from
that range. Labels must say what the endpoint actually measures.

### 3b. Add real I/O and responsiveness inputs

> **Status:** NOT done. `DiskCollector` / `DiskAnalyzer` / `IDiskCollector` files exist but are
> **not registered in `Program.cs`**, so nothing collects disk. The efficiency endpoint still
> hard-codes `I/O = null` and `Responsiveness = null`.

The efficiency endpoint can honestly calculate CPU, RAM, and thermal scores. I/O and responsiveness
remain unavailable until collectors exist.

- Implement disk I/O collection and decide which pressure/latency measurements map to a 0-100 score.
- Define responsiveness from measurable scheduling/latency data rather than an invented constant.
- Extend daily summaries with the sufficient statistics needed for range history.
- Keep absent sub-scores as `null`; never substitute zero for missing data.

### 3c. Accurate risk-event history

The current risk summary is useful but uses aggregate/proxy semantics. For exact "risks found" and
neutralization attribution, add a compact event record when an app crosses the risk threshold and
link a later Argus kill/suspend outcome to that event. Deduplicate repeated ticks so one sustained
incident is not counted repeatedly.

---

## 4. Suggested implementation order

1. Policy Phase 1 foreground/app recency clamp.  *(infra in place; clamp + action rules remain)*
2. Historical app catalog for priorities/modes/exclusions.  *(mostly done; spec gaps remain)*
3. Analytics comparison range correction.  *(not started)*
4. Policy Phase 2 coordinated app decisions.  *(not started)*
5. Disk/network/responsiveness collectors and workload-aware policy.  *(disk collector files exist, unregistered)*
6. Exact risk-event history.  *(not started)*
