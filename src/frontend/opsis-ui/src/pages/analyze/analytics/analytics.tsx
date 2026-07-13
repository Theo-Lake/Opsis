import StatCard from "../../../components/general/statCard/StatCard";
import AppLayout from "../../../components/layout/appLayout/AppLayout";
import EfficiencyScore from "../../../components/analytics/efficiencyScore/EfficiencyScore";
import HistoryChart from "../../../components/analytics/historyChart/HistoryChart";
import MaturityMeter from "../../../components/analytics/maturityMeter/MaturityMeter";
import ComparisonTile from "../../../components/analytics/comparisonTile/ComparisonTile";
import ComparisonChart from "../../../components/analytics/comparisonChart/ComparisonChart";
import DistributionChart from "../../../components/analytics/distributionChart/DistributionChart";
import ActionBreakdown from "../../../components/analytics/actionBreakdown/ActionBreakdown";
import WinsTable from "../../../components/analytics/winsTable/WinsTable";
import AllocationMap from "../../../components/general/allocationMap/AllocationMap";
import {
	useComparison,
	useSeries,
	useDistribution,
	useMaturity,
	type Series,
} from "../../../hooks/useAnalytics";
import "./analytics.css";
import { useTranslation } from "react-i18next";

// FRONTEND ONLY - no-data scaffold. Analytics is the historic PROOF page: aggregated, cumulative
// trends of what Opsis has done over time (Argus shows the live "now"; this shows the story).
// The with/without comparison is per-session NORMALIZED (1.0 = Argus-off baseline) - see notes at foot.
// Sample count -> readable duration (telemetry is ~1 row/sec).
function fmtDuration(samples: number): string {
	const h = samples / 3600;
	if (h >= 1) return `${h.toFixed(1)} h`;
	const m = samples / 60;
	if (m >= 1) return `${Math.round(m)} min`;
	return `${samples} s`;
}

function fmtCount(n: number): string {
	if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
	if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
	return String(n);
}

function fmtBytes(b: number): string {
	if (b >= 1024 ** 3) return `${(b / 1024 ** 3).toFixed(1)} GB`;
	if (b >= 1024 ** 2) return `${Math.round(b / 1024 ** 2)} MB`;
	if (b >= 1024) return `${Math.round(b / 1024)} KB`;
	return `${b} B`;
}

// "-24% avg" style label from a series' with/without averages.
function diffLabel(s: Series | null, suffix: string): string | undefined {
	if (!s || s.withAvg == null || s.withoutAvg == null || s.withoutAvg === 0)
		return undefined;
	return `${Math.round(((s.withAvg - s.withoutAvg) / s.withoutAvg) * 100)}% ${suffix}`;
}

