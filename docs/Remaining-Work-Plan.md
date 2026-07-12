# Opsis — Remaining Work Plan

Scope: finishing **Analytics**, wiring **Risk**, the **Telemetry retention** setting, and the
**Delete DB** / **Optimize DB** buttons. Written so you can pick up any section on its own.

---

## 0. Patterns already established (reuse these)

- **Backend endpoint → frontend hook → component.** Template = Bit 1/2 of Analytics
  (`TransportServices/AnalyticsEndpoints.cs` + `hooks/useAnalytics.tsx` + `analytics.tsx`).
- **Expensive aggregates get cached** with stale-while-revalidate. Copy
  `Services/DbStatsService.cs` (serves last snapshot instantly, refreshes in background when stale,
  ensures a `Timestamp` index). Use this for anything scanning `ProcessReadings` (~3M rows).
- **Schema changes without migrations.** The app does **not** run EF migrations at runtime. Add
  columns/tables idempotently at startup via `Storage/SchemaEnsurer.cs` (PRAGMA-check + `ALTER`/
  `CREATE TABLE IF NOT EXISTS`). Register the call in `Program.cs` after `builder.Build()`.
- **`ArgusEnabled` label** is already on every telemetry row (`StorageService` stamps it). This is
  what powers the with/without comparison.
- **Redeploy notes:** backend `.exe` is locked while running (stop it to rebuild); frontend needs a
  **hard reload** after structural changes (HMR sometimes misses them).

### Already done
- Analytics **Bit 1** (comparison tiles) + **Bit 2** (comparison charts + distributions).
- **Database page** fully wired (`/api/db/stats`, `/api/db/trends`, `/api/history/*`, cached).
- **ArgusEnabled** labeling + Worker console `Argus`/`NonArgus` log.

---

## 1. Analytics — remaining

### 1a. Fix the comparison inconsistency (small, do first)
- **Problem:** tiles use `/api/analytics/comparison` (all-time avg); line charts use
  `/api/analytics/series` (last 14 days) → they disagree (tile "−2%", chart "+4%").
- **Options:** (a) drop the two comparison line charts — the flat "without" baseline is misleading
  and the tiles + distributions already tell the story; or (b) align both to the same window.
- **Recommended:** drop the line charts, or make them show the metric over time as **one** real line
  segmented by Argus state (blue where on, red where off) instead of a fake flat baseline.
- **Proper fairness (later):** per-session normalization — group by a `Session` (see 1c), normalize
  each session by its own workload proxy, then compare. Observational, not a controlled A/B.

### 1b. Bit 3 — Maturity meter (easy, from counts)
- **Backend:** `GET /api/analytics/maturity` →
  - `baselineHours` ≈ `COUNT(CpuReadings WHERE ArgusEnabled=0) / 3600` (≈1 row/sec)
  - `daysOfData` = span between min/max `Timestamp`
  - `percentReady` = heuristic, e.g. `min(100, baselineHours/24*100)` (blend in retrain cycles later)
- **Frontend:** add `useMaturity()` to `useAnalytics.tsx`; wire `MaturityMeter` (Analytics hero area
  + the `compact` one already placed on the Argus page).

**Code — backend** (add inside `AnalyticsEndpoints.MapAnalyticsEndpoints`):

```csharp
app.MapGet("/api/analytics/maturity", async (IDbContextFactory<OpsisDbContext> factory) =>
{
    await using var db = await factory.CreateDbContextAsync();

    var baselineRows = await db.CpuReadings.CountAsync(x => !x.ArgusEnabled);
    var baselineHours = Math.Round(baselineRows / 3600.0, 1);   // ~1 row/sec

    // day span from min/max timestamp
    var min = await db.CpuReadings.MinAsync(x => (DateTime?)x.Timestamp);
    var max = await db.CpuReadings.MaxAsync(x => (DateTime?)x.Timestamp);
    var daysOfData = min is null || max is null ? 0 : (int)(max.Value - min.Value).TotalDays + 1;

    var percentReady = (int)Math.Min(100, baselineHours / 24.0 * 100);   // 24h of baseline ~= "ready"
    var confidence = percentReady switch { >= 80 => "good", >= 40 => "building", _ => "cold start" };

    return Results.Json(new { percentReady, daysOfData, baselineHours, confidence });
});
```

