import { useEffect, useState } from "react";
import { useArgusConfirmations, useArgusMetrics } from "../../../hooks/useArgus";
import "./Recommendations.css";
import i18n from "../../../i18n";

// Argus recommendations - the "needs-you / at-a-glance" panel (Current Activity is the full log).
//   SafeMode ON  -> Argus asks first: pending approvals rendered with Apply / Dismiss (same
//                   content as the confirmation popups).
//   SafeMode OFF -> Argus acts on its own: a compact autopilot summary, NOT a repeat of the feed.
// Kills always require approval even in SafeMode OFF, so any pending confirmations are shown with
// buttons at the top regardless of mode.

// Read SafeMode from the shared settings blob and stay in sync if it's toggled elsewhere.
function useSafeMode(): boolean {
	const read = () => {
		try {
			return (
				JSON.parse(localStorage.getItem("opsis-settings") ?? "{}")
					.safeMode !== false
			);
		} catch {
			return true;
		}
	};
	const [safeMode, setSafeMode] = useState(read);
	useEffect(() => {
		const sync = () => setSafeMode(read());
		window.addEventListener("storage", sync);
		window.addEventListener("focus", sync);
		return () => {
			window.removeEventListener("storage", sync);
			window.removeEventListener("focus", sync);
		};
	}, []);
	return safeMode;
}

// decision -> severity badge + the verb shown as the card's accent
const DECISION_META: Record<
	string,
	{ sev: "high" | "med" | "low"; verb: string }
> = {
	killProcess: { sev: "high", verb: "terminate" },
	suspendProcess: { sev: "high", verb: "freeze" },
	setPriorityProcess: { sev: "med", verb: "throttle" },
	resumeProcess: { sev: "low", verb: "resume" },
	restorePriorityProcess: { sev: "low", verb: "restore" },
};

const VERB_TITLE: Record<string, string> = {
	killProcess: "Terminate",
	suspendProcess: "Freeze",
	setPriorityProcess: "Throttle",
	resumeProcess: "Resume",
	restorePriorityProcess: "Restore",
};

// Reasons come as "AppName: what is happening - what Argus will do". Pull the app name and the
// "what" so we can build an imperative title ("Freeze Chrome") + a plain-English description.
function parseReason(reason: string): { app: string; what: string } {
	const colon = reason.indexOf(":");
	const app = colon === -1 ? "" : reason.slice(0, colon).trim();
	const rest = (colon === -1 ? reason : reason.slice(colon + 1)).trim();
	const dash = rest.lastIndexOf(" - ");
	const what = dash === -1 ? rest : rest.slice(0, dash).trim();
	return { app, what };
}

export default function Recommendations() {
	const safeMode = useSafeMode();
	const { pending, respond } = useArgusConfirmations();
	const { data: metrics } = useArgusMetrics();

	const count = pending.length;
	const badge = count > 0
		? i18n.t("argus.pending", { count })
		: safeMode ? i18n.t("argus.monitoring") : i18n.t("argus.autopilot");

	const actions = metrics?.actionsToday;
	const autoSub =
		actions !== undefined
			? i18n.t("argus.autoActions", { count: actions })
			: i18n.t("argus.actingAutomatically");

	return (
		<div className="recs">
			<div className="recs-head">
				<span className="recs-kicker">{i18n.t("argus.recommended")}</span>
				<span className={`recs-badge${count > 0 ? " active" : ""}`}>
					{badge}
				</span>
			</div>

			<div className="recs-list">
				{/* pending approvals — actionable in either mode (kills always need you) */}
				{pending.map((p) => {
					const meta = DECISION_META[p.decision] ?? {
						sev: "med" as const,
						verb: "adjust",
					};
					const { app, what } = parseReason(p.reason);
					const title = `${VERB_TITLE[p.decision] ?? "Adjust"} ${app}`.trim();
					return (
						<div className="rec-card" key={p.actionId}>
							<div className="rec-top">
								<span className={`rec-sev ${meta.sev}`}>
									{meta.sev.toUpperCase()}
								</span>
								<span className="rec-metric">{meta.verb}</span>
							</div>
							<span className="rec-title">
								{title || i18n.t("argus.recommendation")}
							</span>
							<span className="rec-desc">{what || p.reason}</span>
							<div className="rec-actions">
								<button
									className="rec-btn apply"
									onClick={() => respond(p.actionId, true)}
								>
									{i18n.t("argus.apply")}
								</button>
								<button
									className="rec-btn dismiss"
									onClick={() => respond(p.actionId, false)}
								>
									{i18n.t("argus.dismiss")}
								</button>
							</div>
						</div>
					);
				})}

				{/* SafeMode ON, nothing pending: idle state */}
				{safeMode && count === 0 && (
					<div className="recs-empty">
						{i18n.t("argus.noPending")}
					</div>
				)}

				{/* SafeMode OFF: compact autopilot summary instead of duplicating the activity log */}
				{!safeMode && (
					<div className="rec-autopilot">
						<span className="rec-auto-pulse" />
						<div className="rec-auto-text">
							<span className="rec-auto-title">
								{i18n.t("argus.autopilotOn")}
							</span>
							<span className="rec-auto-sub">{autoSub}</span>
						</div>
					</div>
				)}
			</div>
		</div>
	);
}
