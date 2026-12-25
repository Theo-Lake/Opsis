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
    storageEnabled: boolean;
    setStorageEnabled: (enabled: boolean) => Promise<void>;
}>({
    paused: false,
    toggle: () => {},
    activity: "idle",
    storageEnabled: true,
    setStorageEnabled: async () => {},
});

export function MonitoringProvider({ children }: { children: ReactNode }) {
    const [paused, setPaused] = useState(false);
    // What the backend is busy with (DB delete/optimize, model retrain) - pauses the engine and
    // drives the TopBar pill. Pushed live over SignalR; recovered from the state endpoint on load.
    const [activity, setActivity] = useState<SystemActivity>("idle");
    const [storageEnabled, setStorageEnabledState] = useState(true);

    // Recover the real monitoring state from the backend on startup, so a full
    // reload doesn't show "running" when the engine is actually paused or busy.
    useEffect(() => {
        fetch("http://localhost:5000/api/monitoring/state")
            .then((r) => r.json())
            .then((s) => {
                setPaused(!s.isRunning);
                if (s.activity) setActivity(s.activity as SystemActivity);
                if (typeof s.storageEnabled === "boolean")
                    setStorageEnabledState(s.storageEnabled);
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

    useEffect(() => {
        const onStorageState = (payload: { enabled: boolean }) =>
            setStorageEnabledState(payload.enabled);
        connection.on("DatabaseStorageState", onStorageState);
        return () => connection.off("DatabaseStorageState", onStorageState);
    }, []);

    const toggle = () => {
        const next = !paused;
        setPaused(next);
        connection
            .invoke(next ? "StopMonitoring" : "StartMonitoring")
            .catch((err) => console.error("Monitoring toggle failed:", err));
    };

    const setStorageEnabled = async (enabled: boolean) => {
        const previous = storageEnabled;
        setStorageEnabledState(enabled);
        try {
            await connection.invoke("SetDbStorageEnabled", enabled);
        } catch (err) {
            setStorageEnabledState(previous);
            console.error("Database storage toggle failed:", err);
            throw err;
        }
    };

    return (
        <MonitoringContext.Provider value={{
            paused,
            toggle,
            activity,
            storageEnabled,
            setStorageEnabled,
        }}>
            {children}
        </MonitoringContext.Provider>
    );
}

export function useMonitoring() {
    return useContext(MonitoringContext);
}
