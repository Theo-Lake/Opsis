import {
    createContext,
    useContext,
    useState,
    useEffect,
    type ReactNode,
} from "react";
import { connection } from "../hooks/useTelemetry";

// A heavy exclusive op the engine stands down for. Mirrors the backend SystemActivity token.
export type SystemActivity = "idle" | "deleting" | "optimizing" | "retraining";

// Global pause state so the monitoring toggle persists across page navigation,
// instead of resetting every time a new AppLayout mounts.
const MonitoringContext = createContext<{
    paused: boolean;
    toggle: () => void;
    activity: SystemActivity;
}>({
    paused: false,
    toggle: () => {},
    activity: "idle",
});

export function MonitoringProvider({ children }: { children: ReactNode }) {
    const [paused, setPaused] = useState(false);
    // What the backend is busy with (DB delete/optimize, model retrain) - pauses the engine and
    // drives the TopBar pill. Pushed live over SignalR; recovered from the state endpoint on load.
    const [activity, setActivity] = useState<SystemActivity>("idle");

    // Recover the real monitoring state from the backend on startup, so a full
    // reload doesn't show "running" when the engine is actually paused or busy.
    useEffect(() => {
        fetch("http://localhost:5000/api/monitoring/state")
            .then((r) => r.json())
            .then((s) => {
                setPaused(!s.isRunning);
                if (s.activity) setActivity(s.activity as SystemActivity);
            })
            .catch(() => {});
    }, []);

    // Live activity updates from the backend (Worker is paused during these, so no telemetry tick
    // carries them - this is a dedicated message).
    useEffect(() => {
        const onActivity = (payload: { activity: SystemActivity }) =>
            setActivity(payload.activity ?? "idle");
        connection.on("SystemActivity", onActivity);
        return () => connection.off("SystemActivity", onActivity);
    }, []);

    const toggle = () => {
        const next = !paused;
        setPaused(next);
        connection
            .invoke(next ? "StopMonitoring" : "StartMonitoring")
            .catch((err) => console.error("Monitoring toggle failed:", err));
    };

    return (
        <MonitoringContext.Provider value={{ paused, toggle, activity }}>
            {children}
        </MonitoringContext.Provider>
    );
}

export function useMonitoring() {
    return useContext(MonitoringContext);
}
