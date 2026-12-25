import React from "react";
import "./RiskGuage.css";
import { useTranslation } from "react-i18next";
import LoadingWheel from "../../general/loadingWheel/LoadingWheel";

interface RiskGaugeProps {
	percentage?: number; // 0-100 overall risk; undefined = no data
	label?: string; // e.g. "Elevated"
	activeVectors?: number; // "N critical vectors" footer line
	recommendation?: string; // footer alert text
	loading?: boolean;
}

// Compact card sized to sit in the same row as the StatCards. No props = no-data state.
// TODO(logic): feed `percentage` + `label` from the backend overall risk score, and
// `activeVectors` + `recommendation` from the risk analyzer.
const RiskGauge: React.FC<RiskGaugeProps> = ({
	percentage,
	label,
	activeVectors,
	recommendation,
	loading = false,
}) => {
	const { t } = useTranslation();
	const radius = 26;
	const circumference = 2 * Math.PI * radius;
	const hasData = percentage !== undefined;
	const offset = circumference - ((percentage ?? 0) / 100) * circumference;

	return (
		<div className="gauge-card chart-card">
			<span className="gauge-label">{t("risk.current")}</span>
			{loading ? <LoadingWheel compact /> : <>

			<div className="gauge-body">
				<div className="ring-container">
					<svg viewBox="0 0 64 64">
						<circle cx="32" cy="32" r={radius} className="ring-bg" />
						{hasData && (
							<circle
								cx="32"
								cy="32"
								r={radius}
								className="ring-fill"
								strokeDasharray={circumference}
								strokeDashoffset={offset}
								transform="rotate(-90 32 32)"
							/>
						)}
					</svg>

					{/* Value + label centered inside the ring. */}
					<div className="ring-center">
						<span className={`gauge-value${hasData ? "" : " nodata"}`}>
							{hasData ? `${percentage}%` : "—"}
						</span>
						<span className="gauge-sublabel">
							{hasData ? label ?? "" : "no data"}
						</span>
					</div>
				</div>
			</div>

			{hasData && (activeVectors != null || recommendation) && (
				<div className="gauge-footer">
					{activeVectors != null && (
						<span>{activeVectors} critical vectors</span>
					)}
					{recommendation && (
						<span className="gauge-alert">{recommendation}</span>
					)}
				</div>
			)}
			</>}
		</div>
	);
};

export default RiskGauge;
