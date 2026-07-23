import { useCallback, useEffect, useRef, useState } from "react";
import { TZ_OFFSET_MINUTES } from "./timezone";

const API = "http://localhost:5000/api";
const DB_STATS_REFRESH_EVENT = "opsis:refresh-db-stats";

function requestDbStatsRefresh() {
	window.dispatchEvent(new Event(DB_STATS_REFRESH_EVENT));
}

export interface DbTableStat {
	name: string;
	rowCount: number;
	storageBytes: number;
	percentage: number;
}

export interface DbStats {
	sizeBytes: number;
	totalRecords: number;
	rowsLastHour: number;
	storageLastHourBytes: number;
	tables: DbTableStat[];
}

export type DbRow = Record<string, string | number>;

export interface TrendPoint {
	date: string;
	value: number;
	label?: string;
}
export interface DbTrends {
	records: TrendPoint[];
	storage: TrendPoint[];
}

// Mirrors the JSON from GET /api/database/optimize/status (DatabaseOptimizationService.GetStatusAsync).
export type DatabaseOptimizationStatus =
	| "idle"
	| "queued"
	| "running"
	| "completed"
	| "failed";

export interface DatabaseOptimizationState {
	status: DatabaseOptimizationStatus;
	startedAt: string | null;
	completedAt: string | null;
	currentDay: string | null;
	daysProcessed: number;
	rowsDeleted: number;
	error: string | null;
	rawRetentionDays: number;
	rawAnomalyRetentionDays: number;
}

// Pull the backend's error message out of a failed response body, falling back to a generic string.
async function responseError(response: Response, fallback: string): Promise<string> {
	try {
		const body = await response.json();
		return body.error ?? body.detail ?? body.title ?? fallback;
	} catch {
		return fallback;
	}
}

// Owns the destructive reset request and the queued optimizer lifecycle. Optimization runs in the
// background on the server (queued -> running -> completed), so this hook polls the status endpoint
// while a job is active and re-arms that poll whenever a new job is kicked off. Status is loaded on
// mount too, so navigating away and back (or an interrupted job the server resumed) is picked up.
export function useDatabaseMaintenance() {
	const [optimization, setOptimization] = useState<DatabaseOptimizationState | null>(null);
	const [deleting, setDeleting] = useState(false);
	const [queueing, setQueueing] = useState(false);
	const [error, setError] = useState<string | null>(null);

	const mounted = useRef(true);
	const pollTimer = useRef<ReturnType<typeof setTimeout>>();
	const pollGen = useRef(0); // bumped to invalidate any in-flight poll loop before starting a new one

	const fetchStatus = useCallback(async () => {
		const response = await fetch(`${API}/database/optimize/status`);
		if (!response.ok)
			throw new Error(await responseError(response, "Could not load optimization status."));
		return (await response.json()) as DatabaseOptimizationState;
	}, []);

	// Self-re-arming poll: fetch status after `delay`, and keep polling only while the job is active.
	const poll = useCallback(
		(gen: number, delay: number) => {
			if (pollTimer.current) clearTimeout(pollTimer.current);
			pollTimer.current = setTimeout(async () => {
				if (gen !== pollGen.current || !mounted.current) return;
				try {
					const state = await fetchStatus();
					if (gen !== pollGen.current || !mounted.current) return;
					setOptimization(state);
					if (state.status === "failed" && state.error) setError(state.error);
					if (state.status === "queued" || state.status === "running") poll(gen, 1500);
				} catch (cause) {
					if (mounted.current)
						setError(
							cause instanceof Error ? cause.message : "Could not load optimization status.",
						);
				}
			}, delay);
		},
		[fetchStatus],
	);

	// Invalidate any running poll loop and start a fresh one (first tick after `delay`).
	const refresh = useCallback((delay = 0) => {
		pollGen.current += 1;
		poll(pollGen.current, delay);
	}, [poll]);

	useEffect(() => {
		mounted.current = true;
		refresh(0);
		return () => {
			mounted.current = false;
			pollGen.current += 1;
			if (pollTimer.current) clearTimeout(pollTimer.current);
		};
	}, [refresh]);

	const optimizeDatabase = useCallback(async () => {
		setQueueing(true);
		setError(null);
		try {
			const response = await fetch(`${API}/database/optimize`, { method: "POST" });
			if (response.status === 409) {
				// A job is already queued/running - just resync and keep polling it.
				refresh(0);
				return;
			}
			if (!response.ok)
				throw new Error(await responseError(response, "Could not start database optimization."));
			refresh(0); // resume polling so the button tracks queued -> running -> completed
		} catch (cause) {
			setError(
				cause instanceof Error ? cause.message : "Could not start database optimization.",
			);
			throw cause;
		} finally {
			setQueueing(false);
		}
	}, [refresh]);

	const deleteDatabase = useCallback(async () => {
		setDeleting(true);
		setError(null);
		try {
			const response = await fetch(`${API}/database`, { method: "DELETE" });
			if (!response.ok)
				throw new Error(await responseError(response, "Could not reset the database."));
			requestDbStatsRefresh();
			refresh(0); // delete resets the optimization state back to idle on the server
		} catch (cause) {
			setError(cause instanceof Error ? cause.message : "Could not reset the database.");
			throw cause;
		} finally {
			setDeleting(false);
		}
	}, [refresh]);

	const optimizing =
		queueing || optimization?.status === "queued" || optimization?.status === "running";

	return {
		optimization,
		optimizing,
		deleting,
		error,
		deleteDatabase,
		optimizeDatabase,
	};
}

