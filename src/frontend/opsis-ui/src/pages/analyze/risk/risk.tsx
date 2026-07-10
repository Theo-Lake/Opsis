import StatCard from "../../../components/general/statCard/StatCard";
import AppLayout from "../../../components/layout/appLayout/AppLayout";
import RiskGauge from "../../../components/risk/RiskGuage/RiskGuage";
import Heatmap from "../../../components/risk/riskHeatMap/RiskHeatMap";
import RiskProcessList from "../../../components/risk/riskProcessList/RiskPlist";
import RiskTrendGraph from "../../../components/risk/RiskTrendGraph/RiskTrendGraph";
import "./risk.css";

// FRONTEND ONLY - no-data scaffold. Every component below renders its empty state until wired;
// pass real props to light them up (see each component's props + TODO).
export default function Risk() {
	return (
		<AppLayout title="Risk">
			<div className="risk-page">
				<div className="top-row">
					{/* TODO(logic): counts from the risk analyzer / ArgusMetrics. */}
					<StatCard title="Total Risks Found" />
					<StatCard title="High Risk Processes" />
					<StatCard title="Threats Neutralized" />
					{/* TODO(logic): overall risk score (0-100) + label + active vectors. */}
					<RiskGauge />
				</div>

				<div className="medium-row">
					{/* TODO(logic): per-day aggregate risk score history. */}
					<RiskTrendGraph />
				</div>

				<div className="bottom-row">
					{/* TODO(logic): live processes with riskScore over the flag threshold. */}
					<RiskProcessList />
					{/* TODO(logic): 28-day risk-activity intensity grid. */}
					<Heatmap />
				</div>
			</div>
		</AppLayout>
	);
}

//TODO in the future make this an actual antivirus.
// In the future use clamAV, and have an off and on button.
