import { useCachedJson } from "./useCachedJson";

const API = "http://localhost:5000/api/risk";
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
	useCachedJson<RiskTrend>(`${API}/trend?days=${days}`);
export const useRiskHeatmap = () => useCachedJson<RiskHeatmap>(`${API}/heatmap`);
export const useRiskSummary = () => useCachedJson<RiskSummary>(`${API}/summary`);
