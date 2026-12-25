import "./ComparisonChart.css";
import i18n from "../../../i18n";
import { useState } from "react";
import { useElementWidth } from "../../../hooks/useElementWidth";

interface ComparisonChartProps {
	title: string;
	subtitle?: string;
	ranges?: string[];
	activeRange?: string;
	onRangeChange?: (range: string) => void;

	// All data props optional so the chart can render a no-data state (frontend scaffold).
	withData?: (number | null)[];
	withoutData?: (number | null)[];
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

// y on the drawn curve at an arbitrary x — evaluates the same cubic segment getSmoothPath
// draws, so the hover dot sits exactly on the line between data points too.
function curveYAt(points: { x: number; y: number }[], x: number): number | null {
	if (points.length < 2) return null;
	if (x < points[0].x || x > points[points.length - 1].x) return null;
	let i = 0;
	while (i < points.length - 2 && points[i + 1].x < x) i++;
	const p0 = points[Math.max(0, i - 1)];
	const p1 = points[i];
	const p2 = points[i + 1];
	const p3 = points[Math.min(points.length - 1, i + 2)];
	const cp1y = p1.y + (p2.y - p0.y) / 6;
	const cp2y = p2.y - (p3.y - p1.y) / 6;
	const u = (x - p1.x) / ((p2.x - p1.x) || 1);
	const a = 1 - u;
	return a * a * a * p1.y + 3 * a * a * u * cp1y + 3 * a * u * u * cp2y + u * u * u * p2.y;
}

export default function ComparisonChart({
	title,
	subtitle = "WITH VS WITHOUT",
	ranges = ["1D", "1W", "All"],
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
	const [hoverPx, setHoverPx] = useState<number | null>(null);   // continuous SVG x, not an index
	const { ref: chartRef, width, height } = useElementWidth<HTMLDivElement>(340, 120);
	const padTop = 18;
	const padBottom = 8;
	const chartH = height - padTop - padBottom;
	const withValues = withData.filter((value): value is number => value != null);
	const withoutValues = withoutData.filter((value): value is number => value != null);
	const hasData = withValues.length >= 2 && withoutValues.length >= 2;

	const all = [...withValues, ...withoutValues];
	const min = Math.min(...all) * 0.92;
	const max = Math.max(...all) * 1.08;
	const range = max - min || 1;

	const dataLen = Math.max(withData.length, withoutData.length, 2);
	const toX = (i: number) => (i / (dataLen - 1)) * width;
	const toY = (v: number) => padTop + chartH - ((v - min) / range) * chartH;

	const withPoints = withData.flatMap((value, index) =>
		value == null ? [] : [{ x: toX(index), y: toY(value) }]);
	const withoutPoints = withoutData.flatMap((value, index) =>
		value == null ? [] : [{ x: toX(index), y: toY(value) }]);

	const withPath = getSmoothPath(withPoints);
	const withoutPath = getSmoothPath(withoutPoints);

	const areaPath = `${withPath} L ${withPoints[withPoints.length - 1]?.x ?? 0} ${height} L ${withPoints[0]?.x ?? 0} ${height} Z`;

	const midIdx = Math.floor(withPoints.length / 2);
	const diffTop = Math.min(
		withPoints[midIdx]?.y ?? padTop,
		withoutPoints[midIdx]?.y ?? padTop,
	);

	const gradId = `grad-${title.replace(/\W/g, "")}`;
	const labelStep = Math.max(1, Math.ceil((labels.length - 1) / 4));
	const axisLabels = labels.filter((_, index) =>
		index === 0 || index === labels.length - 1 || index % labelStep === 0);
	// Fluid hover: ride the drawn curves at the cursor's x and read the value back off the
	// y scale, so the readout works between data points too.
	const fromY = (y: number) => min + ((padTop + chartH - y) / chartH) * range;
	const hoverX = hoverPx;
	const hoverWithY = hoverX == null ? null : curveYAt(withPoints, hoverX);
	const hoverWithoutY = hoverX == null ? null : curveYAt(withoutPoints, hoverX);
	const hoverWith = hoverWithY == null ? null : fromY(hoverWithY);
	const hoverWithout = hoverWithoutY == null ? null : fromY(hoverWithoutY);
	const hoverIndex = hoverX == null ? null : Math.round((hoverX / width) * (dataLen - 1));
	const hoverLabel = hoverIndex == null ? null : labels[hoverIndex];

	return (
		<div className="comp-card chart-card" style={{ "--card-accent": withColor } as React.CSSProperties}>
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

			<div className="comp-chart" ref={chartRef}>
				{hasData ? (
					<>
						<svg
							viewBox={`0 0 ${width} ${height}`}
							className="comp-svg"
							preserveAspectRatio="none"
							onPointerMove={(event) => {
								const rect = event.currentTarget.getBoundingClientRect();
								const ratio = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
								setHoverPx(ratio * width);
							}}
							onPointerLeave={() => setHoverPx(null)}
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
							{hoverX != null && (
								<>
									<line
										x1={hoverX}
										x2={hoverX}
										y1={padTop}
										y2={height}
										className="comp-hover-line"
									/>
									{hoverWithY != null && (
										<circle
											cx={hoverX}
											cy={hoverWithY}
											r="4"
											fill={withColor}
											className="comp-hover-dot"
										/>
									)}
									{hoverWithoutY != null && (
										<circle
											cx={hoverX}
											cy={hoverWithoutY}
											r="4"
											fill={withoutColor}
											className="comp-hover-dot"
										/>
									)}
								</>
							)}
						</svg>

						{hoverX != null && (hoverWith != null || hoverWithout != null) && (
							<div
								className={`comp-tooltip${hoverX > width / 2 ? " right" : ""}`}
								style={{ left: `${(hoverX / width) * 100}%` }}
							>
								{hoverLabel && <span className="comp-tooltip-label">{hoverLabel}</span>}
								{hoverWith != null && (
									<span>
										<i style={{ background: withColor }} />
										{i18n.t("analyticsExtra.withOpsis")} <strong>{hoverWith.toFixed(1)}{unit}</strong>
									</span>
								)}
								{hoverWithout != null && (
									<span>
										<i style={{ background: withoutColor }} />
										{i18n.t("analyticsExtra.withoutOpsis")} <strong>{hoverWithout.toFixed(1)}{unit}</strong>
									</span>
								)}
							</div>
						)}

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
				{axisLabels.map((l) => (
					<span key={l} className="comp-xlabel">
						{l}
					</span>
				))}
			</div>
		</div>
	);
}
