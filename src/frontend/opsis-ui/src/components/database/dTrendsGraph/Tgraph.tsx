import React, { useState, useMemo } from "react";
import "./Tgraph.css";
import { useTranslation } from "react-i18next";
import { useElementWidth } from "../../../hooks/useElementWidth";

// ─── Types ─────────────────────────────────────────────────────────

export interface DataPoint {
	date: string; // e.g. "Jun 9"
	value: number; // raw value
	label?: string; // optional annotation shown above the point
}

export interface TrendConfig {
	title: string;
	color: string; // hex stroke color, e.g. "#4a9eff"
	glowColor: string; // rgba for area fill, e.g. "rgba(74,158,255,0.2)"
	unit: string; // unit suffix for labels
	data: DataPoint[];
}

export interface DataTrendsProps {
	recordsTrend?: TrendConfig; // optional - omit to show storage only (single, full-width)
	storageTrend: TrendConfig;
}

// ─── Helpers ───────────────────────────────────────────────────────

interface NormalizedPoint {
	x: number;
	y: number;
	value: number;
	date: string;
	label?: string;
}

function normalizePoints(
	data: DataPoint[],
	width: number,
	height: number,
	padding = 16,
): NormalizedPoint[] {
	const maxVal = Math.max(...data.map((d) => d.value));
	const minVal = Math.min(...data.map((d) => d.value));
	const range = maxVal - minVal || 1;
	const plotH = height - padding * 2;
	const plotW = width - padding * 2;

	return data.map((d, i) => ({
		x: padding + (i / (data.length - 1)) * plotW,
		y: padding + plotH - ((d.value - minVal) / range) * plotH,
		value: d.value,
		date: d.date,
		label: d.label,
	}));
}

function buildAreaPath(points: NormalizedPoint[], height: number): string {
	if (points.length === 0) return "";
	const line = points
		.map((p, i) => `${i === 0 ? "M" : "L"}${p.x},${p.y}`)
		.join(" ");
	const last = points[points.length - 1];
	const first = points[0];
	return `${line} L${last.x},${height} L${first.x},${height} Z`;
}

function buildLinePath(points: NormalizedPoint[]): string {
	if (points.length === 0) return "";
	let d = `M${points[0].x},${points[0].y}`;
	for (let i = 1; i < points.length; i++) {
		const prev = points[i - 1];
		const curr = points[i];
		const midX = (prev.x + curr.x) / 2;
		d += ` Q${midX},${prev.y} ${curr.x},${curr.y}`;
	}
	return d;
}

// Compact Y-axis label - "3.4M" / "445 K", plus short units (MB/GB); long units like "records"
// are left off since the card title already says what's plotted.
function fmtAxis(v: number, unit: string): string {
	const n =
		Math.abs(v) >= 1_000_000
			? (v / 1_000_000).toFixed(1) + "M"
			: Math.abs(v) >= 1_000
				? (v / 1_000).toFixed(1) + "K"
				: Math.round(v).toString();
	return unit.length <= 3 ? `${n} ${unit}` : n;
}

// ─── Single Trend Chart ──────────────────────────────────────────

interface SingleTrendChartProps {
	config: TrendConfig;
	timeRange: "1W" | "2W" | "4W";
	onTimeChange: (range: "1W" | "2W" | "4W") => void;
}

