import { useEffect, useState } from "react";

const API = "http://localhost:5000/api/risk";
const cache = new Map<string, unknown>();

function useJson<T>(url: string): T | null {
	const [data, setData] = useState<T | null>(
		() => (cache.get(url) as T | undefined) ?? null,
	);

	useEffect(() => {
		let stopped = false;
		const load = (retry: boolean) =>
			fetch(url)
				.then((response) => (response.ok ? response.json() : Promise.reject()))
				.then((value) => {
					if (stopped) return;
					cache.set(url, value);
					setData(value);
				})
				.catch(() => {
					if (!stopped && retry) setTimeout(() => load(true), 3000);
				});

		load(true);
		const interval = setInterval(() => load(false), 60000);
		return () => {
			stopped = true;
			clearInterval(interval);
		};
	}, [url]);

	return data;
}

export interface RiskTrend {
	data: number[];
	labels: string[];
	deltaLabel: string | null;
}

export interface RiskHeatmap {
	data: number[];
}

export interface RiskSummary {
	risksFound: number;
	threatsNeutralized: number | null;
}

export const useRiskTrend = (days = 7) =>
	useJson<RiskTrend>(`${API}/trend?days=${days}`);
export const useRiskHeatmap = () => useJson<RiskHeatmap>(`${API}/heatmap`);
export const useRiskSummary = () => useJson<RiskSummary>(`${API}/summary`);
