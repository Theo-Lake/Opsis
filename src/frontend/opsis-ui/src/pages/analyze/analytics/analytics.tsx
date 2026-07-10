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
import "./analytics.css";

// FRONTEND ONLY - no-data scaffold. Analytics is the historic PROOF page: aggregated, cumulative
// trends of what Opsis has done over time (Argus shows the live "now"; this shows the story).
// The with/without comparison is per-session NORMALIZED (1.0 = Argus-off baseline) - see notes at foot.
export default function Analytics() {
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

				{/* TODO(logic): headline verdict computed from the normalized comparison. */}
				<div className="verdict-banner">
					<span className="verdict-strong">Verdict —</span> not enough
					data yet. Turn Argus off for a while to collect a baseline.
				</div>

				<div className="ab-tiles-row">
					{/* TODO(logic): normalized on/off indices per metric (1.0 = Argus-off baseline). */}
					<ComparisonTile metric="Avg CPU" />
					<ComparisonTile metric="Avg RAM" />
					<ComparisonTile metric="Peak RAM" />
					<ComparisonTile metric="Avg Temp" />
				</div>

				<div className="charts-row">
					{/* TODO(logic): normalized with/without series per metric. */}
					<ComparisonChart
						title="CPU LOAD"
						subtitle="Normalized · 1.0 = Argus off"
						withColor="#3b82f6"
						unit="idx"
					/>
					<ComparisonChart
						title="RAM USAGE"
						subtitle="Normalized · 1.0 = Argus off"
						withColor="#22c55e"
						unit="idx"
					/>
				</div>

				{/* TODO(logic): usage distribution buckets, Argus on vs off - proves the tail shrinks. */}
				<div className="charts-row">
					<DistributionChart
						title="CPU Usage Distribution"
						unit="% CPU in use"
					/>
					<DistributionChart
						title="RAM Usage Distribution"
						unit="% RAM in use"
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
