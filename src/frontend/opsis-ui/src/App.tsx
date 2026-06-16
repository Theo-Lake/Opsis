import { useEffect } from "react";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import { invoke } from "@tauri-apps/api/core";
import Splash from "./pages/splash";
import Overview from "./pages/monitor/overview/overview";
import CPU from "./pages/monitor/cpu/cpu";
import RAM from "./pages/monitor/ram/ram";
import Processes from "./pages/monitor/processes/processes";
import GPU from "./pages/monitor/gpu/gpu";
import Priorities from "./pages/monitor/priorities/priorities";
import Modes from "./pages/monitor/modes/modes";
import Risk from "./pages/monitor/risk/risk";
import Analytics from "./pages/monitor/analytics/analytics";
import Argus from "./pages/monitor/argus/argus";
import Settings from "./pages/account/settings/settings";
import { TelemetryProvider } from "./context/TelemetryContext";
import { MonitoringProvider } from "./context/MonitoringContext";

function App() {
	// Sync persisted settings to the Tauri backend on startup, so behaviours like
	// minimise-to-tray work even if the user never opens the Settings page this session.
	useEffect(() => {
		try {
			const raw = localStorage.getItem("opsis-settings");
			if (!raw) return;
			const s = JSON.parse(raw);
			if (s.minimiseToTray !== undefined) {
				invoke("set_minimise_to_tray", { enabled: s.minimiseToTray }).catch(console.error);
			}
		} catch {}
	}, []);

	return (
		<TelemetryProvider>
			<MonitoringProvider>
				<MemoryRouter>
				<Routes>
					<Route path="/" element={<Splash />} />
					<Route path="/overview" element={<Overview />} />
					<Route path="/cpu" element={<CPU />} />
					<Route path="/ram" element={<RAM />} />
					<Route path="/processes" element={<Processes />} />
					<Route path="/gpu" element={<GPU />} />
					<Route path="/priorities" element={<Priorities />} />
					<Route path="/modes" element={<Modes />} />
					<Route path="/risk" element={<Risk />} />
					<Route path="/analytics" element={<Analytics />} />
					<Route path="/argus" element={<Argus />} />
					<Route path="/settings" element={<Settings />} />
				</Routes>
				</MemoryRouter>
			</MonitoringProvider>
		</TelemetryProvider>
	);
}

export default App;
