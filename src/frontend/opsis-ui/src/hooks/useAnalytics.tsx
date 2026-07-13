import { useEffect, useState } from "react";

const API = "http://localhost:5000/api/analytics";

// Last value per URL, kept for the session so a remount (e.g. navigating back to Analytics) shows
// it instantly while the fresh one loads in the background - stale-while-revalidate.
const cache = new Map<string, unknown>();

// Fetch JSON with retry-until-up + periodic refresh. Shared by every analytics hook.
function useJson<T>(url: string): T | null {
	const [data, setData] = useState<T | null>(
		() => (cache.get(url) as T | undefined) ?? null,
	);
	useEffect(() => {
		let stopped = false;
		const load = (retry: boolean) =>
			fetch(url)
				.then((r) => (r.ok ? r.json() : Promise.reject()))
				.then((d) => {
					if (stopped) return;
					cache.set(url, d); // keep for the next remount
					setData(d);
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
	}, [url]);
	return data;
}

export interface CompMetric {
	key: string;
	label: string;
	unit: string;
	betterLower: boolean;
	on: number | null;
	off: number | null;
}
export interface DataAmount {
	rows: number;
	bytes: number;
}
export interface Comparison {
	metrics: CompMetric[];
	samplesOn: number;
	samplesOff: number;
	dataOn?: DataAmount;
	dataOff?: DataAmount;
}
export const useComparison = () => useJson<Comparison>(`${API}/comparison`);

export interface Series {
	labels: string[];
	withData: number[];
	withoutData: number[];
	withAvg: number | null;
	withoutAvg: number | null;
}
export const useSeries = (metric: "cpu" | "ram") =>
	useJson<Series>(`${API}/series?metric=${metric}`);

export interface Distribution {
	binLabels: string[];
	withBins: number[];
	withoutBins: number[];
}
export const useDistribution = (metric: "cpu" | "ram") =>
	useJson<Distribution>(`${API}/distribution?metric=${metric}`);

export interface Maturity {
	percentReady: number;
	daysOfData: number;
	baselineHours: number;
	confidence: string;
}
export const useMaturity = () => useJson<Maturity>(`${API}/maturity`);
