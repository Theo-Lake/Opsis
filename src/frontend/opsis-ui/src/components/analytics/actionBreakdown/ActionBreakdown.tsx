import "./ActionBreakdown.css";
import i18n from "../../../i18n";

export interface ActionSegment {
	label: string; // e.g. "Throttled", "Suspended", "Killed"
	value: number;
	color: string;
}

interface ActionBreakdownProps {
	title?: string;
	segments?: ActionSegment[];
}

const R = 42;
const C = 2 * Math.PI * R;

// Donut of what Argus did (throttled / suspended / killed, or predicted vs reactive).
// TODO(logic): feed segment counts from the persisted Argus action ledger.
export default function ActionBreakdown({
	title = "Action Breakdown",
	segments = [],
}: ActionBreakdownProps) {
	const total = segments.reduce((s, x) => s + x.value, 0);
	const hasData = total > 0;

	let offset = 0;
	const arcs = hasData
		? segments.map((seg) => {
				const frac = seg.value / total;
				const dash = frac * C;
				const arc = {
					color: seg.color,
					dasharray: `${dash} ${C - dash}`,
					dashoffset: -offset,
				};
				offset += dash;
				return arc;
			})
		: [];

	return (
		<div className="brk-card chart-card">
			<span className="brk-title">{title}</span>

			<div className="brk-body">
				<div className="brk-ring">
					<svg viewBox="0 0 100 100">
						<circle cx="50" cy="50" r={R} className="brk-track" />
						{arcs.map((a, i) => (
							<circle
								key={i}
								cx="50"
								cy="50"
								r={R}
								className="brk-arc"
								stroke={a.color}
								strokeDasharray={a.dasharray}
								strokeDashoffset={a.dashoffset}
								transform="rotate(-90 50 50)"
							/>
						))}
					</svg>
					<div className="brk-center">
						<span className="brk-total">{hasData ? total : "—"}</span>
						<span className="brk-total-label">{i18n.t("analytics.actions")}</span>
					</div>
				</div>

				<div className="brk-legend">
					{hasData ? (
						segments.map((seg) => (
							<div className="brk-legend-item" key={seg.label}>
								<span
									className="brk-dot"
									style={{ background: seg.color }}
								/>
								<span className="brk-legend-label">{seg.label}</span>
								<span className="brk-legend-val">{seg.value}</span>
							</div>
						))
					) : (
						<span className="brk-empty">{i18n.t("analytics.noActions")}</span>
					)}
				</div>
			</div>
		</div>
	);
}
