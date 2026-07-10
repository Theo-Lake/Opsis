import React from "react";
import "./RiskHeatMap.css";

// ─── Color mapping for each intensity level ───
// Values: 0 = none, 1 = low, 2 = medium, 3 = high, 4 = critical
const INTENSITY_COLORS: Record<number, string> = {
	0: "#1c2230", // None / baseline
	1: "rgba(251, 191, 36, 0.15)", // Low (amber)
	2: "rgba(248, 113, 113, 0.35)", // Medium (red)
	3: "rgba(248, 113, 113, 0.60)", // High (red)
	4: "rgba(248, 113, 113, 0.90)", // Critical (deep red)
};

// ─── Legend scale blocks (visual reference only) ───
const LEGEND_SCALE = [
	"#1c2230",
	"rgba(251, 191, 36, 0.30)",
	"rgba(248, 113, 113, 0.50)",
	"rgba(248, 113, 113, 0.90)",
];

interface HeatmapProps {
	data?: number[]; // 28 daily intensities (4 weeks x 7 days), each 0-4
}

// TODO(logic): pass 28 daily risk-activity intensities (0=none .. 4=critical). No data = empty state.
const Heatmap: React.FC<HeatmapProps> = ({ data = [] }) => {
	const hasData = data.length > 0;

	return (
		<div className="heatmap-card">
			{/* Header */}
			<div className="heatmap-header">
				<div className="heatmap-title">
					<span className="risk-live-dot" />
					Risk Activity Heatmap
				</div>
				<span className="heatmap-subtitle">Last 4 weeks</span>
			</div>

			{/* Grid */}
			{hasData ? (
				<div className="heatmap">
					{data.map((intensity, index) => (
						<div
							key={index}
							className="heat-cell"
							style={{ background: INTENSITY_COLORS[intensity] }}
							title={`Day ${index + 1}: Risk level ${intensity}`}
						/>
					))}
				</div>
			) : (
				<div className="risk-empty">No activity data yet</div>
			)}

			{/* Legend */}
			<div className="heat-legend">
				<span>Low</span>
				<div className="heat-scale">
					{LEGEND_SCALE.map((color, i) => (
						<span key={i} style={{ background: color }} />
					))}
				</div>
				<span>Critical</span>
			</div>
		</div>
	);
};

export default Heatmap;
