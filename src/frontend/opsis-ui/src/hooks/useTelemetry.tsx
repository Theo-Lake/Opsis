import * as signalR from "@microsoft/signalr";

export const connection = new signalR.HubConnectionBuilder()
	.withUrl("http://localhost:5000/telemetry")
	.withAutomaticReconnect({ nextRetryDelayInMilliseconds: () => 3000 })
	.build();

// Retry initial connection every 3s until the backend is available.
const startConnection = async () => {
	try {
		await connection.start();
	} catch {
		setTimeout(startConnection, 3000);
	}
};

startConnection();

// Settings can mount before the initial SignalR connection succeeds. Await this instead of losing
// an invoke during backend startup; callers can coalesce stale values before sending.
export async function waitForTelemetryConnection(): Promise<void> {
	while (connection.state !== signalR.HubConnectionState.Connected) {
		await new Promise((resolve) => setTimeout(resolve, 250));
	}
}
