using System.Text.Json.Serialization;

// ---- what C# SENDS to the scorer ----
public record MlScoreRequest(
    [property: JsonPropertyName("system")]    MlSystem System,
    [property: JsonPropertyName("processes")] List<MlProc> Processes);

public record MlSystem(
    [property: JsonPropertyName("cpu")]         double Cpu,          // system CPU %
    [property: JsonPropertyName("ram_pct")]     double RamPct,       // system RAM %
    [property: JsonPropertyName("ram_used_mb")] double RamUsedMb,    // system RAM used (MB)
    [property: JsonPropertyName("ts")]          double Ts);          // clock, seconds

public record MlProc(
    [property: JsonPropertyName("pid")]  int Pid,
    [property: JsonPropertyName("name")] string Name,
    [property: JsonPropertyName("cpu")]  double Cpu,                 // process CPU %
    [property: JsonPropertyName("ram")]  double Ram);               // process RAM (MB)

// ---- what C# GETS BACK per process ----
public record ProcessDiagnosis(
    [property: JsonPropertyName("pid")]       int Pid,
    [property: JsonPropertyName("name")]      string Name,
    [property: JsonPropertyName("anomaly")]   bool Anomaly,         // anything wrong
    [property: JsonPropertyName("iso_score")] double IsoScore,      // lower = weirder
    [property: JsonPropertyName("predicted")] bool Predicted,       // climb: spike building (early)
    [property: JsonPropertyName("reactive")]  bool Reactive,        // already bad (forest/z-rule)
    [property: JsonPropertyName("sustained")] bool Sustained,       // held 3+ ticks
    [property: JsonPropertyName("driver")]    string Driver,        // "ram" | "cpu" ("" if no anomaly)
    [property: JsonPropertyName("cpu_z")]     double CpuZ,          // isolation-forest graph axes
    [property: JsonPropertyName("ram_z")]     double RamZ);