**Code — hook** (`useAnalytics.tsx`, reuse the shared `useJson`):

```tsx
export interface Maturity {
    percentReady: number; daysOfData: number; baselineHours: number; confidence: string;
}
export const useMaturity = () => useJson<Maturity>(`${API}/maturity`);
```

**Code — wire** (`analytics.tsx`):

```tsx
const maturity = useMaturity();
// ...
<MaturityMeter
    percentReady={maturity?.percentReady}
    daysOfData={maturity?.daysOfData}
    baselineHours={maturity?.baselineHours}
    confidence={maturity?.confidence}
/>
```

### 1c. Bit 4 — Argus action ledger (biggest lift; unlocks KPIs + cumulative + breakdown + wins)
- **Entity** `Storage/Entities/ArgusAction.cs`: `Id, Timestamp, Pid, Name, ActionType (enum:
  BelowNormal/Idle/Suspend/Resume/Kill/Boost/Restore), Driver (cpu/ram), Predicted, Reactive,
  RamFreedMb`. Add the table via `SchemaEnsurer` (`CREATE TABLE IF NOT EXISTS`).
- **Write path:** `Management/Policy/PolicyEngine.cs` — `Apply` / `StepDown` (and the boost/kill
  branches) write one row via a new `IActionLedger` that **queues off the tick thread** (never block
  scoring; batch-insert on a timer or channel). Also lets you re-back the live `Services/ArgusMetrics`
  (currently in-memory, resets on restart).
- **Endpoints** (cache the ones scanning the ledger):
  - `/api/analytics/summary` → Total Argus Actions, RAM Reclaimed (`SUM(RamFreedMb)`), CPU Hours Saved
  - `/api/analytics/reclaimed` → cumulative `RamFreedMb` per day
  - `/api/analytics/cpu-saved` → CPU-time throttled/freed per day
  - `/api/analytics/breakdown` → action-type counts (donut) + top processes by count & ramFreed (wins)
- **Frontend:** wire the 4 KPI `StatCard`s, `HistoryChart` (RAM Reclaimed cumulative),
  `ActionBreakdown` donut, `WinsTable`.

**Code — entity** (`Storage/Entities/ArgusAction.cs`):

```csharp
namespace Opsis.Backend.Storage.Entities;

public class ArgusAction
{
    public int Id { get; set; }
    public DateTime Timestamp { get; set; }
    public int Pid { get; set; }
    public string Name { get; set; } = "";
    public string ActionType { get; set; } = "";   // BelowNormal/Idle/Suspend/Kill/Boost/...
    public string Driver { get; set; } = "";        // cpu / ram
    public bool Predicted { get; set; }
    public bool Reactive { get; set; }
    public double RamFreedMb { get; set; }
}
```

Add `public DbSet<ArgusAction> ArgusActions { get; set; }` to `OpsisDbContext`, and create the table
in `SchemaEnsurer` (runs at startup, no migration):

```csharp
using var cmd = conn.CreateCommand();
cmd.CommandText = @"CREATE TABLE IF NOT EXISTS ArgusActions (
    Id INTEGER PRIMARY KEY AUTOINCREMENT,
    Timestamp TEXT NOT NULL, Pid INTEGER, Name TEXT, ActionType TEXT, Driver TEXT,
    Predicted INTEGER, Reactive INTEGER, RamFreedMb REAL)";
cmd.ExecuteNonQuery();
```

**Code — ledger service** (queue off the tick thread so scoring never blocks):

```csharp
public interface IActionLedger { void Record(ArgusAction a); }

public class ActionLedger : BackgroundService, IActionLedger
{
    private readonly Channel<ArgusAction> _ch = Channel.CreateUnbounded<ArgusAction>();
    private readonly IDbContextFactory<OpsisDbContext> _factory;
    public ActionLedger(IDbContextFactory<OpsisDbContext> f) => _factory = f;

    public void Record(ArgusAction a) => _ch.Writer.TryWrite(a);

    protected override async Task ExecuteAsync(CancellationToken ct)
    {
        await foreach (var a in _ch.Reader.ReadAllAsync(ct))
        {
            try {
                await using var db = await _factory.CreateDbContextAsync(ct);
                db.ArgusActions.Add(a);
                await db.SaveChangesAsync(ct);
            } catch { /* log */ }
        }
    }
}
// Program.cs: AddSingleton<ActionLedger>(); AddSingleton<IActionLedger>(sp => sp.GetRequiredService<ActionLedger>());
//             AddHostedService(sp => sp.GetRequiredService<ActionLedger>());
```

