const BASE_URL = "http://localhost:5000/api/process";

export type BackendPriority = "Idle" | "BelowNormal" | "Normal" | "AboveNormal" | "High" | "RealTime";

async function post(pid: number, action: string, body?: unknown): Promise<void> {
	const res = await fetch(`${BASE_URL}/${pid}/${action}`, {
		method: "POST",
		headers: body ? { "Content-Type": "application/json" } : undefined,
		body: body ? JSON.stringify(body) : undefined,
	});
	if (!res.ok) throw new Error(`${action} failed for pid ${pid}`);
}

export function useProcessActions() {
	const suspendProcess = (pid: number) => post(pid, "suspend");
	const resumeProcess = (pid: number) => post(pid, "resume");
	const killProcess = (pid: number) => post(pid, "kill");

	const setPriority = (pid: number, priority: BackendPriority) =>
		post(pid, "setPriority", { priority });

	const restorePriority = (pid: number) => post(pid, "restorePriority");
	const openLocation = (pid: number) => post(pid, "openLocation");

	const copyPath = async (pid: number): Promise<string> => {
		const res = await fetch(`${BASE_URL}/${pid}/copyPath`, { method: "POST" });
		if (!res.ok) throw new Error(`copyPath failed for pid ${pid}`);
		const { path } = await res.json();
		if (path) await navigator.clipboard.writeText(path);
		return path ?? "";
	};

	return {
		suspendProcess,
		resumeProcess,
		killProcess,
		setPriority,
		restorePriority,
		openLocation,
		copyPath,
	};
}
