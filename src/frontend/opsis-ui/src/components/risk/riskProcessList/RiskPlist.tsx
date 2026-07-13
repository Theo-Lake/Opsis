import React from "react";
import "./RiskPlist.css";
import { useTranslation } from "react-i18next";
import LoadingWheel from "../../general/loadingWheel/LoadingWheel";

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
		label: "common.critical",
		color: "#f87171",
		iconClass: "icon-red",
		labelClass: "risk-label-critical",
	},
	high: {
		label: "risk.high",
		color: "#fb923c",
		iconClass: "icon-amber",
		labelClass: "risk-label-high",
	},
	elevated: {
		label: "risk.elevated",
		color: "#fbbf24",
		iconClass: "icon-blue",
		labelClass: "risk-label-elevated",
	},
};

interface RiskProcessListProps {
	processes?: RiskProcess[];
	loading?: boolean;
}

// TODO(logic): pass live processes whose riskScore is over the flag threshold (from telemetry).
// No processes = clean, so the empty state reads as "all clear".
const RiskProcessList: React.FC<RiskProcessListProps> = ({ processes = [], loading = false }) => {
	const { t } = useTranslation();
	return (
		<div className="risk-proc-card">
			<div className="risk-proc-header">
				<div className="risk-proc-title">
					<span className="risk-live-dot" />
					{t("risk.activeHighRisk")}
				</div>
				<span className="badge-red">{t("risk.realTime")}</span>
			</div>

			{loading ? <LoadingWheel /> : processes.length === 0 ? (
				<div className="risk-empty">{t("risk.noHighRisk")}</div>
			) : (
				processes.map((proc) => {
					const config = LEVEL_CONFIG[proc.level];
					return (
						<div key={proc.id} className="risk-proc-row">
							<div className="risk-proc-info">
								<div className={`risk-proc-icon ${config.iconClass}`}>
									{proc.icon}
								</div>
								<div>
									<div className="risk-proc-name">{proc.name}</div>
									<div className="risk-proc-meta">
										PID {proc.pid} · {proc.meta}
									</div>
								</div>
							</div>
							<div className="risk-proc-risk">
								<div className={`risk-label ${config.labelClass}`}>
									{t(config.label)}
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