**Code — write from PolicyEngine** (inject `IActionLedger _ledger`, call inside `Apply`):

```csharp
_ledger.Record(new ArgusAction {
    Timestamp = DateTime.UtcNow, Pid = d.Pid, Name = d.Name,
    ActionType = level.ToString(), Driver = d.Driver ?? "",
    Predicted = d.Predicted, Reactive = d.Reactive, RamFreedMb = ramFreed,
});
```

**Code — a summary endpoint** (cache it — it scans the ledger):

```csharp
app.MapGet("/api/analytics/summary", async (IDbContextFactory<OpsisDbContext> factory) =>
{
    await using var db = await factory.CreateDbContextAsync();
    var totalActions = await db.ArgusActions.CountAsync();
    var ramReclaimedMb = await db.ArgusActions.SumAsync(a => a.RamFreedMb);
    return Results.Json(new { totalActions, ramReclaimedGb = Math.Round(ramReclaimedMb / 1024, 1) });
});
```

**Code — breakdown** (donut + wins):

```csharp
var breakdown = await db.ArgusActions.GroupBy(a => a.ActionType)
    .Select(g => new { label = g.Key, value = g.Count() }).ToListAsync();

var wins = await db.ArgusActions.GroupBy(a => a.Name)
    .Select(g => new { name = g.Key, actions = g.Count(), ramFreedMb = g.Sum(a => a.RamFreedMb) })
    .OrderByDescending(x => x.actions).Take(8).ToListAsync();
```

### 1d. Bit 5 — Efficiency Score (last; needs new collectors)
- **Sub-scores:** CPU / RAM / Thermal computable now (temp already collected). **I/O** and
  **Responsiveness** need new collectors — Worker has `//TODO add disk`; context-switch/wake-up
  counters don't exist. Ship the 3, show "—" for the other 2 until their collectors land.
- **Backend:** `Storage/Entities/EfficiencySample.cs` sampled every ~5 min (hosted service) →
  composite + sub-scores. `/api/analytics/efficiency` → `{ score, delta, history[], subScores[] }`.
- **Frontend:** wire the `EfficiencyScore` hero + the "Efficiency Score" KPI card.

---

## 2. Risk page

**What exists:** `Analysis/ProcessAnalyzer` computes `RiskScore` per process, and telemetry already
carries `riskScore` / `isSuspicious` (Overview uses them). Risk components are built as no-data
scaffolds in `components/risk/`.

### 2a. Live gauge + high-risk list (easy — data already flowing)
- Can be done **frontend-only** off `TelemetryContext`: filter `telemetry.processes` to
  `riskScore >= threshold` (e.g. 70). Or add `GET /api/risk/current`.
- `RiskGauge`: composite = weighted top-N (or count-based); label Low/Elevated/High; `activeVectors`
  = high-risk count.
- `RiskProcessList`: the filtered high-risk processes (map to its `RiskProcess` shape).

**Code — frontend-only** (`risk.tsx`, off the existing `TelemetryContext`):

```tsx
const { telemetry } = useTelemetry();
const procs = (telemetry?.processes ?? []) as any[];
const highRisk = procs.filter((p) => p.riskScore >= 70);

const score = highRisk.length
    ? Math.round(Math.max(...highRisk.map((p) => p.riskScore)))
    : 0;
const label = score >= 70 ? "Critical" : score >= 40 ? "Elevated" : "Low";

const riskProcesses = highRisk
    .sort((a, b) => b.riskScore - a.riskScore)
    .slice(0, 6)
    .map((p) => ({
        id: String(p.pid), name: p.name, pid: String(p.pid),
        meta: p.isSuspicious ? "flagged suspicious" : "elevated usage",
        level: p.riskScore >= 70 ? "critical" : p.riskScore >= 40 ? "high" : "elevated",
        score: Math.round(p.riskScore), icon: "!",
    }));

// <RiskGauge percentage={score} label={label} activeVectors={highRisk.length} />
// <RiskProcessList processes={riskProcesses} />
```

