import "./ComparisonChart.css";
import i18n from "../../../i18n";

interface ComparisonChartProps {
	title: string;
	subtitle?: string;
	ranges?: string[];
	activeRange?: string;
	onRangeChange?: (range: string) => void;

	// All data props optional so the chart can render a no-data state (frontend scaffold).
	withData?: number[];
	withoutData?: number[];
	labels?: string[];

	withColor: string;
	withoutColor?: string;

	withAvg?: number;
	withoutAvg?: number;
	unit: string;
	diffLabel?: string;
}

function getSmoothPath(points: { x: number; y: number }[]) {
	if (points.length < 2) return "";
	let d = `M ${points[0].x} ${points[0].y}`;
	for (let i = 0; i < points.length - 1; i++) {
		const p0 = points[Math.max(0, i - 1)];
		const p1 = points[i];
		const p2 = points[i + 1];
		const p3 = points[Math.min(points.length - 1, i + 2)];
		const cp1x = p1.x + (p2.x - p0.x) / 6;
		const cp1y = p1.y + (p2.y - p0.y) / 6;
		const cp2x = p2.x - (p3.x - p1.x) / 6;
		const cp2y = p2.y - (p3.y - p1.y) / 6;
		d += ` C ${cp1x} ${cp1y}, ${cp2x} ${cp2y}, ${p2.x} ${p2.y}`;
	}
	return d;
}

export default function ComparisonChart({
	title,
	subtitle = "WITH VS WITHOUT",
	ranges = ["1D", "1W", "4W"],
	activeRange = "1W",
	onRangeChange,
	withData = [],
	withoutData = [],
	labels = [],
	withColor,
	withoutColor = "#ff4757",
	withAvg,
	withoutAvg,
	unit,
	diffLabel,
}: ComparisonChartProps) {
	const width = 340;
	const height = 120;
	const padTop = 18;
	const padBottom = 8;
	const chartH = height - padTop - padBottom;
	const hasData = withData.length >= 2 && withoutData.length >= 2;

	const all = [...withData, ...withoutData];
	const min = Math.min(...all) * 0.92;
	const max = Math.max(...all) * 1.08;
	const range = max - min || 1;

	const dataLen = Math.max(withData.length, 2);
	const toX = (i: number) => (i / (dataLen - 1)) * width;
	const toY = (v: number) => padTop + chartH - ((v - min) / range) * chartH;

	const withPoints = withData.map((v, i) => ({ x: toX(i), y: toY(v) }));
	const withoutPoints = withoutData.map((v, i) => ({ x: toX(i), y: toY(v) }));

	const withPath = getSmoothPath(withPoints);
	const withoutPath = getSmoothPath(withoutPoints);

	const areaPath = `${withPath} L ${withPoints[withPoints.length - 1]?.x ?? 0} ${height} L ${withPoints[0]?.x ?? 0} ${height} Z`;

	const midIdx = Math.floor(withData.length / 2);
	const diffTop = Math.min(
		withPoints[midIdx]?.y ?? padTop,
		withoutPoints[midIdx]?.y ?? padTop,
	);

	const gradId = `grad-${title.replace(/\W/g, "")}`;

	return (
		<div className="comp-card">
			<div className="comp-header">
				<div className="comp-title-block">
					<div className="comp-title">{title} —</div>
					<div className="comp-subtitle">{subtitle}</div>
				</div>
				<div className="comp-toggles">
					{ranges.map((r) => (
						<button
							key={r}
							className={`comp-toggle ${r === activeRange ? "active" : ""}`}
							onClick={() => onRangeChange?.(r)}
						>
							{r}
						</button>
					))}
				</div>
			</div>

			<div className="comp-chart">
				{hasData ? (
					<>
						<svg
							viewBox={`0 0 ${width} ${height}`}
							className="comp-svg"
							preserveAspectRatio="none"
						>
							<defs>
								<linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
									<stop
										offset="0%"
										stopColor={withColor}
										stopOpacity="0.25"
									/>
									<stop
										offset="100%"
										stopColor={withColor}
										stopOpacity="0"
									/>
								</linearGradient>
							</defs>
							<path d={areaPath} fill={`url(#${gradId})`} />
							<path
								d={withPath}
								fill="none"
								stroke={withColor}
								strokeWidth="2.5"
								strokeLinecap="round"
								strokeLinejoin="round"
							/>
							<path
								d={withoutPath}
								fill="none"
								stroke={withoutColor}
								strokeWidth="2"
								strokeDasharray="5 4"
								strokeLinecap="round"
								strokeLinejoin="round"
							/>
						</svg>

						{diffLabel && (
							<div
								className="comp-diff"
								style={{ top: `${(diffTop / height) * 100}%` }}
							>
								<span
									className="comp-diff-text"
									style={{ color: withColor }}
								>
									{diffLabel}
								</span>
								<div
									className="comp-diff-line"
									style={{ background: withColor }}
								/>
							</div>
						)}
					</>
				) : (
					<div className="comp-empty">{i18n.t("common.noDataYet")}</div>
				)}
			</div>

			<div className="comp-legend">
				<div className="comp-legend-item">
					<span
						className="comp-dot"
						style={{ background: withColor }}
					/>
					<span className="comp-legend-text">
						{i18n.t("analyticsExtra.withOpsis")} —{" "}
						<strong>
							{withAvg !== undefined ? `${withAvg} ${unit}` : "—"}
						</strong>{" "}
					{i18n.t("analytics.averageSuffix")}
					</span>
				</div>
				<div className="comp-legend-item">
					<span
						className="comp-dot"
						style={{ background: withoutColor }}
					/>
					<span className="comp-legend-text">
						{i18n.t("analyticsExtra.withoutOpsis")} —{" "}
						<strong>
							{withoutAvg !== undefined
								? `${withoutAvg} ${unit}`
								: "—"}
						</strong>{" "}
					{i18n.t("analytics.averageSuffix")}
					</span>
				</div>
			</div>

			<div className="comp-xaxis">
				{labels.map((l) => (
					<span key={l} className="comp-xlabel">
						{l}
					</span>
				))}
			</div>
		</div>
	);
}
