import { useEffect, useState } from "react";
import { connection } from "./useTelemetry";

export type ArgusEvent = {
	title: string;
	detail: string;
	kind: "info" | "action" | "recovery" | "flag" | "denied" | "watchdog";
	at: string;
	processName?: string;
	durationMinutes?: number;
};
export type ConfirmRequest = {
	actionId: string;
	pid: number;
	decision: string;
	reason: string;
};
export type ScatterPoint = { pid: number; name: string; x: number; y: number; anomaly: boolean };
export type ScatterData = {
	points: ScatterPoint[];
	trees: number;
	found: number;
	watched: number;
};

// The desktop confirmation popups are owned by the dedicated toast-host window
// (pages/toast/ArgusToastHost.tsx) - it queues, caps, and renders them. The hooks below are
// the in-app views (Argus section feed + confirmation list) and the settings toggles.

// Current Activity feed: backlog on mount, then live pushes, capped at 10
export function useArgusFeed() {
	const [events, setEvents] = useState<ArgusEvent[]>([]);
	useEffect(() => {
		fetch("http://localhost:5000/api/argus/activity")
			.then((r) => r.json())
			.then(setEvents)
			.catch(() => {});
		const onEvent = (evt: ArgusEvent) =>
			setEvents((prev) => [evt, ...prev].slice(0, 10));
		connection.on("ArgusActivity", onEvent);
		return () => connection.off("ArgusActivity", onEvent);
	}, []);
	return events;
}

export type ArgusMetrics = {
	actionsToday: number;
	ramReclaimedMb: number;
	spikesCaught: number;
};

export type ArgusManagedProcess = {
	pid: number | null;
	name: string;
	status: "Boosted" | "Reduced" | "Suspended" | "Killed";
	count: number;
};

export function useArgusManagedProcesses() {
	const [processes, setProcesses] = useState<ArgusManagedProcess[]>([]);

	useEffect(() => {
		let stopped = false;
		let retry: ReturnType<typeof setTimeout> | undefined;
		const load = () =>
			fetch("http://localhost:5000/api/argus/managed-processes")
				.then((response) => response.ok ? response.json() : Promise.reject())
				.then((snapshot) => { if (!stopped) setProcesses(snapshot); })
				.catch(() => { if (!stopped) retry = setTimeout(load, 3000); });
		const onProcesses = (snapshot: ArgusManagedProcess[]) => setProcesses(snapshot);

		load();
		connection.on("ArgusManagedProcesses", onProcesses);
		return () => {
			stopped = true;
			if (retry) clearTimeout(retry);
			connection.off("ArgusManagedProcesses", onProcesses);
		};
	}, []);

	return processes;
}

export type ModelMetrics = {
	balancedAccuracy: number;
	recall: number;
	falseAlarmRate: number;
	precisionAtOnePercentPrevalence: number;
	predictiveRate: number;
	gradualLeakPredictiveRate: number;
	normalSamples: number;
	anomalySamples: number;
	evaluatedAtUtc: string;
	modelArtifactSha256: string;
	basis: string;
};

// Argus stat-card counters: current snapshot on mount, then live pushes as interventions land.
// The snapshot fetch retries until it succeeds - the app window often opens before the backend
// is up, and live pushes alone only arrive once an action actually fires.
export function useArgusMetrics() {
	const [metrics, setMetrics] = useState<ArgusMetrics | null>(null);
	const [refreshing, setRefreshing] = useState(true);
	const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
	useEffect(() => {
		let stopped = false;
		let retry: ReturnType<typeof setTimeout> | undefined;
		let requestsInFlight = 0;
		const load = () => {
			requestsInFlight += 1;
			setRefreshing(true);
			return (
			fetch("http://localhost:5000/api/argus/metrics")
				.then((r) => (r.ok ? r.json() : Promise.reject()))
				.then((m) => {
					if (!stopped) {
						setMetrics(m);
						setLastUpdated(new Date());
					}
				})
				.catch(() => {
					if (!stopped) {
						if (retry) clearTimeout(retry);
						retry = setTimeout(load, 3000);
					}
				})
				.finally(() => {
					requestsInFlight = Math.max(0, requestsInFlight - 1);
					if (!stopped && requestsInFlight === 0) setRefreshing(false);
				})
			);
		};
		load();
		const refreshTimer = setInterval(load, 60_000);

		const onMetrics = (m: ArgusMetrics) => setMetrics(m);
		connection.on("ArgusMetrics", onMetrics);
		return () => {
			stopped = true;
			if (retry) clearTimeout(retry);
			clearInterval(refreshTimer);
			connection.off("ArgusMetrics", onMetrics);
		};
	}, []);
	return { data: metrics, refreshing, lastUpdated };
}