### 2b. Trend + heatmap (needs persistence)
- **Backend:** persist per-tick risk (max/avg) → daily rollup (`RiskSample` or a `DailyRollup`).
  `/api/risk/trend` (per-day score), `/api/risk/heatmap` (day → intensity bucket 0–4 from that day's max).
- **Frontend:** wire `RiskTrendGraph` + `RiskHeatMap`.

### 2c. Stat cards (needs risk events)
- **Backend:** `RiskEvent` row when a process **crosses** the high-risk threshold ("risk found");
  mark "neutralized" when the **ArgusAction ledger** (Bit 4) kills/suspends it. `/api/risk/summary`
  → Total Risks Found, High Risk Processes (current), Threats Neutralized.
- **Frontend:** wire the 3 Risk `StatCard`s.

> Note: the Risk page's stated future is a real antivirus (clamAV). This plan covers the current
> ML/heuristic risk only — the AV layer is a separate track.

---

## 3. Telemetry retention setting

**Current:** UI-only. `settings.tsx` `setRet` persists to localStorage; nothing prunes the DB.
Options include `inf` (Infinite).

- **Push the value to the backend:** add a Hub method (e.g. `SetRetentionDays(int days)` on
  `TelemetryHub`, `days <= 0` = infinite) or a POST endpoint; call it from `setRet`. Persist it in
  `MonitoringState` (and/or a small settings file so it survives restart, like `RetrainScheduler`).
- **Pruning hosted service:** a `BackgroundService` that, every N minutes, `DELETE FROM <table>
  WHERE Timestamp < cutoff` for each telemetry table when retention ≠ infinite, then `VACUUM` to
  reclaim disk. The `Timestamp` index (added by `DbStatsService`/`SchemaEnsurer`) keeps the delete cheap.
- **Frontend:** `setRet` → invoke/fetch to persist server-side (mirror how `useRetrainSchedule`
  pushes to the backend).

**Code — pruning hosted service:**

```csharp
public class RetentionPruner : BackgroundService
{
    private readonly IDbContextFactory<OpsisDbContext> _factory;
    private readonly MonitoringState _state;   // holds RetentionDays (0 = infinite)
    public RetentionPruner(IDbContextFactory<OpsisDbContext> f, MonitoringState s) { _factory = f; _state = s; }

    protected override async Task ExecuteAsync(CancellationToken ct)
    {
        while (!ct.IsCancellationRequested)
        {
            try
            {
                var days = _state.RetentionDays;
                if (days > 0)
                {
                    var cutoff = DateTime.UtcNow.AddDays(-days);
                    await using var db = await _factory.CreateDbContextAsync(ct);
                    var conn = db.Database.GetDbConnection();
                    if (conn.State != ConnectionState.Open) await conn.OpenAsync(ct);
                    foreach (var t in new[] { "CpuReadings", "RamReadings", "GpuReadings", "ProcessReadings" })
                    {
                        using var cmd = conn.CreateCommand();
                        cmd.CommandText = $"DELETE FROM {t} WHERE Timestamp < $c";
                        var p = cmd.CreateParameter(); p.ParameterName = "$c";
                        p.Value = cutoff.ToString("yyyy-MM-dd HH:mm:ss.fffffff"); cmd.Parameters.Add(p);
                        await cmd.ExecuteNonQueryAsync(ct);
                    }
                    using var vac = conn.CreateCommand(); vac.CommandText = "VACUUM"; await vac.ExecuteNonQueryAsync(ct);
                }
            }
            catch { /* log */ }
            await Task.Delay(TimeSpan.FromHours(1), ct);
        }
    }
}
```

**Code — hub method + frontend** (mirror `SetRetrainDays`):

```csharp
// TelemetryHub.cs
public Task SetRetentionDays(int days) { _state.RetentionDays = days; return Task.CompletedTask; }
```

```tsx
// settings.tsx — "inf" means never prune
const setRet = (v: string) => {
    setRetention(v); persist({ retention: v });
    connection.invoke("SetRetentionDays", v === "inf" ? 0 : Number(v)).catch(() => {});
};
```

---

## 4. Delete DB + Optimize DB (Settings buttons)

Both handlers are `TODO(logic)` in `settings.tsx` (`handleDeleteDb`, `handleOptimizeDb`); the confirm
dialogs + warnings already exist.

### 4a. Delete DB
- **Backend:** `POST /api/db/reset` → `DELETE FROM CpuReadings/RamReadings/GpuReadings/
  ProcessReadings` (and the ledger/rollup tables once they exist), then `VACUUM`. Optionally also
  reset the Argus model (delete `artifacts/opsis_detector.joblib` or call the scorer to reload a
  base model) — but that's a bigger call; the dialog already warns the model cold-starts.
- **Frontend:** `handleDeleteDb` → `fetch(POST /api/db/reset)`; on success, the DB-page hooks will
  re-fetch to zeros.
- After a wipe, invalidate `DbStatsService`'s cache (or it'll serve stale counts for up to the TTL).

