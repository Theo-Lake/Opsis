import { useCachedJson, useCachedJsonState } from "./useCachedJson";

const API = "http://localhost:5000/api/analytics";

export interface CompMetric {
	key: string;
	label: string;
	unit: string;
	betterLower: boolean | null; // null = informational direction, not good/bad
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
export const useComparison = () => useCachedJsonState<Comparison>(`${API}/comparison`);

export interface Series {
	labels: string[];
	withData: (number | null)[];
	withoutData: (number | null)[];
	withAvg: number | null;
	withoutAvg: number | null;
}
export type ComparisonRange = "1D" | "1W" | "All";
export const useSeries = (metric: "cpu" | "ram" | "gpu", range: ComparisonRange = "1W") =>
	useCachedJson<Series>(`${API}/series?metric=${metric}&range=${range.toLowerCase()}`);

export interface Distribution {
	binLabels: string[];
	withBins: number[];
	withoutBins: number[];
}
export const useDistribution = (metric: "cpu" | "ram" | "gpu") =>
	useCachedJson<Distribution>(`${API}/distribution?metric=${metric}`);

export interface Maturity {
	percentReady: number;
	daysOfData: number;
	baselineHours: number;
	confidence: string;
}
export const useMaturity = () => useCachedJson<Maturity>(`${API}/maturity`);

export interface Efficiency {
	score: number | null;
	deltaPoints: number | null;
	history: number[];
	subScores: { label: string; value: number | null }[];
}
export const useEfficiency = () => useCachedJsonState<Efficiency>(`${API}/efficiency`);

export interface Impact {
	totalActions: number;
	appsOptimized: number;
	totalRamFreedMb: number;
	cpuSecondsSaved: number;
	cpuHoursSaved: number | null;
	ramHistory: { label: string; value: number }[];
	cpuHistory: { label: string; value: number }[];
	actions: { type: string; count: number }[];
	wins: { name: string; actions: number; ramFreedMb: number }[];
}
export const useImpact = (range: "1w" | "1m" | "all" = "all") =>
	useCachedJsonState<Impact>(`${API}/impact?range=${range}`);
