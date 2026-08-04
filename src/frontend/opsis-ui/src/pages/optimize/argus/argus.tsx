import AppLayout from "../../../components/layout/appLayout/AppLayout";
import StatCard from "../../../components/general/statCard/StatCard";
import "./argus.css";
import { useTranslation } from "react-i18next";
import ArgusTab from "../../../components/argus/argusTab/argusTab";
import { useArgusMetrics, useModelMetrics } from "../../../hooks/useArgus";
import { useMaturity } from "../../../hooks/useAnalytics";
import IsolationForest from "../../../components/argus/isolationForest/IsolationForest";
import ActivityFeed from "../../../components/general/activityFeed/ActivityFeed";
import Recommendations from "../../../components/argus/recommendations/Recommendations";
import MaturityMeter from "../../../components/analytics/maturityMeter/MaturityMeter";
import ManagedProcesses from "../../../components/argus/managedProcesses/ManagedProcesses";
import DataFreshness from "../../../components/general/dataFreshness/DataFreshness";

// MB -> "820 MB" / "1.8 GB"
function formatRam(mb: number): string {
	return mb >= 1024 ? `${(mb / 1024).toFixed(1)} GB` : `${Math.round(mb)} MB`;
}

export default function Argus() {
	const { t } = useTranslation();
	const { data: metrics, refreshing: metricsRefreshing, lastUpdated: metricsLastUpdated } = useArgusMetrics();
	const { data: modelMetrics, refreshing: modelMetricsRefreshing } = useModelMetrics();
	const maturity = useMaturity();

	return (
		<AppLayout title="Argus">
			<div className="argus-page">
				<div className="argusMain-component">
					<ArgusTab />
				</div>
				{/* Cold-start note: Argus needs data to get efficient; Argus-off time builds the
				    baseline for the Analytics with/without graphs. Same source as the Analytics page. */}
				<MaturityMeter
					compact
					percentReady={maturity?.percentReady}
					daysOfData={maturity?.daysOfData}
					baselineHours={maturity?.baselineHours}
					confidence={maturity?.confidence}
					daysRemaining={maturity?.daysRemaining}
				/>
				<div className="argus-stat-header">
					<span className="argus-stat-title">{t("common.overview")}</span>
					<DataFreshness refreshing={metricsRefreshing} lastUpdated={metricsLastUpdated} />
				</div>
				<div className="stat-row">
					<StatCard
						title={t("argus.actionsToday")}
						value={metrics ? `${metrics.actionsToday}` : undefined}
						subtitle={t("argus.interventions")}
						color="#3b82f6"
						loading={metricsRefreshing}
					/>
					<StatCard
						title={t("argusValidationAccuracyTitle")}
						value={modelMetrics ? `${modelMetrics.balancedAccuracy.toFixed(1)}%` : undefined}
						subtitle={t("argusValidationAccuracy")}
						color="#a855f7"
						loading={modelMetricsRefreshing}
					/>
					<StatCard
						title={t("argus.ramReclaimed")}
						value={metrics ? formatRam(metrics.ramReclaimedMb) : undefined}
						subtitle={t("argus.frozenApps")}
						color="#22c55e"
						loading={metricsRefreshing}
					/>
					<StatCard
						title={t("argus.spikes")}
						value={metrics ? `${metrics.spikesCaught}` : undefined}
						subtitle={t("argus.beforePeak")}
						color="#f5a524"
						loading={metricsRefreshing}
					/>
				</div>
				<ManagedProcesses />
				<div className="middle-row">
					<ActivityFeed />
					<Recommendations />
				</div>
				<div className="graph-row">
					<IsolationForest />
				</div>
			</div>
		</AppLayout>
	);
}

//TODO aggresiveness preset
