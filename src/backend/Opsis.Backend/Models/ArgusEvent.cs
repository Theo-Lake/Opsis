namespace Opsis.Backend.Models;

// One line in the Argus "Current Activity" feed.
// Kind drives the frontend presentation. Optional watchdog metadata lets the client localize the
// notification instead of displaying backend-authored English.
public record ArgusEvent(
    string Title,
    string Detail,
    string Kind,
    DateTime At,
    string? ProcessName = null,
    int? DurationMinutes = null);
