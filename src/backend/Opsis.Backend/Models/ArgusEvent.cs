namespace Opsis.Backend.Models;

// One line in the Argus "Current Activity" feed.
// Kind drives the frontend dot color: "action" | "recovery" | "flag" | "denied"
public record ArgusEvent(string Title, string Detail, string Kind, DateTime At);
