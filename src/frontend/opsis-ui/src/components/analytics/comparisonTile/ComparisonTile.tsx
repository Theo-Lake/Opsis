import "./ComparisonTile.css";

interface ComparisonTileProps {
	metric: string; // e.g. "Avg RAM"
	onValue?: number; // normalized index with Argus ON (undefined = no data)
	offValue?: number; // normalized baseline with Argus OFF (usually ~1.0)
	improvement?: string; // e.g. "-12%"
	betterLower?: boolean; // lower index is better (default true)
}

// One with/without metric, per-session normalized (1.0 = Argus-off baseline). No data = "—".
// TODO(logic): feed onValue/offValue/improvement from the normalized "non-Argus" vs "Argus" store.
export default function ComparisonTile({
	metric,
	onValue,
	offValue,
	improvement,
	betterLower = true,
}: ComparisonTileProps) {
	const hasData = onValue !== undefined && offValue !== undefined;
	const max = hasData ? Math.max(onValue!, offValue!, 1) : 1;
	const good = hasData
		? betterLower
			? onValue! <= offValue!
			: onValue! >= offValue!
		: false;

	return (
		<div className="cmp-tile">
			<span className="cmp-tile__metric">{metric}</span>

			<span
				className={`cmp-tile__delta${hasData ? (good ? " good" : " bad") : " nodata"}`}
			>
				{hasData ? improvement ?? "" : "—"}
			</span>

			<div className="cmp-tile__bars">
				<div className="cmp-tile__row">
					<span className="cmp-tile__tag on">Argus On</span>
					<div className="cmp-tile__track">
						<div
							className="cmp-tile__fill on"
							style={{ width: hasData ? `${(onValue! / max) * 100}%` : "0%" }}
						/>
					</div>
					<span className="cmp-tile__val">
						{hasData ? onValue!.toFixed(2) : "—"}
					</span>
				</div>
				<div className="cmp-tile__row">
					<span className="cmp-tile__tag off">Off</span>
					<div className="cmp-tile__track">
						<div
							className="cmp-tile__fill off"
							style={{ width: hasData ? `${(offValue! / max) * 100}%` : "0%" }}
						/>
					</div>
					<span className="cmp-tile__val">
						{hasData ? offValue!.toFixed(2) : "—"}
					</span>
				</div>
			</div>
		</div>
	);
}