**Code — endpoint:**

```csharp
app.MapPost("/api/db/reset", async (IDbContextFactory<OpsisDbContext> factory) =>
{
    await using var db = await factory.CreateDbContextAsync();
    var conn = db.Database.GetDbConnection();
    if (conn.State != ConnectionState.Open) await conn.OpenAsync();
    foreach (var t in new[] { "CpuReadings", "RamReadings", "GpuReadings", "ProcessReadings" })
    {
        using var cmd = conn.CreateCommand();
        cmd.CommandText = $"DELETE FROM {t}";
        await cmd.ExecuteNonQueryAsync();
    }
    using var vac = conn.CreateCommand(); vac.CommandText = "VACUUM"; await vac.ExecuteNonQueryAsync();
    return Results.Ok();
});
```

```tsx
// settings.tsx
const handleDeleteDb = () => {
    setShowDelete(false);
    fetch("http://localhost:5000/api/db/reset", { method: "POST" }).catch(() => {});
};
```

### 4b. Optimize DB (rollup + reclaim)
- **Backend:** `POST /api/db/optimize` → roll up rows older than a recent window into a
  `DailyRollup` table (per-day avg/peak/count per resource), `DELETE` the rolled-up raw rows, then
  `VACUUM`. Keep recent detail untouched (matches the amber dialog copy).
- This **rollup infra is shared** with Analytics history / trends — build it once.
- **Frontend:** `handleOptimizeDb` → `fetch(POST /api/db/optimize)`; refresh DB-page stats after.
- Long-running on a big DB → consider running it in the background and returning immediately, or show
  a progress/disabled state.

**Code — sketch** (roll up rows older than a keep-window, then reclaim):

```csharp
app.MapPost("/api/db/optimize", async (IDbContextFactory<OpsisDbContext> factory) =>
{
    await using var db = await factory.CreateDbContextAsync();
    var conn = db.Database.GetDbConnection();
    if (conn.State != ConnectionState.Open) await conn.OpenAsync();

    var keep = DateTime.UtcNow.AddDays(-7).ToString("yyyy-MM-dd HH:mm:ss.fffffff");

    // 1) fold old raw rows into per-day summaries (create DailyRollup via SchemaEnsurer first)
    using (var roll = conn.CreateCommand())
    {
        roll.CommandText = @"INSERT INTO DailyRollup (Resource, Day, Rows, AvgUsage, PeakUsage)
            SELECT 'cpu', date(Timestamp), COUNT(*), AVG(Usage), MAX(Usage)
            FROM CpuReadings WHERE Timestamp < $k GROUP BY date(Timestamp)";
        var p = roll.CreateParameter(); p.ParameterName = "$k"; p.Value = keep; roll.Parameters.Add(p);
        await roll.ExecuteNonQueryAsync();   // repeat per table
    }

    // 2) delete the rolled-up raw rows, 3) reclaim
    using (var del = conn.CreateCommand())
    {
        del.CommandText = "DELETE FROM CpuReadings WHERE Timestamp < $k";
        var p = del.CreateParameter(); p.ParameterName = "$k"; p.Value = keep; del.Parameters.Add(p);
        await del.ExecuteNonQueryAsync();    // repeat per table
    }
    using var vac = conn.CreateCommand(); vac.CommandText = "VACUUM"; await vac.ExecuteNonQueryAsync();
    return Results.Ok();
});
```

---

## 5. Database storage toggle (top of Database page)

**Frontend done (scaffold):** a toggle at the top of the Database page (`database.tsx`) with a badge
that shows **"Storing · Argus On"** (blue) / **"Storing · Argus Off"** (red, from
`useArgusSettings().argusEnabled`) while on, and a **"Storage off"** locked badge when off. Local
`storing` state only.

