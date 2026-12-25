import { useEffect, useState } from "react";
import { Brain, Power } from "lucide-react";
import { useArgusSettings } from "../../../hooks/useArgus";
import { useTelemetry } from "../../../context/TelemetryContext";
import { useMonitoring } from "../../../context/MonitoringContext";
import "./argusTab.css";
import i18n from "../../../i18n";

// Telemetry arrives every ~1s; if we've heard nothing for this long the backend is dead.
// Catches silent deaths faster than SignalR's own status flag can.
const STALE_MS = 4000;

export default function ArgusTab() {
	const { argusEnabled, setArgusEnabled } = useArgusSettings();
	const { telemetry, status, lastUpdated } = useTelemetry();
	const { paused } = useMonitoring();

	// Tick once a second so the staleness check re-evaluates even when no telemetry arrives.
	const [now, setNow] = useState(Date.now());
	useEffect(() => {
		const t = setInterval(() => setNow(Date.now()), 1000);
		return () => clearInterval(t);
	}, []);

	// Real count of processes Argus is watching (from live telemetry, not the activity feed).
	const processCount: number = telemetry?.processes?.length ?? 0;

	// Backend liveness from BOTH signals: SignalR says the socket dropped, OR telemetry went
	// stale (silent death). Monitoring-paused stops telemetry too while the socket stays up -
	// that's not "offline", so staleness is ignored while paused.
	const stale =
		lastUpdated == null || now - lastUpdated.getTime() >= STALE_MS;
	const disconnected = status !== "connected" || (stale && !paused);
	const argusActive = argusEnabled && !paused;

	// Three distinct states, in priority order:
	//   disconnected - backend unreachable; the setting is irrelevant
	//   off          - backend alive, user turned Argus off (resting)
	//   optimising   - backend alive, Argus on
	const state = disconnected
		? "disconnected"
		: argusActive
			? "optimising"
			: "off";
	const connected = !disconnected;

	const title =
		state === "disconnected"
			? i18n.t("argus.offline")
			: state === "off"
				? i18n.t("argus.resting")
				: i18n.t("argus.optimising");
	const engineStatus =
		state === "disconnected"
			? i18n.t("argus.noSignal")
			: state === "off"
				? i18n.t("argus.resting")
				: i18n.t("argus.activeSweeping");

	return (
		<div className={`argus-tab ${state}`}>
			<div className="argus-tab-icon">
				<Brain size={22} strokeWidth={1.7} />
			</div>

			<div className="argus-tab-body">
				<div className="argus-tab-headline">
					<span className="argus-tab-title">
						{i18n.t("argus.isState", { state: title })}
					</span>
					<span className="argus-tab-dot" />
					<span className="argus-tab-badge">
						{i18n.t("argus.device")}
					</span>
				</div>

				<p className="argus-tab-desc">
					{state === "disconnected" ? (
						i18n.t("argus.unreachable")
					) : state === "off" ? (
						i18n.t("argus.restingDescription")
					) : processCount > 0 ? (
						<>
							{i18n.t("argus.watching", { count: processCount })}
						</>
					) : (
						i18n.t("argus.waiting")
					)}
				</p>
			</div>

			<div className="argus-tab-engine">
				<button
					data-tutorial="argus-power"
					className="argus-tab-power"
					onClick={() => setArgusEnabled(!argusActive)}
					disabled={!connected || paused}
					title={
						paused
							? i18n.t("shell.pauseBanner")
							: !connected
							? i18n.t("argus.backendUnreachable")
							: argusActive
								? i18n.t("argus.turnOff")
								: i18n.t("argus.turnOn")
					}
				>
					<Power size={20} strokeWidth={2.2} />
				</button>
				<div className="argus-tab-engine-text">
					<span className="argus-tab-engine-label">{i18n.t("argus.engine")}</span>
					<span className="argus-tab-engine-status">
						{engineStatus}
					</span>
				</div>
			</div>
		</div>
	);
}
