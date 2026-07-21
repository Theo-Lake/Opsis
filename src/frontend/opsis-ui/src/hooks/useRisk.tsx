import { useCachedJson } from "./useCachedJson";

const API = "http://localhost:5000/api/risk";
// JS Date.getTimezoneOffset() convention (UTC minus local, in minutes). Sent so the backend can
// bucket "today"/day boundaries on the user's local clock instead of UTC's - otherwise UTC
// midnight can land hours into the afternoon/evening and risk activity from earlier the same
// local day silently drops off "risks found today".
const TZ_OFFSET_MINUTES = new Date().getTimezoneOffset();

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
	useCachedJson<RiskTrend>(`${API}/trend?days=${days}&tzOffsetMinutes=${TZ_OFFSET_MINUTES}`);
export const useRiskHeatmap = () =>
	useCachedJson<RiskHeatmap>(`${API}/heatmap?tzOffsetMinutes=${TZ_OFFSET_MINUTES}`);
export const useRiskSummary = () =>
	useCachedJson<RiskSummary>(`${API}/summary?tzOffsetMinutes=${TZ_OFFSET_MINUTES}`);