const SingleTrendChart: React.FC<SingleTrendChartProps> = ({
	config,
	timeRange,
	onTimeChange,
}) => {
	const { t } = useTranslation();
	const { title, color, glowColor, unit, data } = config;
	const { ref: chartRef, width, height: chartHeight } =
		useElementWidth<SVGSVGElement>(500, 160);

	const slicedData = useMemo(() => {
		if (timeRange === "1W") return data.slice(-7);
		if (timeRange === "2W") return data.slice(-14);
		return data;
	}, [data, timeRange]);

	const points = useMemo(
		() => normalizePoints(slicedData, width, chartHeight, 16),
		[slicedData, width],
	);

	const areaPath = useMemo(() => buildAreaPath(points, chartHeight), [points, width]);
	const linePath = useMemo(() => buildLinePath(points), [points, width]);

	const maxPoint = useMemo(
		() => points.reduce((a, b) => (a.value > b.value ? a : b), points[0]),
		[points],
	);

	// Min/max of the visible values - drives the Y-axis labels.
	const [minV, maxV] = useMemo(() => {
		const vals = slicedData.map((d) => d.value);
		return vals.length ? [Math.min(...vals), Math.max(...vals)] : [0, 0];
	}, [slicedData]);

	const gradientId = `grad-${title.replace(/\s+/g, "-").toLowerCase()}`;

	// Need at least two points to draw a line; otherwise show the no-data state.
	const hasData = slicedData.length >= 2;

	return (
		<div
			className="trend-card chart-card"
			style={{ "--card-accent": color, "--trend-color": color } as React.CSSProperties}
		>
			<div className="trend-card__header">
				<h3 className="trend-card__title">{title}</h3>
				<div className="trend-tabs">
					{(["1W", "2W", "4W"] as const).map((range) => (
						<button
							key={range}
							onClick={() => onTimeChange(range)}
							className={`trend-tab ${timeRange === range ? "trend-tab--active" : ""}`}
						>
							{t(`database.ranges.${range}`)}
						</button>
					))}
				</div>
			</div>

			{!hasData ? (
				<div className="trend-empty">{t("database.noData")}</div>
			) : (
			<div className="trend-plot">
				{/* Y-axis: max at top, min at bottom. */}
				<div className="trend-yaxis">
					<span className="trend-yaxis__label">{fmtAxis(maxV, unit)}</span>
					<span className="trend-yaxis__label">
						{fmtAxis((maxV + minV) / 2, unit)}
					</span>
					<span className="trend-yaxis__label">{fmtAxis(minV, unit)}</span>
				</div>

				<div className="trend-chart-wrap">
					<svg ref={chartRef} className="trend-chart" viewBox={`0 0 ${width} ${chartHeight}`}>
						<defs>
							<linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
								<stop offset="0%" stopColor={glowColor} />
								<stop offset="100%" stopColor="rgba(0,0,0,0)" />
							</linearGradient>
						</defs>

						{/* Grid lines */}
		{[0.25, 0.5, 0.75].map((ratio) => {
			const y = chartHeight * ratio;
			return (
							<line
								key={ratio}
								x1={0}
								y1={y}
								x2={width}
								y2={y}
								className="trend-chart__grid-line"
							/>
							);
						})}

						{/* Area fill */}
						<path
							d={areaPath}
							fill={`url(#${gradientId})`}
							className="trend-chart__area"
						/>

						{/* Trend line */}
						<path
							d={linePath}
							stroke={color}
							className="trend-chart__line"
						/>

						{/* Data points */}
						{points.map((p, i) => {
							const isKey =
								i === 0 ||
								i === points.length - 1 ||
								p.value === maxPoint.value;
							return (
								<circle
									key={i}
									cx={p.x}
									cy={p.y}
									r={isKey ? 5 : 3}
									fill={color}
									className={`trend-chart__point ${isKey ? "trend-chart__point--key" : ""}`}
								/>
							);
						})}
					</svg>

					<div className="trend-axis">
						{slicedData
							.filter(
								(_, i) =>
									i % Math.ceil(slicedData.length / 4) === 0 ||
									i === slicedData.length - 1,
							)
							.map((d, i) => (
								<span key={i} className="trend-axis__label">
									{d.date}
								</span>
							))}
					</div>
				</div>
			</div>
			)}
		</div>
	);
};

// ─── Main Export ─────────────────────────────────────────────────

const Tgraph: React.FC<DataTrendsProps> = ({ recordsTrend, storageTrend }) => {
	const [recordsRange, setRecordsRange] = useState<"1W" | "2W" | "4W">("4W");
	const [storageRange, setStorageRange] = useState<"1W" | "2W" | "4W">("4W");

	return (
		<div className={`trend-grid${recordsTrend ? "" : " single"}`}>
			{recordsTrend && (
				<SingleTrendChart
					config={recordsTrend}
					timeRange={recordsRange}
					onTimeChange={setRecordsRange}
				/>
			)}
			<SingleTrendChart
				config={storageTrend}
				timeRange={storageRange}
				onTimeChange={setStorageRange}
			/>
		</div>
	);
};

export default Tgraph;
