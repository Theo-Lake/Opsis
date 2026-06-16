import { useEffect, useRef, useState } from "react";
import AppLayout from "../../../components/appLayout/AppLayout";
import StatCard from "../../../components/statCard/StatCard";
import VramCard from "../../../components/vramCard/VramCard";
import PerCoreChart, {
	type CoreSnapshot,
} from "../../../components/perCoreChart/PerCoreChart";
import { useTelemetry } from "../../../context/TelemetryContext";
import "./gpu.css";
import ProcessTable from "../../../components/processTable/ProcessTable";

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

export default function GPU() {
	const { telemetry } = useTelemetry();

	const historyRef = useRef<CoreSnapshot[]>([]);
	const [chartData, setChartData] = useState<CoreSnapshot[]>([]);
	const [stats, setStats] = useState<GpuStats | null>(null);

	useEffect(() => {
		const usage = telemetry?.gpu?.usage;
		if (usage == null) return;
		historyRef.current = [
			...historyRef.current.slice(-59),
			{ time: Date.now(), avg: usage },
		];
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

	return (
		<AppLayout title="GPU">
			<div className="gpu-page">
				<div className="gpu-top">
					<StatCard
						title="GPU USAGE"
						value={gpu ? `${usage.toFixed(0)}%` : undefined}
						subtitle={gpu ? gpuName : undefined}
						color={usageColor(usage)}
					/>
					<StatCard
						title="CORE TEMP"
						value={
							gpu && temp > 0 ? `${temp.toFixed(0)}°C` : undefined
						}
						subtitle={
							gpu && temp > 0 ? gpu.temperatureStatus : undefined
						}
						color={temp > 0 ? tempColor(temp) : undefined}
					/>
					<StatCard
						title="CORE CLOCK"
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
					/>
					<StatCard
						title="AVG (1HR)"
						value={
							avg1hr != null ? `${avg1hr.toFixed(0)}%` : undefined
						}
						subtitle={avg1hr != null ? "last hour" : undefined}
						color="#cbd5e1"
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
						title="GPU usage — last 60 minutes"
					/>
				</div>

				<div className="gpu-proccessChart">
					<ProcessTable />
				</div>

				{/* TODO: Per-process GPU table. Requires per-process D3D/NVML data
				    (ETW or NVML process API). Each row: process name, GPU %, VRAM, engine, status. */}
			</div>
		</AppLayout>
	);
}
