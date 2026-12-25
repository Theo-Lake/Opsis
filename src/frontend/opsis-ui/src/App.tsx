import { useEffect } from "react";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import { invoke } from "@tauri-apps/api/core";
import { WebviewWindow } from "@tauri-apps/api/webviewWindow";
import Splash from "./pages/splash";
import Overview from "./pages/monitor/overview/overview";
import CPU from "./pages/monitor/cpu/cpu";
import RAM from "./pages/monitor/ram/ram";
import Processes from "./pages/monitor/processes/processes";
import GPU from "./pages/monitor/gpu/gpu";
import Priorities from "./pages/optimize/priorities/priorities";
import Risk from "./pages/analyze/risk/risk";
import Analytics from "./pages/analyze/analytics/analytics";
import Argus from "./pages/optimize/argus/argus";
import Settings from "./pages/analyze/settings/settings";
import ArgusToastHost from "./pages/popup/ArgusToastHost";
import { TelemetryProvider } from "./context/TelemetryContext";
import { MonitoringProvider } from "./context/MonitoringContext";
import { ModesProvider } from "./context/ModesContext";
import Database from "./pages/analyze/database/database";
import { connection } from "./hooks/useTelemetry";
import Tutorial from "./pages/tutorial/tutorial";

// The toast host loads the same app with ?toasts=1 (MemoryRouter ignores real URLs, so a query
// flag picks the mode). It renders ONLY the notification stack - no providers, router, or nav.
const isToastHost = new URLSearchParams(window.location.search).has("toasts");

// Spawn the single hidden toast-host window once. It stays alive, listens for confirmations,
// and shows/resizes itself when Argus needs approval.
async function ensureToastHost() {
	if (await WebviewWindow.getByLabel("toast-host")) return;
	new WebviewWindow("toast-host", {
		url: "/?toasts=1",
		width: 384,
		height: 10,
		visible: false,
		decorations: false,
		transparent: true,
		shadow: false,
		alwaysOnTop: true,
		skipTaskbar: true,
		focus: false,
		resizable: false,
	});
}

function App() {
	// Sync persisted settings to the Tauri backend on startup, so behaviours like
	// minimise-to-tray work even if the user never opens the Settings page this session.
	// (Runs before the toast-mode return - hooks must be called unconditionally.)
	useEffect(() => {
		if (isToastHost) return;
		let cancelled = false;
		let argusRetry: ReturnType<typeof setTimeout> | undefined;
		let killRetry: ReturnType<typeof setTimeout> | undefined;
		let safeModeRetry: ReturnType<typeof setTimeout> | undefined;
		try {
			const raw = localStorage.getItem("opsis-settings");
			const s = JSON.parse(raw ?? "{}");
			const killAllowed = s.allowKill === true;
			const safeMode = s.safeMode !== false;
			// "Start Argus automatically" is the startup authority. Missing/false stays safely off.
			const argusEnabled = s.argusStartup === true;
			const syncKillPermission = () => {
				if (cancelled) return;
				connection.invoke("SetArgusKillAllowed", killAllowed).catch(() => {
					if (!cancelled) killRetry = setTimeout(syncKillPermission, 3000);
				});
			};
			const syncSafeMode = () => {
				if (cancelled) return;
				connection.invoke("SetSafeMode", safeMode).catch(() => {
					if (!cancelled) safeModeRetry = setTimeout(syncSafeMode, 3000);
				});
			};
			const syncArgus = () => {
				if (cancelled) return;
				connection.invoke("SetArgusEnabled", argusEnabled).catch(() => {
					if (!cancelled) argusRetry = setTimeout(syncArgus, 3000);
				});
			};
			syncKillPermission();
			syncSafeMode();
			syncArgus();
			// Keep the backend aligned after any restart/reconnect without requiring Settings
			// or the Argus page to mount.
			connection.onreconnected(() => {
				syncKillPermission();
				syncSafeMode();
				syncArgus();
			});
			if (s.minimiseToTray !== undefined) {
				invoke("set_minimise_to_tray", {
					enabled: s.minimiseToTray,
				}).catch(console.error);
			}
			// Make every useArgusSettings consumer agree with the boot decision.
			localStorage.setItem(
				"opsis-settings",
				JSON.stringify({ ...s, argusEnabled }),
			);
		} catch {}
		ensureToastHost().catch(console.error);
		return () => {
			cancelled = true;
			if (argusRetry) clearTimeout(argusRetry);
			if (killRetry) clearTimeout(killRetry);
			if (safeModeRetry) clearTimeout(safeModeRetry);
		};
	}, []);

	if (isToastHost) return <ArgusToastHost />;

	return (
		<TelemetryProvider>
			<MonitoringProvider>
				<ModesProvider>
					<MemoryRouter>
						<Routes>
							<Route path="/" element={<Splash />} />
							<Route path="/overview" element={<Overview />} />
							<Route path="/cpu" element={<CPU />} />
							<Route path="/ram" element={<RAM />} />
							<Route path="/processes" element={<Processes />} />
							<Route path="/gpu" element={<GPU />} />
							<Route path="/priorities" element={<Priorities />} />
							<Route path="/modes" element={<Priorities />} />
							<Route path="/risk" element={<Risk />} />
							<Route path="/analytics" element={<Analytics />} />
							<Route path="/argus" element={<Argus />} />
							<Route path="/settings" element={<Settings />} />
							<Route path="/database" element={<Database />} />
						</Routes>
						<Tutorial />
					</MemoryRouter>
				</ModesProvider>
			</MonitoringProvider>
		</TelemetryProvider>
	);
}

export default App;