// Validation metrics belong to a trained model and remain fixed until the next retrain. HTTP gives
// late-opening pages the current snapshot; SignalR updates pages that are already open.
export function useModelMetrics() {
	const [metrics, setMetrics] = useState<ModelMetrics | null | undefined>();
	const [refreshing, setRefreshing] = useState(true);
	const [lastUpdated, setLastUpdated] = useState<Date | null>(null);

	useEffect(() => {
		let stopped = false;
		let retry: ReturnType<typeof setTimeout> | undefined;
		let requestsInFlight = 0;

		const load = () => {
			requestsInFlight += 1;
			setRefreshing(true);
			return (
			fetch("http://localhost:5000/api/argus/model-metrics")
				.then(async (response) => {
					if (response.status === 204) return null;
					if (!response.ok) throw new Error(`Model metrics request failed: ${response.status}`);
					return response.json() as Promise<ModelMetrics>;
				})
				.then((snapshot) => {
					if (!stopped) {
						setMetrics(snapshot);
						setLastUpdated(new Date());
					}
				})
				.catch(() => {
					if (!stopped) {
						if (retry) clearTimeout(retry);
						retry = setTimeout(load, 3000);
					}
				})
				.finally(() => {
					requestsInFlight = Math.max(0, requestsInFlight - 1);
					if (!stopped && requestsInFlight === 0) setRefreshing(false);
				})
			);
		};

		const onMetrics = (snapshot: ModelMetrics) => setMetrics(snapshot);
		load();
		const refreshTimer = setInterval(load, 60_000);
		connection.on("ModelMetrics", onMetrics);

		return () => {
			stopped = true;
			if (retry) clearTimeout(retry);
			clearInterval(refreshTimer);
			connection.off("ModelMetrics", onMetrics);
		};
	}, []);

	return { data: metrics, refreshing, lastUpdated };
}

export type RetrainSchedule = {
	intervalDays: number;
	lastRetrainAt: string; // ISO
	nextRetrainAt: string; // ISO
	isRetraining: boolean;
	intervalLocked: boolean;
};

// Retrain schedule (Settings countdown): backend is the source of truth. Fetch on mount, then live
// updates as the interval changes or a retrain actually runs. setRetrainDays pushes the user's
// chosen interval to the backend scheduler.
export function useRetrainSchedule() {
	const [schedule, setSchedule] = useState<RetrainSchedule | null>(null);
	useEffect(() => {
		let stopped = false;
		const load = () =>
			fetch("http://localhost:5000/api/argus/retrain-schedule")
				.then((r) => (r.ok ? r.json() : Promise.reject()))
				.then((s) => { if (!stopped) setSchedule(s); })
				.catch(() => { if (!stopped) setTimeout(load, 3000); });
		load();
		const on = (s: RetrainSchedule) => setSchedule(s);
		connection.on("RetrainSchedule", on);
		return () => { stopped = true; connection.off("RetrainSchedule", on); };
	}, []);

	const setRetrainDays = (days: number) =>
		connection.invoke<boolean>("SetRetrainDays", days);

	return { schedule, setRetrainDays };
}

