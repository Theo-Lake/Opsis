import "./EfficiencyScore.css";
import i18n from "../../../i18n";
import { useElementWidth } from "../../../hooks/useElementWidth";

interface SubScore {
	label: string;
	value?: number; // 0-100
}

interface EfficiencyScoreProps {
	score?: number; // 0-100 composite; undefined = no data
	delta?: string; // e.g. "+4 pts from last week"
	history?: number[]; // composite score sampled over time
	subScores?: SubScore[];
}

const DEFAULT_SUBS = () => ["CPU", "RAM", i18n.t("analyticsExtra.thermal"), "I/O", i18n.t("analyticsExtra.responsiveness")];

function smoothPath(points: { x: number; y: number }[]) {
	if (points.length < 2) return "";
	let d = `M ${points[0].x} ${points[0].y}`;
	for (let i = 0; i < points.length - 1; i++) {
		const p0 = points[Math.max(0, i - 1)];
		const p1 = points[i];
		const p2 = points[i + 1];
		const p3 = points[Math.min(points.length - 1, i + 2)];
		d += ` C ${p1.x + (p2.x - p0.x) / 6} ${p1.y + (p2.y - p0.y) / 6}, ${
			p2.x - (p3.x - p1.x) / 6
		} ${p2.y - (p3.y - p1.y) / 6}, ${p2.x} ${p2.y}`;
	}
	return d;
}

// Hero card: the composite score, its week-over-week delta, its trend over time, and the
// sub-metric breakdown. TODO(logic): feed score / delta / history / subScores from the metrics store.
export default function EfficiencyScore({
	score,
	delta,
	history = [],
	subScores,
}: EfficiencyScoreProps) {
	const hasScore = score !== undefined;
	const hasHistory = history.length >= 2;
	const deltaIsNegative = delta?.trim().startsWith("-") ?? false;
	const subs: SubScore[] = subScores ?? DEFAULT_SUBS().map((label) => ({ label }));

	const { ref: trendRef, width, height } = useElementWidth<HTMLDivElement>(520, 90);
	const pad = 8;
	let linePath = "";
	let areaPath = "";
	if (hasHistory) {
		const min = Math.min(...history) * 0.9;
		const max = Math.max(...history) * 1.02;
		const span = max - min || 1;
		const chartH = height - pad * 2;
		const pts = history.map((v, i) => ({
			x: (i / (history.length - 1)) * width,
			y: pad + chartH - ((v - min) / span) * chartH,
		}));
		linePath = smoothPath(pts);
		areaPath = `${linePath} L ${pts[pts.length - 1].x} ${height} L ${pts[0].x} ${height} Z`;
	}

	return (
		<div className="eff-card chart-card">
			<div className="eff-head">
				<div className="eff-titles">
					<span className="eff-label">{i18n.t("analytics.efficiency")}</span>
					<span className="eff-sub">
						{i18n.t("analyticsExtra.compositeDescription")}
					</span>
				</div>
				<div className="eff-scoreblock">
					<span className={`eff-score${hasScore ? "" : " nodata"}`}>
						{hasScore ? score : "—"}
						<span className="eff-max">/100</span>
					</span>
					<span className={`eff-delta${!hasScore ? " nodata" : deltaIsNegative ? " negative" : ""}`}>
						{hasScore ? delta ?? "" : i18n.t("analyticsExtra.noData")}
					</span>
				</div>
			</div>

			{/* score trend over time */}
			<div className="eff-trend" ref={trendRef}>
				{hasHistory ? (
					<svg
						viewBox={`0 0 ${width} ${height}`}
						preserveAspectRatio="none"
						className="eff-trend-svg"
					>
						<defs>
							<linearGradient id="effGrad" x1="0" y1="0" x2="0" y2="1">
								<stop offset="0%" stopColor="#22c55e" stopOpacity="0.25" />
								<stop offset="100%" stopColor="#22c55e" stopOpacity="0" />
							</linearGradient>
						</defs>
						<path d={areaPath} fill="url(#effGrad)" />
						<path
							d={linePath}
							fill="none"
							stroke="#22c55e"
							strokeWidth="2.5"
							strokeLinecap="round"
							strokeLinejoin="round"
						/>
					</svg>
				) : (
					<div className="eff-trend-empty">
						{i18n.t("analyticsExtra.scoreHistory")}
					</div>
				)}
			</div>

			{/* composite bar */}
			<div className="eff-bar">
				<div
					className="eff-bar-fill"
					style={{ width: hasScore ? `${score}%` : "0%" }}
				/>
			</div>

			{/* sub-metric breakdown */}
			<div className="eff-subs">
				{subs.map((s) => (
					<div className="eff-sub-item" key={s.label}>
						<span className="eff-sub-label">{s.label}</span>
						<span className="eff-sub-value">
							{s.value != null ? s.value : "—"}
						</span>
					</div>
				))}
			</div>
		</div>
	);
}