**Backend to wire:**
- Add `StorageEnabled` to `MonitoringState` (default true).
- `StorageService` skips writes when off — early-return at the top of each `Save…Async`:

```csharp
// StorageService.SaveCpuReadingAsync (and the other three)
if (!_state.StorageEnabled) return;
```

- Hub method (mirror `SetArgusEnabled`):

```csharp
// TelemetryHub.cs
public Task SetDbStorageEnabled(bool on) { _state.StorageEnabled = on; return Task.CompletedTask; }
```

- Frontend: replace the local `setStoring` with a persisted toggle that invokes it:

```tsx
const setStore = (on: boolean) => { setStoring(on); connection.invoke("SetDbStorageEnabled", on).catch(() => {}); };
```

- **Link to telemetry option:** when storage is **off**, lock the Telemetry retention `<Select>` in
  Settings (`disabled`) and show it as "locked off" — there's nothing to retain. (Storage off also
  means the Argus with/without comparison stops gaining data.)

## 6. Argus retraining indicator (Argus page)

**Goal:** while Argus is retraining, show a "Retraining…" state on the Argus page and **lock the
Argus on/off toggle** (can't flip Argus mid-retrain).

**Backend:** `Services/RetrainScheduler.cs` already kicks the scorer's `POST /retrain` (which returns
`{status:"busy"}` while running). Track an `IsRetraining` flag there and surface it — either in the
existing `retrain-schedule` snapshot or a dedicated SignalR broadcast:

```csharp
// RetrainScheduler.cs — around the retrain call
IsRetraining = true;
try { /* POST /retrain, await result */ }
finally { IsRetraining = false; }
await _hub.Clients.All.SendAsync("ArgusRetraining", IsRetraining);   // or include in the snapshot
```

**Frontend:** a hook for the flag, then gate the toggle:

```tsx
// useArgus.tsx
export function useRetraining() {
    const [retraining, setRetraining] = useState(false);
    useEffect(() => {
        connection.on("ArgusRetraining", setRetraining);
        return () => connection.off("ArgusRetraining", setRetraining);
    }, []);
    return retraining;
}
```

```tsx
// Argus page / ArgusTab
const retraining = useRetraining();
// badge:
{retraining && <span className="argus-retraining">↻ Retraining…</span>}
// lock the enable toggle (Toggle already supports `disabled`):
<Toggle on={argusEnabled} onChange={() => setArgusEnabled(!argusEnabled)} disabled={retraining} />
```

Show the countdown/last-retrain from the existing `useRetrainSchedule()` next to it.

## 7. Cross-cutting gotchas (read before wiring)

- **Historical rows default `ArgusEnabled = 1`** (SchemaEnsurer backfill). Only trust **Argus-off**
  data collected from *now on*; the comparison is meaningless until you actually run Argus off for a
  real stretch (watch the "DATA COLLECTED" allocation map — the red Off sliver must grow).
- **Label = master switch, not SafeMode.** With SafeMode on, Argus is "enabled" but auto-denies every
  action (dry-run) → effectively baseline. Consider also storing SafeMode per row, or treating
  SafeMode-on as NonArgus.
- **Observational, not controlled.** Different apps run in the on vs off periods; treat with/without
  as indicative, not proof. Per-session normalization (1c) is the fairer path.
- **Cache anything scanning `ProcessReadings`** (3M+ rows) — reuse the `DbStatsService` pattern and
  the `Timestamp` index. `GROUP BY ArgusEnabled` on the small Cpu/Ram tables is fine uncached.
- **No runtime migrations** — always use `SchemaEnsurer` for new columns/tables.

---

## Suggested order

1. Analytics **1a** (drop/relabel line charts) — quick cleanup.
2. Analytics **Bit 3** (maturity) — easy, satisfying.
3. **Risk 2a** (live gauge + list) — near-free, big visible win.
4. **Delete DB (4a)** + **retention (3)** — small, useful, self-contained.
5. **Optimize DB (4b)** + rollup infra — shared with analytics history.
6. Analytics **Bit 4** (action ledger) — unlocks KPIs/cumulative/breakdown/wins + Risk 2c.
7. Analytics **Bit 5** (efficiency) + **Risk 2b** (trend/heatmap) — last, need more infra.
