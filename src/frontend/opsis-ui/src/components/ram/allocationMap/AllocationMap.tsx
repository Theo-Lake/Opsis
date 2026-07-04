import "./AllocationMap.css";

interface Segment {
	label: string;
	gb: number;
	color: string;
}

interface AllocationMapProps {
	appsGb?: number;
	cacheGb?: number;
	kernelGb?: number;
	freeGb?: number;
	totalGb?: number;
}

export default function AllocationMap({ appsGb = 0, cacheGb = 0, kernelGb = 0, freeGb = 0, totalGb = 1 }: AllocationMapProps) {
	const segments: Segment[] = [
		{ label: "Apps",   gb: appsGb,   color: "#22c55e" },
		{ label: "Cache",  gb: cacheGb,  color: "#3b82f6" },
		{ label: "System", gb: kernelGb, color: "#a855f7" },
		{ label: "Free",   gb: freeGb,   color: "rgba(255,255,255,0.15)" },
	];

	const hasData = totalGb > 0;

	return (
		<div className="allocation-map">
			<span className="allocation-map-title">ALLOCATION MAP</span>

			{hasData ? (
				<>
					<div className="allocation-pill">
						{segments.map((s, i) => (
							<div
								key={s.label}
								className="allocation-pill-segment"
								style={{
									width: `${(s.gb / totalGb) * 100}%`,
									background: s.color,
									borderRadius:
										i === 0 ? "999px 0 0 999px" :
										i === segments.length - 1 ? "0 999px 999px 0" :
										"0",
								}}
							/>
						))}
					</div>

					<div className="allocation-legend">
						{segments.map(s => (
							<div key={s.label} className="allocation-legend-item">
								<span className="allocation-dot" style={{ background: s.color }} />
								<span className="allocation-gb">{s.gb.toFixed(1)} GB</span>
								<span className="allocation-label">{s.label}</span>
							</div>
						))}
					</div>
				</>
			) : (
				<div className="allocation-nodata">no data</div>
			)}
		</div>
	);
}