export default function Analytics() {
	const { t } = useTranslation();
	const comparison = useComparison();
	const cpuSeries = useSeries("cpu");
	const ramSeries = useSeries("ram");
	const cpuDist = useDistribution("cpu");
	const ramDist = useDistribution("ram");
	const maturity = useMaturity();

	// Map a backend metric to the ComparisonTile's real-value props.
	const tile = (key: string, fallbackLabel: string) => {
		const m = comparison?.metrics.find((x) => x.key === key);
		return {
			metric: fallbackLabel,
			unit: m?.unit,
			on: m?.on ?? undefined,
			off: m?.off ?? undefined,
			betterLower: m?.betterLower ?? true,
		};
	};

	const hasBaseline = (comparison?.samplesOff ?? 0) > 0;

	return (
		<AppLayout title="Analytics">
			<div className="analytics-page">
				<div className="stat-row">
					{/* TODO(logic): all-time / range aggregates from the Argus action ledger + history. */}
					<StatCard title={t("analytics.totalActions")} />
					<StatCard title={t("analytics.ramReclaimed")} />
					<StatCard title={t("analytics.cpuSaved")} />
					<StatCard title={t("analytics.efficiency")} />
				</div>

				{/* Hero: the composite score, its breakdown, and its trend over time. */}
				<div className="hero-row">
					<EfficiencyScore />
				</div>

				{/* Cold-start / maturity - also explains where the with/without baseline comes from. */}
				<MaturityMeter
					percentReady={maturity?.percentReady}
					daysOfData={maturity?.daysOfData}
					baselineHours={maturity?.baselineHours}
					confidence={maturity?.confidence}
				/>

				{/* ─── Proof: With vs Without Opsis (per-session normalized) ─── */}
				<span className="section-label">{t("analytics.comparison")}</span>

				<div className="verdict-banner">
					<span className="verdict-strong">{t("analytics.verdict")}</span>{" "}
					{hasBaseline ? t("analytics.comparisonReady") : t("analytics.comparisonMissing")}
				</div>

				{/* How much on- vs off-data feeds the comparison (blue = Argus on, red = off). */}
				<AllocationMap
					title={t("analytics.collected")}
					segments={[
						{
							label: t("analytics.argusOn"),
							value: comparison?.samplesOn ?? 0,
							color: "#3b82f6",
							detail: comparison?.dataOn
								? [
										fmtBytes(comparison.dataOn.bytes),
										t("analytics.rowsCount", { count: fmtCount(comparison.dataOn.rows) }),
									]
								: undefined,
						},
						{
							label: t("analytics.argusOff"),
							value: comparison?.samplesOff ?? 0,
							color: "#f87171",
							detail: comparison?.dataOff
								? [
										fmtBytes(comparison.dataOff.bytes),
										t("analytics.rowsCount", { count: fmtCount(comparison.dataOff.rows) }),
									]
								: undefined,
						},
					]}
					format={fmtDuration}
				/>

				<div className="ab-tiles-row">
					<ComparisonTile {...tile("avgCpu", t("analytics.avgCpu"))} />
					<ComparisonTile {...tile("avgRam", t("analytics.avgRam"))} />
					<ComparisonTile {...tile("peakRam", t("analytics.peakRam"))} />
					<ComparisonTile {...tile("avgTemp", t("analytics.avgTemp"))} />
				</div>

				<div className="charts-row">
					<ComparisonChart
						title={t("analytics.cpuLoad")}
						subtitle={t("analytics.baseline")}
						withColor="#3b82f6"
						unit="%"
						labels={cpuSeries?.labels}
						withData={cpuSeries?.withData}
						withoutData={cpuSeries?.withoutData}
						withAvg={cpuSeries?.withAvg ?? undefined}
						withoutAvg={cpuSeries?.withoutAvg ?? undefined}
						diffLabel={diffLabel(cpuSeries, t("analytics.averageSuffix"))}
					/>
					<ComparisonChart
						title={t("analytics.ramUsage")}
						subtitle={t("analytics.baseline")}
						withColor="#22c55e"
						unit="%"
						labels={ramSeries?.labels}
						withData={ramSeries?.withData}
						withoutData={ramSeries?.withoutData}
						withAvg={ramSeries?.withAvg ?? undefined}
						withoutAvg={ramSeries?.withoutAvg ?? undefined}
						diffLabel={diffLabel(ramSeries, t("analytics.averageSuffix"))}
					/>
				</div>

				{/* Usage distribution, Argus on vs off - proves the tail shrinks, not just the mean. */}
				<div className="charts-row">
					<DistributionChart
						title={t("analytics.cpuDistribution")}
						unit={t("analytics.cpuInUse")}
						binLabels={cpuDist?.binLabels}
						withBins={cpuDist?.withBins}
						withoutBins={cpuDist?.withoutBins}
					/>
					<DistributionChart
						title={t("analytics.ramDistribution")}
						unit={t("analytics.ramInUse")}
						binLabels={ramDist?.binLabels}
						withBins={ramDist?.withBins}
						withoutBins={ramDist?.withoutBins}
					/>
				</div>

				{/* ─── What Opsis Did (cumulative) ─── */}
				<span className="section-label">{t("analytics.whatOpsisDid")}</span>

				<div className="charts-row">
					<HistoryChart
						title={t("analytics.reclaimed")}
						subtitle={t("analytics.cumulative")}
						unit="GB"
						color="#22c55e"
						totalCaption={t("analytics.reclaimedSinceInstall")}
					/>
					<HistoryChart
						title={t("analytics.cpuOptimised")}
						subtitle={t("analytics.savedPerDay")}
						unit="CPU-hrs"
						color="#3b82f6"
						totalCaption={t("analytics.savedThisPeriod")}
					/>
				</div>

				<div className="breakdown-row">
					{/* TODO(logic): action-type counts + top tamed processes from the ledger. */}
					<ActionBreakdown title={t("analytics.actionBreakdown")} />
					<WinsTable title={t("analytics.biggestWins")} />
				</div>
			</div>
		</AppLayout>
	);
}

// TODO(logic): wire from stored history + a persisted Argus-action ledger:
//  - Efficiency Score: composite (CPU / RAM / Thermal / I-O / Responsiveness) sampled over time.
//  - RAM Reclaimed: cumulative sum of per-suspend ramFreed (needs a persisted running total).
//  - CPU Optimised: CPU-time throttled / freed per day.
//  - With/Without: backend labels stored readings "non-Argus" when Argus is OFF; normalize per
//    session (1.0 = Argus-off baseline) so different workloads don't fake the result.
//  ramFreed is logged per-action today but not summed historically - add a small counter table.
