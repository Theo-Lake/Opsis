import React from "react";
import "./RiskTrendGraph.css";
import { useTranslation } from "react-i18next";
import LoadingWheel from "../../general/loadingWheel/LoadingWheel";
import { useElementWidth } from "../../../hooks/useElementWidth";

interface RiskTrendGraphProps {
	data?: number[]; // aggregate risk score per day (0-100)
	labels?: string[]; // one label per point, e.g. ["Mon", ... "Sun"]
	deltaLabel?: string; // week-over-week change, e.g. "+18% this week"
	loading?: boolean;
}

const RiskTrendGraph: React.FC<RiskTrendGraphProps> = ({
	data = [],
	labels = [],
	deltaLabel,
	loading = false,
}) => {
	const { t } = useTranslation();
	const { ref: graphRef, width, height } = useElementWidth<HTMLDivElement>(600, 160);
	const padding = 10;
	const MAX = 100; // risk score is a fixed 0-100 scale, so the Y axis is meaningful
	const yTicks = [100, 75, 50, 25, 0];
	const hasData = data.length > 1; // need at least 2 points to draw a line

	// Map a risk value (0-100) to a Y coordinate in the padded viewBox.
	const yFor = (value: number) =>
		height - padding - (value / MAX) * (height - padding * 2);

	let points = "";
	let areaPath = "";
	let lastX = 0;
	let lastY = 0;

	if (hasData) {
		points = data
			.map((val, i) => {
				const x = (i / (data.length - 1)) * (width - padding * 2) + padding;
				return `${x},${yFor(val)}`;
			})
			.join(" ");

		const coords = points.split(" ");
		const firstX = coords[0].split(",")[0];
		const lastCoordX = coords[coords.length - 1].split(",")[0];
		areaPath = `M${firstX},${height} L${coords.join(" L")} L${lastCoordX},${height} Z`;
		[lastX, lastY] = coords[coords.length - 1].split(",").map(Number);
	}

	return (
		<div className="risk-trend-card chart-card">
			<div className="trend-header">
				<div className="trend-title">
					<span className="risk-live-dot" />
					{t("risk.trend")}
				</div>
				{deltaLabel && <span className="badge-red">{deltaLabel}</span>}
			</div>

			<div className="chart-area">
				{loading ? <LoadingWheel /> : hasData ? (
					<>
						<div className="chart-plot">
							<div className="y-axis">
								{yTicks.map((t) => (
									<span key={t} className="y-tick">
										{t}
									</span>
								))}
							</div>

							<div className="chart-graph" ref={graphRef}>
								<svg
									className="chart-svg"
									viewBox={`0 0 ${width} ${height}`}
									preserveAspectRatio="none"
								>
									<defs>
										<linearGradient
											id="riskGradient"
											x1="0"
											y1="0"
											x2="0"
											y2="1"
										>
											<stop
												offset="0%"
												stopColor="rgba(248, 113, 113, 0.25)"
											/>
											<stop
												offset="100%"
												stopColor="rgba(248, 113, 113, 0)"
											/>
										</linearGradient>
									</defs>

									{/* Horizontal gridlines at each Y tick. */}
									{yTicks.map((t) => (
										<line
											key={t}
											className="grid-line"
											x1={padding}
											x2={width - padding}
											y1={yFor(t)}
											y2={yFor(t)}
											vectorEffect="non-scaling-stroke"
										/>
									))}

									<path d={areaPath} fill="url(#riskGradient)" />
									<polyline
										points={points}
										fill="none"
										stroke="#f87171"
										strokeWidth="2"
										strokeLinecap="round"
										strokeLinejoin="round"
										vectorEffect="non-scaling-stroke"
									/>
									<circle cx={lastX} cy={lastY} r="4" fill="#f87171" />
								</svg>
							</div>
						</div>

						<div className="axis-labels">
							{labels.map((label, i) => (
								<span key={`${label}-${i}`} className="axis-label">
									{label}
								</span>
							))}
						</div>
					</>
				) : (
					<div className="risk-empty">{t("risk.noTrend")}</div>
				)}
			</div>
		</div>
	);
};

export default RiskTrendGraph;
