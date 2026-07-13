import { useEffect, useState } from "react";
import { useArgusFeed, type ArgusEvent } from "../../../hooks/useArgus";
import "./ActivityFeed.css";
import i18n from "../../../i18n";

// Dot colour per event kind (matches the kinds ArgusFeed.Push emits on the backend).
const KIND_COLOR: Record<string, string> = {
	action: "#22c55e",   // did something: rebalanced, suspended, pre-cached
	recovery: "#3b82f6", // eased or released restrictions
	flag: "#f5a524",     // flagged a risk, kill awaits approval
	denied: "#ef4444",   // user denied / rolled back
	// TODO retrain: add "retrain" -> "#a855f7" here (and have the backend Push a "retrain"
	// event: "Trained on N new samples" / "model refreshed") once self-retraining is wired.
};

// "12s ago" / "3m ago" / "2h ago" / "1d ago"
function relTime(iso: string): string {
	const s = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
	if (s < 60) return `${s}s ago`;
	const m = Math.floor(s / 60);
	if (m < 60) return `${m}m ago`;
	const h = Math.floor(m / 60);
	if (h < 24) return `${h}h ago`;
	return `${Math.floor(h / 24)}d ago`;
}

// Highlight an "App: rest" prefix so app names pop in blue (same convention as the toasts).
function renderDetail(detail: string) {
	const i = detail.indexOf(":");
	if (i === -1) return detail;
	return (
		<>
			<span className="af-app">{detail.slice(0, i)}</span>
			{detail.slice(i + 1)}
		</>
	);
}

export default function ActivityFeed() {
	const events: ArgusEvent[] = useArgusFeed();
	const [, tick] = useState(0);

	// Refresh the relative timestamps even when no new events arrive.
	useEffect(() => {
		const id = setInterval(() => tick((n) => n + 1), 15000);
		return () => clearInterval(id);
	}, []);

	return (
		<div className="activity-feed">
			<div className="af-head">
				<span className="af-kicker">{i18n.t("argus.currentActivity")}</span>
				<span className="af-sub">{i18n.t("argus.doingNow")}</span>
			</div>

			{events.length === 0 ? (
				<div className="af-empty">{i18n.t("argus.idle")}</div>
			) : (
				<ul className="af-list">
					{events.map((e, i) => (
						// key by timestamp so only genuinely new rows mount (and animate in)
						<li className="af-item" key={`${e.at}-${i}`}>
							<span className="af-dot" style={{ color: KIND_COLOR[e.kind] ?? "#3b82f6" }} />
							<div className="af-text">
								<span className="af-title">{e.title}</span>
								<span className="af-detail">{renderDetail(e.detail)}</span>
							</div>
							<span className="af-time">{relTime(e.at)}</span>
						</li>
					))}
				</ul>
			)}
		</div>
	);
}
