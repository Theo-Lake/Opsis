import { useEffect, useMemo, useRef, useState } from "react";
import AppLayout from "../../../components/layout/appLayout/AppLayout";
import StatCard from "../../../components/general/statCard/StatCard";
import VramCard from "../../../components/gpu/vramCard/VramCard";
import PerCoreChart, {
	type CoreSnapshot,
} from "../../../components/general/perCoreChart/PerCoreChart";
import { useTelemetry } from "../../../context/TelemetryContext";
import "./gpu.css";
import { useTranslation } from "react-i18next";
import ProcessTable, { type ProcessEntry, type Priority, type SortCol } from "../../../components/general/processTable/ProcessTable";

const PRIORITY_MAP: Record<string, Priority> = {
	"Idle":        "Idle",
	"BelowNormal": "Below Normal",
	"Normal":      "Normal",
	"AboveNormal": "Above Normal",
	"High":        "High",
	"RealTime":    "Real Time",
	"Unknown":     "Normal",
};

const PRIORITY_ORDER: Record<Priority, number> = {
	"Idle": 0, "Below Normal": 1, "Normal": 2, "Above Normal": 3, "High": 4, "Real Time": 5, "Protected": 6,
};

interface GpuStats {
	avg1hr: number | null;
	peakToday: number | null;
	peakTimestamp: string | null;
}

function tempColor(t: number) {
	return t >= 85 ? "#ef4444" : t >= 70 ? "#f59e0b" : "#22c55e";
}

function usageColor(v: number) {
	return v >= 70 ? "#ef4444" : v >= 40 ? "#f59e0b" : "#a855f7";
}

function formatRam(mb: number): string {
	return mb >= 1024 ? `${(mb / 1024).toFixed(1)} GB` : `${Math.round(mb)} MB`;
}

function riskLevel(score: number): "Low" | "Med" | "High" {
	if (score >= 70) return "High";
	if (score >= 30) return "Med";
	return "Low";
}

// Module-scoped so the buffer survives navigating away from and back to this page.
let gpuUsageHistory: CoreSnapshot[] = [];

export default function GPU() {
	const { t } = useTranslation();
	const { telemetry } = useTelemetry();

	const historyRef = useRef<CoreSnapshot[]>(gpuUsageHistory);
	const [chartData, setChartData] = useState<CoreSnapshot[]>(gpuUsageHistory);
	const [stats, setStats] = useState<GpuStats | null>(null);
	const [selected, setSelected] = useState<ProcessEntry | null>(null);
	const [sortBy, setSortBy] = useState<SortCol>("gpu");
	const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");

	const handleSort = (col: SortCol) => {
		if (col === sortBy) setSortDir(d => d === "asc" ? "desc" : "asc");
		else { setSortBy(col); setSortDir("desc"); }
	};

	useEffect(() => {
		const usage = telemetry?.gpu?.usage;
		if (usage == null) return;
		historyRef.current = [
			...historyRef.current.slice(-59),
			{ time: Date.now(), avg: usage },
		];
		gpuUsageHistory = historyRef.current;
		setChartData([...historyRef.current]);
	}, [telemetry]);

	useEffect(() => {
		const fetch_ = () =>
			fetch("http://localhost:5000/api/gpu/stats")
				.then((r) => r.json())
				.then(setStats)
				.catch(() => {});
		fetch_();
		const id = setInterval(fetch_, 10000);
		return () => clearInterval(id);
	}, []);

	const gpu = telemetry?.gpu;
	const usage: number = gpu?.usage ?? 0;
	const temp: number = gpu?.temperature ?? 0;
	const clock: number = gpu?.clockSpeed ?? 0;
	const power: number = gpu?.powerDraw ?? 0;
	const vramUsed: number | undefined = gpu?.vRamUsage;
	const vramTotal: number | undefined = gpu?.vRamTotal;
	const vramPct: number | undefined = gpu?.vRamUsagePercent;
	const pressure: boolean = gpu?.isVRamPressure ?? false;
	const gpuName: string | undefined = gpu?.gpuName;

	const avg1hr = stats?.avg1hr ?? null;

	const processes = useMemo((): ProcessEntry[] => {
		const raw: any[] = telemetry?.processes ?? [];

		const mapped = raw.map((p): ProcessEntry => ({
			pid:       p.pid,
			name:      p.name,
			cpu:       Math.round(p.cpuUsage * 10) / 10,
			ram:       formatRam(p.ramUsage),
			priority:  PRIORITY_MAP[p.priority] ?? "Normal",
			risk:      { level: riskLevel(p.riskScore), score: Math.round(p.riskScore) },
			gpuUsage:  p.gpuUsage ?? 0,
			appName:   p.appName,
			appRootPid: p.appRootPid,
		}));

		mapped.sort((a, b) => {
			let diff = 0;
			switch (sortBy) {
				case "pid":      diff = a.pid - b.pid; break;
				case "risk":     diff = a.risk.score - b.risk.score; break;
				case "priority": diff = PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority]; break;
				default:         diff = (a.gpuUsage ?? 0) - (b.gpuUsage ?? 0); break;
			}
			return sortDir === "asc" ? diff : -diff;
		});

		return mapped.slice(0, 10);
	}, [telemetry, sortBy, sortDir]);

	return (
		<AppLayout title="GPU">
			<div className="gpu-page">
				<div className="gpu-top">
					<StatCard
						title={t("monitor.gpu.usage")}
						value={gpu ? `${usage.toFixed(0)}%` : undefined}
						subtitle={gpu ? gpuName : undefined}
						color={usageColor(usage)}
						loading={!gpu}
					/>
					<StatCard
						title={t("monitor.gpu.temperature")}
						value={
							gpu && temp > 0 ? `${temp.toFixed(0)}°C` : undefined
						}
						subtitle={
							gpu && temp > 0 ? gpu.temperatureStatus : undefined
						}
						color={temp > 0 ? tempColor(temp) : undefined}
						loading={!gpu}
					/>
					<StatCard
						title={t("monitor.gpu.clock")}
						value={
							gpu && clock > 0
								? `${clock.toFixed(0)} MHz`
								: undefined
						}
						subtitle={
							gpu && power > 0
								? `${power.toFixed(0)}W draw`
								: undefined
						}
						color="#2dd4bf"
						loading={!gpu}
					/>
					<StatCard
						title={t("monitor.gpu.average")}
						value={
							avg1hr != null ? `${avg1hr.toFixed(0)}%` : undefined
						}
						subtitle={avg1hr != null ? "last hour" : undefined}
						color="#cbd5e1"
						loading={!stats}
					/>
					<div className="gpu-vram">
						<VramCard
							used={vramUsed}
							total={vramTotal}
							pct={vramPct}
							pressure={pressure}
						/>
					</div>
				</div>

				<div className="gpu-chart">
					<PerCoreChart
						data={chartData}
						title={t("monitor.gpu.chart")}
					/>
				</div>

				<div className="gpu-proccessChart">
					<ProcessTable
						mode="gpu"
						processes={processes}
						loading={!telemetry}
						selectedPid={selected?.pid}
						onSelect={setSelected}
						sortBy={sortBy}
						sortDir={sortDir}
						onSort={handleSort}
					/>
				</div>
			</div>
		</AppLayout>
	);
}
