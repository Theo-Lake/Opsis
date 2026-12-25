import "./MaturityMeter.css";
import i18n from "../../../i18n";

interface MaturityMeterProps {
	percentReady?: number; // 0-100 model maturity; undefined = no data
	daysOfData?: number; // days of telemetry collected
	baselineHours?: number; // hours of Argus-OFF baseline captured
	confidence?: string; // e.g. "building", "good"
	daysRemaining?: number; // days of use left until mature; 0 = already there
	compact?: boolean; // slim variant for the Argus page note
}

// Cold-start / maturity widget. Argus needs data to get efficient; every Argus-OFF period grows
// the baseline that powers the with/without proof graphs.
// TODO(logic): feed maturity + data counts from the metrics/store (baseline hours, days of data).
export default function MaturityMeter({
	percentReady,
	daysOfData,
	baselineHours,
	confidence,
	daysRemaining,
	compact = false,
}: MaturityMeterProps) {
	const hasData = percentReady !== undefined;
	// "~5 days of use to go" / "fully matured". Days are calendar days that saw telemetry, so
	// this is remaining days of USE, not wall-clock time - hence the approximation marker.
	const eta = daysRemaining === undefined
		? null
		: daysRemaining <= 0
			? i18n.t("analytics.matured")
			: i18n.t("analytics.daysToGo", { count: daysRemaining });

	return (
		<div data-tutorial="model-maturity" className={`mat-card chart-card${compact ? " compact" : ""}`}>
			<div className="mat-head">
				<span className="mat-label">{i18n.t("analytics.maturity")}</span>
				<span className={`mat-pct${hasData ? "" : " nodata"}`}>
					{hasData ? i18n.t("analytics.ready", { count: percentReady }) : i18n.t("analytics.collectingBaseline")}
				</span>
			</div>

			<div className="mat-bar">
				<div
					className="mat-bar-fill"
					style={{ width: hasData ? `${percentReady}%` : "0%" }}
				/>
			</div>

			{eta && <span className="mat-eta">{eta}</span>}

			{!compact && (
				<div className="mat-meta">
					<span>
						{i18n.t("analytics.dataCollected")}:{" "}
						<strong>
							{daysOfData !== undefined ? i18n.t("analytics.days", { count: daysOfData }) : "—"}
						</strong>
					</span>
					<span>
						{i18n.t("analytics.baselineOff")}:{" "}
						<strong>
							{baselineHours !== undefined
								? `${baselineHours} h`
								: "—"}
						</strong>
					</span>
					<span>
						{i18n.t("analytics.confidence")}: <strong>{confidence ?? "—"}</strong>
					</span>
				</div>
			)}

			<p className="mat-note">
				{i18n.t("analytics.maturityNote")}
			</p>
		</div>
	);
}
