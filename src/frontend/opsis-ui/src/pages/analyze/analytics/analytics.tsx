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
	type Series,
} from "../../../hooks/useAnalytics";
import "./analytics.css";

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
function diffLabel(s: Series | null): string | undefined {
	if (!s || s.withAvg == null || s.withoutAvg == null || s.withoutAvg === 0)
		return undefined;
	return `${Math.round(((s.withAvg - s.withoutAvg) / s.withoutAvg) * 100)}% avg`;
}

export default function Analytics() {
	const comparison = useComparison();
	const cpuSeries = useSeries("cpu");
	const ramSeries = useSeries("ram");
	const cpuDist = useDistribution("cpu");
	const ramDist = useDistribution("ram");

	// Map a backend metric to the ComparisonTile's real-value props.
	const tile = (key: string, fallbackLabel: string) => {
		const m = comparison?.metrics.find((x) => x.key === key);
		return {
			metric: m?.label ?? fallbackLabel,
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
					<StatCard title="Total Argus Actions" />
					<StatCard title="Total RAM Reclaimed" />
					<StatCard title="CPU Hours Saved" />
					<StatCard title="Efficiency Score" />
				</div>

				{/* Hero: the composite score, its breakdown, and its trend over time. */}
				<div className="hero-row">
					<EfficiencyScore />
				</div>

				{/* Cold-start / maturity - also explains where the with/without baseline comes from. */}
				<MaturityMeter />

				{/* ─── Proof: With vs Without Opsis (per-session normalized) ─── */}
				<span className="section-label">With vs Without Opsis</span>

				<div className="verdict-banner">
					<span className="verdict-strong">Verdict —</span>{" "}
					{hasBaseline
						? "comparing Argus-on vs your Argus-off baseline below."
						: "not enough data yet. Turn Argus off for a while to collect a baseline."}
				</div>

				{/* How much on- vs off-data feeds the comparison (blue = Argus on, red = off). */}
				<AllocationMap
					title="DATA COLLECTED"
					segments={[
						{
							label: "Argus On",
							value: comparison?.samplesOn ?? 0,
							color: "#3b82f6",
							detail: comparison?.dataOn
								? [
										fmtBytes(comparison.dataOn.bytes),
										`${fmtCount(comparison.dataOn.rows)} rows`,
									]
								: undefined,
						},
						{
							label: "Argus Off",
							value: comparison?.samplesOff ?? 0,
							color: "#f87171",
							detail: comparison?.dataOff
								? [
										fmtBytes(comparison.dataOff.bytes),
										`${fmtCount(comparison.dataOff.rows)} rows`,
									]
								: undefined,
						},
					]}
					format={fmtDuration}
				/>

				<div className="ab-tiles-row">
					<ComparisonTile {...tile("avgCpu", "Avg CPU")} />
					<ComparisonTile {...tile("avgRam", "Avg RAM")} />
					<ComparisonTile {...tile("peakRam", "Peak RAM")} />
					<ComparisonTile {...tile("avgTemp", "Avg Temp")} />
				</div>

				<div className="charts-row">
					<ComparisonChart
						title="CPU LOAD"
						subtitle="With Argus vs Argus-off baseline"
						withColor="#3b82f6"
						unit="%"
						labels={cpuSeries?.labels}
						withData={cpuSeries?.withData}
						withoutData={cpuSeries?.withoutData}
						withAvg={cpuSeries?.withAvg ?? undefined}
						withoutAvg={cpuSeries?.withoutAvg ?? undefined}
						diffLabel={diffLabel(cpuSeries)}
					/>
					<ComparisonChart
						title="RAM USAGE"
						subtitle="With Argus vs Argus-off baseline"
						withColor="#22c55e"
						unit="%"
						labels={ramSeries?.labels}
						withData={ramSeries?.withData}
						withoutData={ramSeries?.withoutData}
						withAvg={ramSeries?.withAvg ?? undefined}
						withoutAvg={ramSeries?.withoutAvg ?? undefined}
						diffLabel={diffLabel(ramSeries)}
					/>
				</div>

				{/* Usage distribution, Argus on vs off - proves the tail shrinks, not just the mean. */}
				<div className="charts-row">
					<DistributionChart
						title="CPU Usage Distribution"
						unit="% CPU in use"
						binLabels={cpuDist?.binLabels}
						withBins={cpuDist?.withBins}
						withoutBins={cpuDist?.withoutBins}
					/>
					<DistributionChart
						title="RAM Usage Distribution"
						unit="% RAM in use"
						binLabels={ramDist?.binLabels}
						withBins={ramDist?.withBins}
						withoutBins={ramDist?.withoutBins}
					/>
				</div>

				{/* ─── What Opsis Did (cumulative) ─── */}
				<span className="section-label">What Opsis Did</span>

				<div className="charts-row">
					<HistoryChart
						title="RAM Reclaimed"
						subtitle="Cumulative — all time"
						unit="GB"
						color="#22c55e"
						totalCaption="reclaimed since install"
					/>
					<HistoryChart
						title="CPU Optimised"
						subtitle="Processing saved per day"
						unit="CPU-hrs"
						color="#3b82f6"
						totalCaption="saved this period"
					/>
				</div>

				<div className="breakdown-row">
					{/* TODO(logic): action-type counts + top tamed processes from the ledger. */}
					<ActionBreakdown />
					<WinsTable />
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
