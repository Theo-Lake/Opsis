import React from "react";
import "./RiskTrendGraph.css";

interface RiskTrendGraphProps {
	data?: number[]; // aggregate risk score per day (0-100)
	labels?: string[]; // one label per point, e.g. ["Mon", ... "Today"]
	deltaLabel?: string; // week-over-week change, e.g. "+18% this week"
}

// TODO(logic): pass daily aggregate risk scores + day labels + the week delta. No data = empty state.
const RiskTrendGraph: React.FC<RiskTrendGraphProps> = ({
	data = [],
	labels = [],
	deltaLabel,
}) => {
	const width = 600;
	const height = 160;
	const padding = 10;
	const hasData = data.length > 1; // need at least 2 points to draw a line

	let points = "";
	let areaPath = "";
	let lastX = 0;
	let lastY = 0;

	if (hasData) {
		const maxVal = Math.max(...data);
		const minVal = Math.min(...data);
		const range = maxVal - minVal || 1;

		points = data
			.map((val, i) => {
				const x =
					(i / (data.length - 1)) * (width - padding * 2) + padding;
				const y =
					height -
					padding -
					((val - minVal) / range) * (height - padding * 2);
				return `${x},${y}`;
			})
			.join(" ");

		areaPath = `M${points.split(" ")[0].split(",")[0]},${height} L${points
			.split(" ")
			.join(" L")} L${
			points.split(" ").slice(-1)[0].split(",")[0]
		},${height} Z`;

		[lastX, lastY] = points.split(" ").slice(-1)[0].split(",").map(Number);
	}

	return (
		<div className="risk-trend-card">
			<div className="trend-header">
				<div className="trend-title">
					<span className="risk-live-dot" />
					Risk Trend — Last 7 Days
				</div>
				{deltaLabel && <span className="badge-red">{deltaLabel}</span>}
			</div>

			<div className="chart-area">
				{hasData ? (
					<>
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

							<path d={areaPath} fill="url(#riskGradient)" />
							<polyline
								points={points}
								fill="none"
								stroke="#f87171"
								strokeWidth="2"
								strokeLinecap="round"
								strokeLinejoin="round"
							/>
							<circle cx={lastX} cy={lastY} r="4" fill="#f87171" />
						</svg>

						<div className="axis-labels">
							{labels.map((label) => (
								<span key={label} className="axis-label">
									{label}
								</span>
							))}
						</div>
					</>
				) : (
					<div className="risk-empty">No trend data yet</div>
				)}
			</div>
		</div>
	);
};

export default RiskTrendGraph;
