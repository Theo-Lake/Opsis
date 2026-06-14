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
