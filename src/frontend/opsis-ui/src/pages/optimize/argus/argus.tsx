import AppLayout from "../../../components/layout/appLayout/AppLayout";
import StatCard from "../../../components/general/statCard/StatCard";
import "./argus.css";
import ArgusTab from "../../../components/argus/argusTab/argusTab";
import { useArgusMetrics } from "../../../hooks/useArgus";
import IsolationForest from "../../../components/argus/isolationForest/IsolationForest";
import ActivityFeed from "../../../components/general/activityFeed/ActivityFeed";
import Recommendations from "../../../components/argus/recommendations/Recommendations";
import MaturityMeter from "../../../components/analytics/maturityMeter/MaturityMeter";

// MB -> "820 MB" / "1.8 GB"
function formatRam(mb: number): string {
	return mb >= 1024 ? `${(mb / 1024).toFixed(1)} GB` : `${Math.round(mb)} MB`;
}

export default function Argus() {
	const metrics = useArgusMetrics();

	return (
		<AppLayout title="Argus">
			<div className="argus-page">
				<div className="argusMain-component">
					<ArgusTab />
				</div>
				{/* Cold-start note: Argus needs data to get efficient; Argus-off time builds the
				    baseline for the Analytics with/without graphs. TODO(logic): feed real maturity. */}
				<MaturityMeter compact />
				<div className="stat-row">
					<StatCard
						title="Actions Today"
						value={metrics ? `${metrics.actionsToday}` : undefined}
						subtitle="interventions today"
						color="#3b82f6"
					/>
					<StatCard
						title="Accuracy"
						value={metrics ? `${metrics.accuracy}%` : undefined}
						subtitle="model precision"
						color="#a855f7"
					/>
					<StatCard
						title="RAM Reclaimed"
						value={metrics ? formatRam(metrics.ramReclaimedMb) : undefined}
						subtitle="from frozen apps"
						color="#22c55e"
					/>
					<StatCard
						title="Spikes Caught"
						value={metrics ? `${metrics.spikesCaught}` : undefined}
						subtitle="caught before peak"
						color="#f5a524"
					/>
				</div>
				<div className="graph-row">
					<IsolationForest />
				</div>
				<div className="middle-row">
					<ActivityFeed />
					<Recommendations />
				</div>
			</div>
		</AppLayout>
	);
}

//TODO aggresiveness preset
