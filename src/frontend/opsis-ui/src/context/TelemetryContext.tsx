import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { connection } from "../hooks/useTelemetry";

const TelemetryContext = createContext<{ telemetry: any; status: string; lastUpdated: Date | null }>({
    telemetry: null,
    status: "connecting",
    lastUpdated: null,
});

export function TelemetryProvider({ children }: { children: ReactNode }) {
    const [telemetry, setTelemetry]       = useState<any>(null);
    const [status, setStatus]             = useState("connecting");
    const [lastUpdated, setLastUpdated]   = useState<Date | null>(null);

    useEffect(() => {
        connection.on("ReceiveTelemetry", (payload) => {
            setTelemetry(payload);
            setStatus("connected");
            setLastUpdated(new Date());
        });

        connection.onreconnecting(() => { setStatus("connecting"); setTelemetry(null); setLastUpdated(null); });
        connection.onreconnected(() => setStatus("connected"));
        connection.onclose(() => { setStatus("disconnected"); setTelemetry(null); setLastUpdated(null); });

        return () => { connection.off("ReceiveTelemetry"); };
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
