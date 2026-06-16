import {
    createContext,
    useContext,
    useState,
    useEffect,
    type ReactNode,
} from "react";
import { connection } from "../hooks/useTelemetry";

// Global pause state so the monitoring toggle persists across page navigation,
// instead of resetting every time a new AppLayout mounts.
const MonitoringContext = createContext<{ paused: boolean; toggle: () => void }>({
    paused: false,
    toggle: () => {},
});

export function MonitoringProvider({ children }: { children: ReactNode }) {
    const [paused, setPaused] = useState(false);

    // Recover the real monitoring state from the backend on startup, so a full
    // reload doesn't show "running" when the engine is actually paused.
    useEffect(() => {
        fetch("http://localhost:5000/api/monitoring/state")
            .then((r) => r.json())
            .then((s) => setPaused(!s.isRunning))
            .catch(() => {});
    }, []);

    const toggle = () => {
        const next = !paused;
        setPaused(next);
        connection
            .invoke(next ? "StopMonitoring" : "StartMonitoring")
            .catch((err) => console.error("Monitoring toggle failed:", err));
    };

    return (
        <MonitoringContext.Provider value={{ paused, toggle }}>
            {children}
        </MonitoringContext.Provider>
    );
}

export function useMonitoring() {
    return useContext(MonitoringContext);
}
