import "./ComparisonTile.css";
import { useTranslation } from "react-i18next";

interface ComparisonTileProps {
	metric: string; // e.g. "Avg CPU"
	unit?: string; // e.g. "%", "°C"
	on?: number; // actual value with Argus
	off?: number; // actual value without Argus (the baseline)
	betterLower?: boolean | null; // null = show change without judging the direction
}

// Plain-language with/without card: real values + a clear "X% lower/higher" verdict.
// TODO(logic): fed from /api/analytics/comparison (raw on/off averages per metric).
export default function ComparisonTile({
	metric,
	unit = "",
	on,
	off,
	betterLower = true,
}: ComparisonTileProps) {
	const { t } = useTranslation();
	const hasData = on != null && off != null;
	const canDelta = hasData && off !== 0;
	const pct = canDelta ? ((on! - off!) / off!) * 100 : 0;
	const good = betterLower == null ? null : betterLower ? pct <= 0 : pct >= 0;
	const fmt = (v: number) => `${v.toFixed(1)}${unit}`;

	return (
		<div className="cmp-tile">
			<span className="cmp-tile__metric">{metric}</span>

			{hasData ? (
				<>
					<div className="cmp-tile__rows">
						<div className="cmp-tile__row">
							<span className="cmp-tile__k">
								<span className="cmp-tile__dot on" /> {t("analytics.withArgus")}
							</span>
							<span className="cmp-tile__v">{fmt(on!)}</span>
						</div>
						<div className="cmp-tile__row">
							<span className="cmp-tile__k">
								<span className="cmp-tile__dot off" /> {t("analytics.withoutArgus")}
							</span>
							<span className="cmp-tile__v muted">{fmt(off!)}</span>
						</div>
					</div>

					{canDelta && (
						<span
							className={`cmp-tile__delta ${good == null ? "neutral" : good ? "good" : "bad"}`}
						>
							{pct < 0 ? "▼" : pct > 0 ? "▲" : ""}{" "}
							{Math.abs(pct).toFixed(0)}%{" "}
							{pct === 0 ? t("analytics.same") : pct < 0 ? t("analytics.lower") : t("analytics.higher")}
						</span>
					)}
				</>
			) : (
				<div className="cmp-tile__nodata">
					<span className="cmp-tile__novalue">—</span>
					<span className="cmp-tile__hint">
						{t("analytics.runOff")}
					</span>
				</div>
			)}
		</div>
	);
}
