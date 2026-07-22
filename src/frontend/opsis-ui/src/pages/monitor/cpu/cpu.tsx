import { useEffect, useRef, useState } from "react";
import AppLayout from "../../../components/layout/appLayout/AppLayout";
import StatCard from "../../../components/general/statCard/StatCard";
import PerCoreChart, {
	type CoreSnapshot,
} from "../../../components/general/perCoreChart/PerCoreChart";
import PerCoreLoad from "../../../components/cpu/perCoreLoad/PerCoreLoad";
import { useTelemetry } from "../../../context/TelemetryContext";
import "./cpu.css";
import { useTranslation } from "react-i18next";

interface CpuStats {
	avg1hr: number | null;
	peakToday: number | null;
	peakTimestamp: string | null;
}

function loadColor(v: number) {
	return v >= 70 ? "#ef4444" : v >= 40 ? "#fbbf24" : "#3b82f6";
}

function formatPeakTime(iso: string | null | undefined) {
	if (!iso) return undefined;
	return `at ${new Date(iso).toTimeString().slice(0, 5)}`;
}

// Module-scoped so the buffer survives navigating away from and back to this page.
let cpuUsageHistory: CoreSnapshot[] = [];

export default function CPU() {
	const { t } = useTranslation();
	const { telemetry } = useTelemetry();

	const historyRef = useRef<CoreSnapshot[]>(cpuUsageHistory);
	const [chartData, setChartData] = useState<CoreSnapshot[]>(cpuUsageHistory);
	const [stats, setStats] = useState<CpuStats | null>(null);

	// Build the rolling 60-point average history from live per-core telemetry.
	useEffect(() => {
		const cores: number[] = telemetry?.cpu?.perCoreUsage ?? [];
		if (!cores.length) return;
		const avg = cores.reduce((a, b) => a + b, 0) / cores.length;
		historyRef.current = [
			...historyRef.current.slice(-59),
			{ time: Date.now(), avg },
		];
		cpuUsageHistory = historyRef.current;
		setChartData([...historyRef.current]);
	}, [telemetry]);

	// Pull avg/peak from stored history (SQL-aggregated), refreshed every 10s.
	useEffect(() => {
		const fetchStats = () => {
			fetch("http://localhost:5000/api/cpu/stats")
				.then((r) => r.json())
				.then(setStats)
				.catch(() => {});
		};
		fetchStats();
		const id = setInterval(fetchStats, 10000);
		return () => clearInterval(id);
	}, []);

	const usage = telemetry?.cpu?.usage ?? 0;
	const cores: number[] = telemetry?.cpu?.perCoreUsage ?? [];
	const processorName = telemetry?.cpu?.processorName as string | undefined;
	const pCoreCount = telemetry?.cpu?.pCoreCount ?? -1;

	const avg1hr = stats?.avg1hr ?? null;
	const peak = stats?.peakToday ?? null;

	return (
		<AppLayout title="CPU">
			<div className="cpu-page">
				<div className="stat-row">
					<StatCard
						title={t("monitor.cpu.current")}
						value={telemetry ? `${usage.toFixed(0)}%` : undefined}
						subtitle={
							telemetry ? `${processorName ?? "CPU"}` : undefined
						}
						color={loadColor(usage)}
						loading={!telemetry}
					/>
					<StatCard
						title={t("monitor.cpu.average")}
						value={
							avg1hr != null ? `${avg1hr.toFixed(0)}%` : undefined
						}
						subtitle={avg1hr != null ? "last hour" : undefined}
						color="#cbd5e1"
						loading={!stats}
					/>
					<StatCard
						title={t("monitor.cpu.peak")}
						value={peak != null ? `${peak.toFixed(0)}%` : undefined}
						subtitle={formatPeakTime(stats?.peakTimestamp)}
						color="#fbbf24"
						loading={!stats}
					/>
					<StatCard
						title={t("monitor.cpu.threads")}
						value={
							telemetry && cores.length
								? `${cores.length}`
								: undefined
						}
						subtitle={
							telemetry
								? pCoreCount > 0
									? `${pCoreCount} P-cores`
									: "logical processors"
								: undefined
						}
						color="#2dd4bf"
						loading={!telemetry}
					/>
				</div>

				<div className="middle-row">
					<PerCoreChart data={chartData} />
				</div>

				<div className="bottom-row">
					<PerCoreLoad cores={cores} />
				</div>
			</div>
		</AppLayout>
	);
}

// TODO THREADS stat card currently shows logical processor count (fixed hardware value).
// Replace with real OS thread count from a System\Threads perf counter on the backend,
// add it to CpuReading, and wire telemetry.cpu.threadCount here.

//TODO use another graph instead PerCoreChart, since its already in overview.