// Table name -> the existing /api/history/* endpoint that returns its rows.
const HISTORY_PATH: Record<string, string> = {
	CpuReadings: "cpu",
	RamReadings: "ram",
	GpuReadings: "gpu",
	ProcessReadings: "processes",
};

// DB meta (counts + size + shares). Retries until the backend is up, then refreshes on an interval
// so the figures track live inserts. One /api/db/stats call feeds the KPIs, shares and row counts.
export function useDbStats() {
	const [stats, setStats] = useState<DbStats | null>(null);
	const [refreshing, setRefreshing] = useState(true);
	const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
	const mounted = useRef(false);
	const retryTimer = useRef<ReturnType<typeof setTimeout>>();
	const requestsInFlight = useRef(0);
	const latestRequest = useRef(0);

	const load = useCallback(async function load(retry: boolean) {
		const request = ++latestRequest.current;
		requestsInFlight.current += 1;
		if (mounted.current) setRefreshing(true);
		try {
			const response = await fetch(`${API}/db/stats`);
			if (!response.ok) throw new Error(`Request failed with ${response.status}`);
			const next = await response.json() as DbStats;
			if (mounted.current && request === latestRequest.current) {
				setStats(next);
				setLastUpdated(new Date());
			}
		}
		catch {
			if (mounted.current && retry)
				retryTimer.current = setTimeout(() => void load(true), 3000);
		}
		finally {
			requestsInFlight.current = Math.max(0, requestsInFlight.current - 1);
			if (mounted.current && requestsInFlight.current === 0) setRefreshing(false);
		}
	}, []);

	const refetch = useCallback(() => {
		void load(false);
	}, [load]);

	useEffect(() => {
		mounted.current = true;
		void load(true);
		const id = setInterval(refetch, 30000);
		window.addEventListener(DB_STATS_REFRESH_EVENT, refetch);
		return () => {
			mounted.current = false;
			if (retryTimer.current) clearTimeout(retryTimer.current);
			clearInterval(id);
			window.removeEventListener(DB_STATS_REFRESH_EVENT, refetch);
		};
	}, [load, refetch]);

	return { stats, refreshing, lastUpdated, refetch };
}

// Cumulative records + storage over time, derived from the rows' timestamps (see /api/db/trends).
export function useDbTrends(days = 30) {
	const [trends, setTrends] = useState<DbTrends | null>(null);

	useEffect(() => {
		let stopped = false;
		const load = (retry: boolean) =>
			fetch(`${API}/db/trends?days=${days}&tzOffsetMinutes=${TZ_OFFSET_MINUTES}`)
				.then((r) => (r.ok ? r.json() : Promise.reject()))
				.then((t) => {
					if (!stopped) setTrends(t);
				})
				.catch(() => {
					if (!stopped && retry) setTimeout(() => load(true), 3000);
				});

		load(true);
		const id = setInterval(() => load(false), 60000);
		return () => {
			stopped = true;
			clearInterval(id);
		};
	}, [days]);

	return trends;
}

// Latest `limit` rows for a table, from the existing history endpoint. Booleans/nulls are coerced
// to string|number so they render (and format as status pills) in the table.
export function useTableRows(table: string, limit = 100) {
	const [rows, setRows] = useState<DbRow[]>([]);

	useEffect(() => {
		let stopped = false;
		const path = HISTORY_PATH[table];
		if (!path) {
			setRows([]);
			return;
		}

		fetch(`${API}/history/${path}?limit=${limit}`)
			.then((r) => (r.ok ? r.json() : Promise.reject()))
			.then((data: Record<string, unknown>[]) => {
				if (stopped) return;
				setRows(
					data.map((row) => {
						const out: DbRow = {};
						for (const k in row) {
							const v = row[k];
							out[k] =
								v === null || v === undefined
									? ""
									: typeof v === "boolean"
										? String(v)
										: (v as string | number);
						}
						return out;
					}),
				);
			})
			.catch(() => {
				if (!stopped) setRows([]);
			});

		return () => {
			stopped = true;
		};
	}, [table, limit]);

	return rows;
}
