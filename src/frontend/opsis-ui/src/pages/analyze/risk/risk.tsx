import { useRef } from "react";
import StatCard from "../../../components/general/statCard/StatCard";
import AppLayout from "../../../components/layout/appLayout/AppLayout";
import RiskGauge from "../../../components/risk/RiskGuage/RiskGuage";
import Heatmap from "../../../components/risk/riskHeatMap/RiskHeatMap";
import RiskProcessList, {
	type RiskProcess,
} from "../../../components/risk/riskProcessList/RiskPlist";
import RiskTrendGraph from "../../../components/risk/RiskTrendGraph/RiskTrendGraph";
import { useTelemetry } from "../../../context/TelemetryContext";
import {
	useRiskHeatmap,
	useRiskSummary,
	useRiskTrend,
} from "../../../hooks/useRisk";
import "./risk.css";
import { useTranslation } from "react-i18next";
import i18n from "../../../i18n";

// A process is "high risk" once its score crosses the flag threshold (same 70 used across the app).
const HIGH_RISK = 70;

// Overall gauge label from the current peak score (mirrors the app's Low/Med/High bands).
function gaugeLabel(score: number): string {
	if (score >= HIGH_RISK) return i18n.t("common.critical");
	if (score >= 30) return i18n.t("risk.elevated");
	return i18n.t("common.low");
}

// Sub-level for a process already past the flag threshold, so the list has visual variety.
function processLevel(score: number): RiskProcess["level"] {
	if (score >= 85) return "critical";
	if (score >= 75) return "high";
	return "elevated";
}

// Remember the last defined value so a card keeps its content when its source momentarily drops to
// undefined - telemetry reconnecting, the engine paused mid-operation, or a re-fetch in flight.
function useSticky<T>(value: T | null | undefined): T | undefined {
	const ref = useRef<T | undefined>(undefined);
	if (value !== null && value !== undefined) ref.current = value;
	return ref.current;
}

// Tier 1: live risk overview derived entirely from the telemetry stream (no backend).
// The trend graph, heatmap, and the "Total Risks Found" / "Threats Neutralized" cards stay as
// no-data scaffolds — those need stored history (Tier 2) and the Argus action ledger (Tier 3).
export default function Risk() {
	const { t } = useTranslation();
	const { telemetry } = useTelemetry();
	const trend = useRiskTrend();
	const heatmap = useRiskHeatmap();
	const summary = useRiskSummary();
	const connected = !!telemetry;
	const procs = (telemetry?.processes ?? []) as Array<{
		pid: number;
		name: string;
		riskScore: number;
		isSuspicious: boolean;
	}>;

	const highRisk = procs
		.filter((p) => p.riskScore >= HIGH_RISK)
		.sort((a, b) => b.riskScore - a.riskScore);

	// Overall risk = the worst offender currently running (0 when nothing is elevated).
	const peak = procs.reduce((max, p) => Math.max(max, p.riskScore ?? 0), 0);
	const score = Math.round(peak);

	const recommendation = highRisk.length
		? t("risk.aboveThreshold", { count: highRisk.length })
		: t("risk.noThreats");

	// undefined while disconnected -> the table keeps its last list instead of blanking. An all-clear
	// (connected + no high-risk) is a real empty list, so it correctly caches as empty.
	const liveRiskProcesses: RiskProcess[] | undefined = connected
		? highRisk.slice(0, 6).map((p, i) => ({
				id: `${p.pid}-${i}`,
				name: p.name,
				pid: String(p.pid),
				meta: p.isSuspicious ? t("risk.suspicious") : t("risk.resourceRisk"),
				level: processLevel(p.riskScore),
				score: Math.round(p.riskScore),
				icon: "!",
		  }))
		: undefined;
	const riskProcesses = useSticky(liveRiskProcesses) ?? [];
	const heatmapData = useSticky(heatmap?.data);

	return (
		<AppLayout title="Risk">
			<div className="risk-page">
				<div className="top-row">
					<StatCard
						title={t("risk.foundToday")}
						value={summary ? String(summary.risksFound) : undefined}
						color={summary?.risksFound ? "#f87171" : undefined}
					/>
					{/* Live: how many processes are over the flag threshold right now. */}
					<StatCard
						title={t("risk.highRisk")}
						value={connected ? String(highRisk.length) : undefined}
						color={highRisk.length ? "#f87171" : undefined}
					/>
					{/* Live counter: processes Argus killed/suspended today (in-memory, resets daily). */}
					<StatCard
						title={t("risk.neutralizedToday")}
						color={summary?.threatsNeutralized ? "#4ade80" : undefined}
						value={
							summary?.threatsNeutralized == null
								? undefined
								: String(summary.threatsNeutralized)
						}
					/>
					<RiskGauge
						percentage={connected ? score : undefined}
						label={connected ? gaugeLabel(score) : undefined}
						activeVectors={connected ? highRisk.length : undefined}
						recommendation={connected ? recommendation : undefined}
					/>
				</div>

				<div className="medium-row">
					<RiskTrendGraph
						data={trend?.data}
						labels={trend?.labels}
						deltaLabel={trend?.deltaLabel ?? undefined}
					/>
				</div>

				<div className="bottom-row">
					{/* Live: processes with riskScore over the flag threshold. */}
					<RiskProcessList processes={riskProcesses} />
					<Heatmap data={heatmapData} />
				</div>
			</div>
		</AppLayout>
	);
}

//TODO in the future make this an actual antivirus.
// In the future use clamAV, and have an off and on button.
