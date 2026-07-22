import { useEffect, useRef, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { primaryMonitor } from "@tauri-apps/api/window";
import { LogicalPosition, LogicalSize } from "@tauri-apps/api/dpi";
import { ShieldAlert, Zap, Skull, AlarmClock, X } from "lucide-react";
import { connection } from "../../hooks/useTelemetry";
import type { ConfirmRequest, ArgusEvent } from "../../hooks/useArgus";
import "./ArgusToastHost.css";
import i18n from "../../i18n";

// Single transparent always-on-top window that renders the toast stack. Two kinds share it:
//   confirm - Approve/Dismiss, waits until answered (SafeMode, or any kill)
//   info    - "Argus did X" FYI, no buttons, auto-dismisses (SafeMode off + notifications on)
// Newest sits at the bottom (nearest the corner); up to MAX_VISIBLE show, older overflow into a
// "+N" chip. The queue is capped so a flood of auto-actions can't grow it without bound.
const MAX_VISIBLE = 4;
const MAX_QUEUE = 8;
const CARD_CONFIRM = 154; // fits title + 2-line reason + buttons
const CARD_INFO = 110;    // buttonless, so shorter (room for a full 2-line reason)
const GAP = 10;
const MORE_H = 26;
const INSET = 16;         // also breathing room so card glows fade before the window edge
const WIN_W = 372;
const TASKBAR = 56;
const INFO_MS = 10000;    // info toasts linger this long
const RISK_MS = 14000;    // risk alerts linger a little longer - they matter more
const WATCHDOG_MS = 14000; // watchdog reminders linger like risk alerts
const LEAVE_MS = 260;     // exit animation length - card slides out + the stack closes the gap

type Toast =
	| { kind: "confirm"; id: string; reason: string; decision: string }
	| { kind: "info"; id: string; title: string; detail: string; count?: number; groupKey?: string }
	| { kind: "risk"; id: string; title: string; detail: string }
	| { kind: "watchdog"; id: string; title: string; detail: string };

const cardH = (t: Toast) => (t.kind === "confirm" ? CARD_CONFIRM : CARD_INFO);

// Reasons come as "AppName: what's happening" - highlight the app name.
function renderReason(reason: string) {
	const i = reason.indexOf(":");
	if (i === -1) return reason;
	return (
		<>
			<span className="argus-card-app">{reason.slice(0, i)}</span>
			{reason.slice(i + 1)}
		</>
	);
}

function settingOn(key: string): boolean {
	try {
		return JSON.parse(localStorage.getItem("opsis-settings") ?? "{}")[key] !== false;
	} catch {
		return true;
	}
}

function groupArgusNotifications(): boolean {
	try {
		return JSON.parse(localStorage.getItem("opsis-settings") ?? "{}")
			.groupArgusNotifs === true;
	} catch {
		return false;
	}
}

export default function ArgusToastHost() {
	const [queue, setQueue] = useState<Toast[]>([]);
	// Cards mid-exit: still rendered (collapsing) but already fated for removal.
	const [leaving, setLeaving] = useState<ReadonlySet<string>>(new Set());
	const leavingRef = useRef<ReadonlySet<string>>(new Set());
	const dismissTimers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
	const monitorRef = useRef<{ w: number; h: number } | null>(null);

	// Fluid exit: mark the card as leaving so CSS collapses it (slide out + the gap closes),
	// then actually drop it from the queue once the animation has played.
	const startLeave = (id: string) => {
		const dismissTimer = dismissTimers.current.get(id);
		if (dismissTimer) clearTimeout(dismissTimer);
		dismissTimers.current.delete(id);
		leavingRef.current = new Set(leavingRef.current).add(id);
		setLeaving((prev) => new Set(prev).add(id));
		setTimeout(() => {
			setQueue((q) => q.filter((t) => t.id !== id));
			setLeaving((prev) => {
				const next = new Set(prev);
				next.delete(id);
				leavingRef.current = next;
				return next;
			});
		}, LEAVE_MS);
	};

	const scheduleDismiss = (id: string, delay: number) => {
		const previous = dismissTimers.current.get(id);
		if (previous) clearTimeout(previous);
		dismissTimers.current.set(id, setTimeout(() => startLeave(id), delay));
	};

	// Append a toast, then cap the queue by dropping the OLDEST info toasts (confirmations,
	// which need an answer, are never dropped).
	const push = (t: Toast) =>
		setQueue((q) => {
			let next = [...q, t];
			let over = next.length - MAX_QUEUE;
			if (over > 0) {
				next = next.filter((item) => {
					if (over > 0 && item.kind === "info") {
						over--;
						return false;
					}
					return true;
				});
			}
			return next;
		});

	useEffect(() => {
		const onConfirm = (req: ConfirmRequest) => {
			if (!settingOn("argusNotifs")) return;
			push({ kind: "confirm", id: req.actionId, reason: req.reason, decision: req.decision });
		};
		const onExpired = ({ actionId }: { actionId: string }) => startLeave(actionId);

		const onActivity = (e: ArgusEvent) => {
			// Risk alert: a high-risk process was flagged (score > 90). Has its own setting and
			// shows regardless of Safe Mode - a security warning shouldn't be silenced.
			// TODO(backend): emit a dedicated risk-alert event; for now we ride the "flag" kind.
			if (e.kind === "flag") {
				if (!settingOn("riskAlerts")) return;
				const id = `risk-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
				push({ kind: "risk", id, title: e.title, detail: e.detail });
				scheduleDismiss(id, RISK_MS);
				return;
			}

			// Watchdog: a process has stayed suspended past the user's threshold. Own setting,
			// shows regardless of Safe Mode (it's a reminder, not an Argus action to approve).
			if (e.kind === "watchdog") {
				if (!settingOn("watchdogOn")) return;
				const id = `watchdog-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
				push({
					kind: "watchdog",
					id,
					title: i18n.t("watchdogNotificationTitle", {
						name: e.processName ?? e.title,
					}),
					detail: i18n.t("watchdogNotificationDetail", {
						count: e.durationMinutes ?? 0,
					}),
				});
				scheduleDismiss(id, WATCHDOG_MS);
				return;
			}

			// Info toast: only when SafeMode is OFF (the action already ran with no confirmation)
			// and notifications are on.
			if (!settingOn("argusNotifs") || settingOn("safeMode")) return;
			if (e.kind !== "info" && e.kind !== "action" && e.kind !== "recovery") return;
			const processName = e.processName?.trim();
			if (groupArgusNotifications() && processName) {
				const appKey = processName.toLowerCase();
				setQueue((q) => {
					const existing = q.find(
						(item) =>
							item.kind === "info" &&
							item.groupKey === appKey &&
							!leavingRef.current.has(item.id),
					);
					const id = existing?.id ??
						`info-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
					scheduleDismiss(id, INFO_MS);
					const count = existing?.kind === "info" ? (existing.count ?? 1) + 1 : 1;
					const grouped: Toast = {
						kind: "info",
						id,
						title: `${processName} — ${count} ${count === 1 ? "action" : "actions"}`,
						detail: e.detail,
						count,
						groupKey: appKey,
					};
					if (!existing) {
						let next = [...q, grouped];
						let over = next.length - MAX_QUEUE;
						if (over > 0) {
							next = next.filter((item) => {
								if (over > 0 && item.kind === "info") {
									over--;
									return false;
								}
								return true;
							});
						}
						return next;
					}
					return q.map((item) => item.id === id ? grouped : item);
				});
				return;
			}
			const id = `info-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
			push({ kind: "info", id, title: e.title, detail: e.detail });
			scheduleDismiss(id, INFO_MS);
		};

		connection.on("ConfirmAction", onConfirm);
		connection.on("ActionExpired", onExpired);
		connection.on("ArgusActivity", onActivity);
		return () => {
			for (const timer of dismissTimers.current.values()) clearTimeout(timer);
			dismissTimers.current.clear();
			connection.off("ConfirmAction", onConfirm);
			connection.off("ActionExpired", onExpired);
			connection.off("ArgusActivity", onActivity);
		};
	}, []);

	const visible = queue.slice(-MAX_VISIBLE); // newest MAX_VISIBLE (queue keeps newest at the end)
	const waiting = queue.length - visible.length;

	// Resize + reposition + show/hide to fit the visible stack (variable card heights).
	useEffect(() => {
		(async () => {
			const win = getCurrentWindow();
			if (visible.length === 0) {
				await win.hide().catch(() => {});
				return;
			}
			if (!monitorRef.current) {
				const m = await primaryMonitor();
				if (m) monitorRef.current = { w: m.size.width / m.scaleFactor, h: m.size.height / m.scaleFactor };
			}
			const mon = monitorRef.current;
			if (!mon) return;

			const stackH = visible.reduce((s, t) => s + cardH(t), 0) + GAP * (visible.length - 1);
			const winH = stackH + INSET * 2 + (waiting > 0 ? MORE_H + GAP : 0);
			await win.setSize(new LogicalSize(WIN_W, winH));
			await win.setPosition(new LogicalPosition(mon.w - WIN_W - INSET, mon.h - TASKBAR - winH));
			await win.show().catch(() => {});
		})();
	}, [queue]); // eslint-disable-line react-hooks/exhaustive-deps

	const respond = async (actionId: string, approved: boolean) => {
		startLeave(actionId);
		try {
			await fetch(
				`http://localhost:5000/api/argus/confirm/${actionId}?approved=${approved}`,
				{ method: "POST" },
			);
		} catch {}
	};

	return (
		<div className="argus-stack" style={{ padding: INSET }}>
			{waiting > 0 && <div className="argus-more">+{waiting} more</div>}

			{visible.map((t) => (
				<div
					className={`argus-card ${t.kind}${t.kind === "confirm" && t.decision === "killProcess" ? " kill-confirm" : ""}${leaving.has(t.id) ? " leaving" : ""}`}
					key={t.id}
					style={{ height: leaving.has(t.id) ? 0 : cardH(t) }}
				>
					{/* Close: on confirm cards this IS a dismiss (deny) - Argus still gets an answer. */}
					<button
						className="argus-card-close"
						aria-label={i18n.t("common.closeNotification")}
						onClick={() =>
							t.kind === "confirm" ? respond(t.id, false) : startLeave(t.id)
						}
					>
						<X size={13} strokeWidth={2.2} />
					</button>
					<div className="argus-card-icon">
						{t.kind === "confirm" && t.decision === "killProcess" ? (
							<Skull size={18} strokeWidth={1.8} />
						) : t.kind === "confirm" ? (
							<ShieldAlert size={18} strokeWidth={1.8} />
						) : t.kind === "risk" ? (
							<Skull size={18} strokeWidth={1.8} />
						) : t.kind === "watchdog" ? (
							<AlarmClock size={18} strokeWidth={1.8} />
						) : (
							<Zap size={18} strokeWidth={1.8} />
						)}
					</div>
					<div className="argus-card-body">
						<span className="argus-card-title">
							{t.kind === "confirm" ? "Argus needs your approval" : t.title}
						</span>
						<span className="argus-card-reason">
							{t.kind === "confirm" ? renderReason(t.reason || t.decision) : t.detail}
						</span>
						{t.kind === "confirm" && (
							<div className="argus-card-actions">
								<button className="argus-card-btn approve" onClick={() => respond(t.id, true)}>
									Approve
								</button>
								<button className="argus-card-btn dismiss" onClick={() => respond(t.id, false)}>
									Dismiss
								</button>
							</div>
						)}
					</div>
				</div>
			))}
		</div>
	);
}
