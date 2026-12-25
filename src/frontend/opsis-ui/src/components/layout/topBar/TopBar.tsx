import { useEffect, useRef, useState } from "react";
import { Pause, Play } from "lucide-react";
import { useTelemetry } from "../../../context/TelemetryContext";
import type { SystemActivity } from "../../../context/MonitoringContext";
import "./TopBar.css";
import { useTranslation } from "react-i18next";

interface TopBarProps {
	title:    string;
	paused:   boolean;
	activity: SystemActivity;
	onToggle: () => void;
}

export default function TopBar({ title, paused, activity, onToggle }: TopBarProps) {
	const { t } = useTranslation();
	const { lastUpdated, status } = useTelemetry();

	// A heavy backend op (DB delete/optimize, retrain) overrides paused/offline on the pill.
	const busy = activity !== "idle";
	const busyLabel =
		activity === "deleting"
			? t("shell.status.deletingDb")
			: activity === "optimizing"
				? t("shell.status.optimizingDb")
				: t("shell.status.retraining");
	const [stoppedSec, setStoppedSec] = useState(0);
	const [agoSec, setAgoSec]         = useState(0);
	const pauseRef = useRef<ReturnType<typeof setInterval> | null>(null);
	const agoRef   = useRef<ReturnType<typeof setInterval> | null>(null);

	// Paused countdown
	useEffect(() => {
		if (paused) {
			setStoppedSec(0);
			pauseRef.current = setInterval(() => setStoppedSec(s => s + 1), 1000);
		} else {
			if (pauseRef.current) clearInterval(pauseRef.current);
		}
		return () => { if (pauseRef.current) clearInterval(pauseRef.current); };
	}, [paused]);

	// Live "Xs ago" ticker — resets whenever a new telemetry payload arrives
	useEffect(() => {
		if (agoRef.current) clearInterval(agoRef.current);
		if (!lastUpdated) { setAgoSec(0); return; }
		setAgoSec(Math.floor((Date.now() - lastUpdated.getTime()) / 1000));
		agoRef.current = setInterval(() => {
			setAgoSec(Math.floor((Date.now() - lastUpdated.getTime()) / 1000));
		}, 1000);
		return () => { if (agoRef.current) clearInterval(agoRef.current); };
	}, [lastUpdated]);

	// Telemetry normally arrives once per second. Keep that healthy 0-1s window stable instead
	// of flashing "1s" immediately before every payload resets the label to "just now".
	const agoLabel = agoSec <= 1
		? t("shell.status.justNow")
		: agoSec < 60
			? t("shell.status.secondsAgo", { count: agoSec })
			: t("shell.status.minutesAgo", { count: Math.floor(agoSec / 60) });

	return (
		<div className="topbar">
			<h1 className="topbar-title">{t(`shell.nav.${title.toLowerCase()}`, { defaultValue: title })}</h1>

			<div className="topbar-right">
				<div className={`live-pill${busy ? ` ${activity}` : paused ? " paused" : status !== "connected" ? " offline" : ""}`}>
					<span className="live-dot" />
					<span className="live-label">
						{busy ? busyLabel : paused ? t("shell.status.paused") : status !== "connected" ? t("shell.status.offline") : t("shell.status.live")}
					</span>
					<span className="live-divider">|</span>
					<span className="live-ago">
						{busy ? t("shell.status.pleaseWait") : paused ? t("shell.status.stopped", { count: stoppedSec }) : status !== "connected" ? t("shell.status.noSignal") : lastUpdated ? agoLabel : "—"}
					</span>
				</div>

				<button
					data-tutorial="pause-button"
					className={`pause-btn${paused ? " resume" : ""}`}
					onClick={onToggle}
					disabled={busy}
				>
					{paused ? <Play size={13} strokeWidth={2} /> : <Pause size={13} strokeWidth={2} />}
					{paused ? t("shell.status.resume") : t("shell.status.pause")}
				</button>
			</div>
		</div>
	);
}
