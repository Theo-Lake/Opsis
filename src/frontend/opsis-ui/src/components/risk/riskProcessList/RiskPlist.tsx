import React from "react";
import "./RiskPlist.css";

export interface RiskProcess {
	id: string;
	name: string;
	pid: string;
	meta: string;
	level: "critical" | "high" | "elevated";
	score: number; // 0-100
	icon: string;
}

const LEVEL_CONFIG = {
	critical: {
		label: "Critical",
		color: "#f87171",
		iconClass: "icon-red",
		labelClass: "risk-label-critical",
	},
	high: {
		label: "High",
		color: "#fb923c",
		iconClass: "icon-amber",
		labelClass: "risk-label-high",
	},
	elevated: {
		label: "Elevated",
		color: "#fbbf24",
		iconClass: "icon-blue",
		labelClass: "risk-label-elevated",
	},
};

interface RiskProcessListProps {
	processes?: RiskProcess[];
}

// TODO(logic): pass live processes whose riskScore is over the flag threshold (from telemetry).
// No processes = clean, so the empty state reads as "all clear".
const RiskProcessList: React.FC<RiskProcessListProps> = ({ processes = [] }) => {
	return (
		<div className="process-card">
			<div className="process-header">
				<div className="process-title">
					<span className="risk-live-dot" />
					Active High-Risk Processes
				</div>
				<span className="badge-red">Real-time</span>
			</div>

			{processes.length === 0 ? (
				<div className="risk-empty">No high-risk processes</div>
			) : (
				processes.map((proc) => {
					const config = LEVEL_CONFIG[proc.level];
					return (
						<div key={proc.id} className="process-row">
							<div className="process-info">
								<div className={`process-icon ${config.iconClass}`}>
									{proc.icon}
								</div>
								<div>
									<div className="risk-proc-name">{proc.name}</div>
									<div className="process-meta">
										PID {proc.pid} · {proc.meta}
									</div>
								</div>
							</div>
							<div className="risk-proc-risk">
								<div className={`risk-label ${config.labelClass}`}>
									{config.label}
								</div>
								<div className="risk-bar-bg">
									<div
										className="risk-bar-fill"
										style={{
											width: `${proc.score}%`,
											background: config.color,
										}}
									/>
								</div>
							</div>
						</div>
					);
				})
			)}
		</div>
	);
};

export default RiskProcessList;
