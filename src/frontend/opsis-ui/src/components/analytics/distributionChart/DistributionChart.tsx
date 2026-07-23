import "./DistributionChart.css";
import i18n from "../../../i18n";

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

// Proof that the *tail* shrinks, not just the mean. Bars are % OF EACH SERIES' OWN SAMPLES (not
// raw counts) so Argus-on and Argus-off are comparable even when one has far more data.
export default function DistributionChart({
	title,
	subtitle = i18n.t("analyticsExtra.distributionSubtitle"),
	unit,
	binLabels = [],
	withBins = [],
	withoutBins = [],
	withColor = "#3b82f6",
	withoutColor = "#f87171",
}: DistributionChartProps) {
	const withTotal = withBins.reduce((a, b) => a + b, 0);
	const withoutTotal = withoutBins.reduce((a, b) => a + b, 0);
	const hasData = withTotal > 0 || withoutTotal > 0;

	// Normalize each series to a % of its own total, so the two are comparable.
	const withPct = withBins.map((b) => (withTotal ? (b / withTotal) * 100 : 0));
	const withoutPct = withoutBins.map((b) =>
		withoutTotal ? (b / withoutTotal) * 100 : 0,
	);
	const maxPct = Math.max(1, ...withPct, ...withoutPct);

	return (
		<div className="dist-card chart-card" style={{ "--card-accent": withColor } as React.CSSProperties}>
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
						{i18n.t("analyticsExtra.on")}
					</span>
					<span className="dist-legend-item">
						<span
							className="dist-dot"
							style={{ background: withoutColor }}
						/>
						{i18n.t("analyticsExtra.off")}
					</span>
				</div>
			</div>

			{hasData ? (
				<div className="dist-body">
					<div className="dist-yaxis">
						<span>{Math.round(maxPct)}%</span>
						<span>{Math.round(maxPct / 2)}%</span>
						<span>0%</span>
					</div>
					<div className="dist-plot">
						{binLabels.map((label, i) => (
							<div className="dist-group" key={label}>
								<div className="dist-bars">
									<div
										className="dist-bar"
										style={{
											height: `${(withoutPct[i] / maxPct) * 100}%`,
											background: withoutColor,
										}}
										title={`${i18n.t("analyticsExtra.off")}: ${withoutPct[i].toFixed(1)}%`}
									/>
									<div
										className="dist-bar"
										style={{
											height: `${(withPct[i] / maxPct) * 100}%`,
											background: withColor,
										}}
										title={`${i18n.t("analyticsExtra.on")}: ${withPct[i].toFixed(1)}%`}
									/>
								</div>
								<span className="dist-xlabel">{label}</span>
							</div>
						))}
					</div>
				</div>
			) : (
				<div className="dist-empty">{i18n.t("common.noDataYet")}</div>
			)}

			{unit && <span className="dist-unit">{unit}</span>}
		</div>
	);
}
