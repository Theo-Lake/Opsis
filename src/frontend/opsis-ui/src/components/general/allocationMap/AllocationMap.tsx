import "./AllocationMap.css";
import i18n from "../../../i18n";

export interface AllocSegment {
	label: string;
	value: number;
	color: string;
	detail?: string[]; // extra lines shown under the label (e.g. size, row count)
}

interface AllocationMapProps {
	title?: string;
	segments?: AllocSegment[];
	format?: (v: number) => string; // how to render each segment's value
}

// Generic stacked-proportion bar + labelled tiles. Used for RAM allocation and the Analytics
// Argus-on/off data split.
export default function AllocationMap({
	title = i18n.t("monitor.ram.allocation"),
	segments = [],
	format = (v) => v.toFixed(1),
}: AllocationMapProps) {
	const total = segments.reduce((a, s) => a + s.value, 0);
	const hasData = total > 0;

	return (
		<div className="allocation-map chart-card">
			<span className="allocation-map-title">{title}</span>

			{hasData ? (
				<>
					<div className="allocation-pill">
						{segments.map((s, i) => (
							<div
								key={s.label}
								className="allocation-pill-segment"
								style={{
									width: `${(s.value / total) * 100}%`,
									background: s.color,
									borderRadius:
										i === 0
											? "999px 0 0 999px"
											: i === segments.length - 1
												? "0 999px 999px 0"
												: "0",
								}}
							/>
						))}
					</div>

					<div className="allocation-legend">
						{segments.map((s) => (
							<div key={s.label} className="allocation-legend-item">
								<span
									className="allocation-dot"
									style={{ background: s.color }}
								/>
								<span className="allocation-gb">
									{format(s.value)}
								</span>
								<span className="allocation-label">{s.label}</span>
								{s.detail?.map((d, i) => (
									<span key={i} className="allocation-detail">
										{d}
									</span>
								))}
							</div>
						))}
					</div>
				</>
			) : (
				<div className="allocation-nodata">{i18n.t("common.noData")}</div>
			)}
		</div>
	);
}
