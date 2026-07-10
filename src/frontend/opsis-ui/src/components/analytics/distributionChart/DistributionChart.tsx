import "./DistributionChart.css";

interface DistributionChartProps {
	title: string;
	subtitle?: string;
	unit?: string; // bucket unit, e.g. "% RAM"
	binLabels?: string[]; // x-axis bucket labels, e.g. ["0-20", "20-40", ...]
	withBins?: number[]; // frequency per bucket, Argus ON
	withoutBins?: number[]; // frequency per bucket, Argus OFF
	withColor?: string;
	withoutColor?: string;
}

// Proof that the *tail* shrinks, not just the mean: overlaid usage distributions for Argus on vs
// off. TODO(logic): bucket normalized usage samples per period into withBins / withoutBins.
export default function DistributionChart({
	title,
	subtitle = "Usage distribution — Argus on vs off",
	unit,
	binLabels = [],
	withBins = [],
	withoutBins = [],
	withColor = "#3b82f6",
	withoutColor = "#f87171",
}: DistributionChartProps) {
	const hasData = withBins.length > 0 && withoutBins.length > 0;
	const max = hasData ? Math.max(...withBins, ...withoutBins, 1) : 1;

	return (
		<div className="dist-card">
			<div className="dist-header">
				<div className="dist-titles">
					<span className="dist-title">{title}</span>
					{subtitle && <span className="dist-subtitle">{subtitle}</span>}
				</div>
				<div className="dist-legend">
					<span className="dist-legend-item">
						<span
							className="dist-dot"
							style={{ background: withColor }}
						/>
						On
					</span>
					<span className="dist-legend-item">
						<span
							className="dist-dot"
							style={{ background: withoutColor }}
						/>
						Off
					</span>
				</div>
			</div>

			{hasData ? (
				<div className="dist-plot">
					{binLabels.map((label, i) => (
						<div className="dist-group" key={label}>
							<div className="dist-bars">
								<div
									className="dist-bar"
									style={{
										height: `${((withoutBins[i] ?? 0) / max) * 100}%`,
										background: withoutColor,
									}}
									title={`Off: ${withoutBins[i] ?? 0}`}
								/>
								<div
									className="dist-bar"
									style={{
										height: `${((withBins[i] ?? 0) / max) * 100}%`,
										background: withColor,
									}}
									title={`On: ${withBins[i] ?? 0}`}
								/>
							</div>
							<span className="dist-xlabel">{label}</span>
						</div>
					))}
				</div>
			) : (
				<div className="dist-empty">No data yet</div>
			)}

			{unit && <span className="dist-unit">{unit}</span>}
		</div>
	);
}
