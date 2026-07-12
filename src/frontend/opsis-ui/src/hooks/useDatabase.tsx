import { useEffect, useState } from "react";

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

	useEffect(() => {
		let stopped = false;
		const load = (retry: boolean) =>
			fetch("http://localhost:5000/api/db/stats")
				.then((r) => (r.ok ? r.json() : Promise.reject()))
				.then((s) => {
					if (!stopped) setStats(s);
				})
				.catch(() => {
					if (!stopped && retry) setTimeout(() => load(true), 3000);
				});

		load(true);
		const id = setInterval(() => load(false), 30000);
		return () => {
			stopped = true;
			clearInterval(id);
		};
	}, []);

	return stats;
}

// Cumulative records + storage over time, derived from the rows' timestamps (see /api/db/trends).
export function useDbTrends(days = 30) {
	const [trends, setTrends] = useState<DbTrends | null>(null);

	useEffect(() => {
		let stopped = false;
		const load = (retry: boolean) =>
			fetch(`http://localhost:5000/api/db/trends?days=${days}`)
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

		fetch(`http://localhost:5000/api/history/${path}?limit=${limit}`)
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
