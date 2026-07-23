import { useState } from "react";
import "./HistoryChart.css";
import i18n from "../../../i18n";
import { useElementWidth } from "../../../hooks/useElementWidth";

export interface HistoryPoint {
	label: string; // x-axis label, e.g. "Jun 30"
	value: number;
}

interface HistoryChartProps {
	title: string;
	subtitle?: string;
	unit: string;
	color: string;
	glowColor?: string;
	total?: string; // headline value, e.g. "312 GB" (undefined = no data)
	totalCaption?: string; // e.g. "reclaimed since install"
	data?: HistoryPoint[];
	ranges?: string[];
	activeRange?: string;
	onRangeChange?: (range: string) => void;
}

// Catmull-Rom -> cubic bezier, same smoothing the other charts use.
function smoothPath(points: { x: number; y: number }[]) {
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

// Reusable single-series history chart (area + line). Used for the cumulative proof graphs.
// TODO(logic): pass real history + headline total; the range tabs are cosmetic until wired.
export default function HistoryChart({
	title,
	subtitle,
	unit,
	color,
	glowColor,
	total,
	totalCaption,
	data = [],
	ranges = ["1W", "1M", "All"],
	activeRange,
	onRangeChange,
}: HistoryChartProps) {
	const [localRange, setLocalRange] = useState(ranges[ranges.length - 1]);
	const range = activeRange ?? localRange;
	const selectRange = (next: string) => {
		setLocalRange(next);
		onRangeChange?.(next);
	};

	const { ref: chartRef, width, height } = useElementWidth<HTMLDivElement>(520, 140);
	const padTop = 12;
	const padBottom = 10;
	const hasData = data.length >= 1;
	const hasTrend = data.length >= 2;

	let linePath = "";
	let areaPath = "";
	if (hasTrend) {
		const values = data.map((d) => d.value);
		const min = Math.min(...values) * 0.95;
		const max = Math.max(...values) * 1.05;
		const span = max - min || 1;
		const chartH = height - padTop - padBottom;
		const pts = data.map((d, i) => ({
			x: (i / (data.length - 1)) * width,
			y: padTop + chartH - ((d.value - min) / span) * chartH,
		}));
		linePath = smoothPath(pts);
		areaPath = `${linePath} L ${pts[pts.length - 1].x} ${height} L ${pts[0].x} ${height} Z`;
	}

	const gradId = `hist-${title.replace(/\W/g, "")}`;

	return (
		<div
			className="hist-card chart-card"
			style={{ "--card-accent": color, "--hist-color": color } as React.CSSProperties}
		>
			<div className="hist-header">
				<div className="hist-titles">
					<span className="hist-title">{title}</span>
					{subtitle && <span className="hist-subtitle">{subtitle}</span>}
				</div>
				<div className="hist-tabs">
					{ranges.map((r) => (
						<button
							key={r}
							className={`hist-tab${r === range ? " active" : ""}`}
							onClick={() => selectRange(r)}
						>
							{r}
						</button>
					))}
				</div>
			</div>

			<div className="hist-headline">
				<span className={`hist-total${total === undefined ? " nodata" : ""}`}>
					{total ?? "—"}
				</span>
				<span className="hist-unit">{unit}</span>
				{totalCaption && (
					<span className="hist-caption">· {totalCaption}</span>
				)}
			</div>

			<div className="hist-chart" ref={chartRef}>
				{hasData ? (
					<svg
						viewBox={`0 0 ${width} ${height}`}
						preserveAspectRatio="none"
						className="hist-svg"
					>
						<defs>
							<linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
								<stop
									offset="0%"
									stopColor={glowColor ?? color}
									stopOpacity="0.25"
								/>
								<stop offset="100%" stopColor={color} stopOpacity="0" />
							</linearGradient>
						</defs>
						{hasTrend ? (
							<>
								<path d={areaPath} fill={`url(#${gradId})`} />
								<path
									d={linePath}
									fill="none"
									stroke={color}
									strokeWidth="2.5"
									strokeLinecap="round"
									strokeLinejoin="round"
								/>
							</>
						) : (
							<>
								<line x1="0" y1={height / 2} x2={width} y2={height / 2} stroke={color} strokeOpacity="0.12" strokeWidth="1" />
								<circle cx={width / 2} cy={height / 2} r="5" fill={color} />
								<circle cx={width / 2} cy={height / 2} r="10" fill={color} opacity="0.14" />
							</>
						)}
					</svg>
				) : (
					<div className="hist-empty">{i18n.t("common.noDataYet")}</div>
				)}
			</div>

			{hasData && (
				<div className="hist-axis">
					{data
						.filter(
							(_, i) =>
								i % Math.ceil(data.length / 4) === 0 ||
								i === data.length - 1,
						)
						.map((d) => (
							<span key={d.label} className="hist-xlabel">
								{d.label}
							</span>
						))}
				</div>
			)}
		</div>
	);
}