// Isolation-forest scatter: latest per-tick snapshot of all processes plotted on (cpu_z, ram_z).
export function useArgusScatter() {
	const [data, setData] = useState<ScatterData | null>(null);
	useEffect(() => {
		const onScatter = (d: ScatterData) => setData(d);
		connection.on("ArgusScatter", onScatter);
		return () => connection.off("ArgusScatter", onScatter);
	}, []);
	return data;
}

// Confirmation popups: pending list + respond(actionId, approved)
export function useArgusConfirmations() {
	const [pending, setPending] = useState<ConfirmRequest[]>([]);
	useEffect(() => {
		const onConfirm = (req: ConfirmRequest) =>
			setPending((prev) => [...prev, req]);
		const onExpired = ({ actionId }: { actionId: string }) =>
			setPending((prev) => prev.filter((p) => p.actionId !== actionId)); // or flag as AUTO DENIED here
		connection.on("ConfirmAction", onConfirm);
		connection.on("ActionExpired", onExpired);
		return () => {
			connection.off("ConfirmAction", onConfirm);
			connection.off("ActionExpired", onExpired);
		};
	}, []);

	const respond = async (actionId: string, approved: boolean) => {
		await fetch(
			`http://localhost:5000/api/argus/confirm/${actionId}?approved=${approved}`,
			{ method: "POST" },
		);
		setPending((prev) => prev.filter((p) => p.actionId !== actionId));
	};
	return { pending, respond };
}

// Settings toggles - the single owner of Argus settings: React state (screen) +
// localStorage (survives restarts) + hub invoke (tells the backend).
// localStorage is the boot source of truth: the backend resets to defaults on every
// restart, so on mount we PUSH the saved values back to it rather than fetching.
const SETTINGS_KEY = "opsis-settings"; // shared blob with settings.tsx's other options

const persist = (patch: Record<string, unknown>) => {
	try {
		const raw = localStorage.getItem(SETTINGS_KEY);
		localStorage.setItem(
			SETTINGS_KEY,
			JSON.stringify({ ...(raw ? JSON.parse(raw) : {}), ...patch }),
		);
	} catch {}
};

// Must agree with the boot decision in App.tsx: an explicitly persisted state wins, otherwise
// "Start Argus automatically" is the authority and missing/false stays safely off. Defaulting
// this to true instead rendered the power button ON on a fresh profile while the backend had
// been told Argus was off - so nothing was ever scored and the forest stayed empty.
function readPersistedArgusState() {
	try {
		const s = JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? "{}");
		return {
			safeMode: s.safeMode !== false,
			argusEnabled: s.argusEnabled ?? s.argusStartup === true,
		};
	} catch {
		return { safeMode: true, argusEnabled: false };
	}
}

export function useArgusSettings() {
	const [state, setState] = useState(readPersistedArgusState);

	useEffect(() => {
		try {
			const s = JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? "{}");
			if (s.safeMode !== undefined) {
				setState((prev) => ({ ...prev, safeMode: s.safeMode }));
				connection.invoke("SetSafeMode", s.safeMode).catch(console.error);
			}
			if (s.argusEnabled !== undefined) {
				setState((prev) => ({ ...prev, argusEnabled: s.argusEnabled }));
				connection.invoke("SetArgusEnabled", s.argusEnabled).catch(console.error);
			}
		} catch {}
	}, []);

	const setSafeMode = (on: boolean) => {
		setState((s) => ({ ...s, safeMode: on }));
		persist({ safeMode: on });
		connection.invoke("SetSafeMode", on).catch(console.error);
	};
	const setArgusEnabled = (on: boolean) => {
		setState((s) => ({ ...s, argusEnabled: on }));
		persist({ argusEnabled: on });
		connection.invoke("SetArgusEnabled", on).catch(console.error);
	};
	return { ...state, setSafeMode, setArgusEnabled };
}
