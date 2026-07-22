import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { connection, waitForTelemetryConnection } from "../hooks/useTelemetry";

const TelemetryContext = createContext<{ telemetry: any; status: string; lastUpdated: Date | null }>({
    telemetry: null,
    status: "connecting",
    lastUpdated: null,
});

export function TelemetryProvider({ children }: { children: ReactNode }) {
    const [telemetry, setTelemetry]       = useState<any>(null);
    const [status, setStatus]             = useState("connecting");
    const [lastUpdated, setLastUpdated]   = useState<Date | null>(null);
    const latestRef = useRef<{ payload: any; receivedAt: Date } | null>(null);
    const hiddenRef = useRef(document.hidden);

    useEffect(() => {
        let minimized = false;
        let unlistenResize: (() => void) | undefined;
        let disposed = false;
        let membershipRevision = 0;

        const syncTelemetryMembership = (watching: boolean) => {
            const revision = ++membershipRevision;
            if (!watching) {
                if (connection.state === "Connected")
                    void connection.invoke("LeaveTelemetry").catch(() => {});
                return;
            }

            void waitForTelemetryConnection().then(async () => {
                if (disposed || revision !== membershipRevision || hiddenRef.current) return;
                await connection.invoke("JoinTelemetry");
            }).catch(() => {});
        };

        const setHidden = (hidden: boolean) => {
            const changed = hiddenRef.current !== hidden;
            hiddenRef.current = hidden;
            document.documentElement.classList.toggle("app-hidden", hidden);
            document.documentElement.toggleAttribute("data-hidden", hidden);

            if (changed) syncTelemetryMembership(!hidden);

            if (!hidden && latestRef.current) {
                setTelemetry(latestRef.current.payload);
                setStatus("connected");
                setLastUpdated(latestRef.current.receivedAt);
            }
        };

        const refreshHidden = () => setHidden(document.hidden || minimized);
        const onVisibilityChange = refreshHidden;
        refreshHidden();
        syncTelemetryMembership(!hiddenRef.current);
        document.addEventListener("visibilitychange", onVisibilityChange);

        // WebView visibility covers ordinary hiding. Query Tauri on resize as well so a Windows
        // minimize is handled even on WebView2 versions that do not emit visibilitychange.
        const appWindow = getCurrentWindow();
        const refreshMinimized = async () => {
            try {
                minimized = await appWindow.isMinimized();
                if (!disposed) refreshHidden();
            } catch {
                // Browser/Vite preview has no native window; document visibility still applies.
            }
        };
        refreshMinimized();
        appWindow.onResized(refreshMinimized)
            .then((unlisten) => {
                if (disposed) unlisten();
                else unlistenResize = unlisten;
            })
            .catch(() => {});

        connection.on("ReceiveTelemetry", (payload) => {
            latestRef.current = { payload, receivedAt: new Date() };
            if (hiddenRef.current) return;
            setTelemetry(payload);
            setStatus("connected");
            setLastUpdated(latestRef.current.receivedAt);
        });

        connection.onreconnecting(() => { setStatus("connecting"); setTelemetry(null); setLastUpdated(null); });
        connection.onreconnected(() => {
            setStatus("connected");
            if (!hiddenRef.current) syncTelemetryMembership(true);
        });
        connection.onclose(() => { setStatus("disconnected"); setTelemetry(null); setLastUpdated(null); });

        return () => {
            disposed = true;
            ++membershipRevision;
            if (connection.state === "Connected")
                void connection.invoke("LeaveTelemetry").catch(() => {});
            unlistenResize?.();
            connection.off("ReceiveTelemetry");
            document.removeEventListener("visibilitychange", onVisibilityChange);
            document.documentElement.classList.remove("app-hidden");
            document.documentElement.removeAttribute("data-hidden");
        };
    }, []);

    return (
        <TelemetryContext.Provider value={{ telemetry, status, lastUpdated }}>
            {children}
        </TelemetryContext.Provider>
    );
}

export function useTelemetry() {
    return useContext(TelemetryContext);
}
