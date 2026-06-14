import { useEffect, useRef, useState } from "react";
import AppLayout from "../../../components/appLayout/AppLayout";
import StatCard from "../../../components/statCard/StatCard";
import PerCoreChart, {
	type CoreSnapshot,
} from "../../../components/perCoreChart/PerCoreChart";
import ActivityFeed from "../../../components/activityFeed/ActivityFeed";
import ProcessTable, { type ProcessEntry, type Priority, type RiskLevel } from "../../../components/processTable/ProcessTable";
import { useTelemetry } from "../../../context/TelemetryContext";
import "./overview.css";

function formatRam(mb: number): string {
	return mb >= 1024 ? `${(mb / 1024).toFixed(1)} GB` : `${Math.round(mb)} MB`;
}

function mapPriority(p: string): Priority {
	if (p === "AboveNormal" || p === "High" || p === "RealTime") return "Boosted";
	if (p === "BelowNormal" || p === "Idle") return "Throttled";
	return "Normal";
}

function mapRisk(score: number): RiskLevel {
	if (score >= 70) return "High";
	if (score >= 30) return "Med";
	return "Low";
}

export default function Overview() {
	const { telemetry } = useTelemetry();

	const historyRef = useRef<CoreSnapshot[]>([]);
	const [chartData, setChartData] = useState<CoreSnapshot[]>([]);

	useEffect(() => {
		if (!telemetry?.cpu.perCoreUsage?.length) return;
		const cores: number[] = telemetry.cpu.perCoreUsage;
		const avg = cores.reduce((a: number, b: number) => a + b, 0) / cores.length;

		historyRef.current = [...historyRef.current.slice(-59), { time: Date.now(), avg }];
		setChartData([...historyRef.current]);
	}, [telemetry]);

	const cpuUsage = telemetry?.cpu.usage ?? 0;
	const cpuColor =
		cpuUsage >= 70 ? "#ef4444" : cpuUsage >= 40 ? "#fbbf24" : "#3b82f6";

	const processes: ProcessEntry[] = (telemetry?.processes ?? [])
		.slice()
		.sort((a: any, b: any) => b.cpuUsage - a.cpuUsage)
		.slice(0, 15)
		.map((p: any) => ({
			pid:      p.pid,
			name:     p.name,
			cpu:      Math.round(p.cpuUsage),
			ram:      formatRam(p.ramUsage),
			priority: mapPriority(p.priority),
			risk:     { level: mapRisk(p.riskScore), score: Math.round(p.riskScore) },
			nameColor: p.isSuspicious ? "#ef4444" : undefined,
		}));

	return (
		<AppLayout title="Overview">
			<div className="stat-row">
				<StatCard
					title="CPU"
					value={
						telemetry
							? `${telemetry.cpu.usage.toFixed(0)}%`
							: undefined
					}
					subtitle={
						telemetry ? telemetry.cpu.processorName : undefined
					}
					color={cpuColor}
				/>
				<StatCard
					title="RAM"
					value={
						telemetry
							? `${telemetry.ram.usedGb.toFixed(1)} GB`
							: undefined
					}
					subtitle={
						telemetry
							? `of ${telemetry.ram.totalGb.toFixed(0)} GB used`
							: undefined
					}
					color="#22c55e"
				/>
				<StatCard
					title="GPU"
					value={
						telemetry
							? `${telemetry.gpu.usage.toFixed(0)}%`
							: undefined
					}
					subtitle={telemetry ? telemetry.gpu.gpuName : undefined}
					color={
						telemetry && telemetry.gpu.usage >= 70
							? "#ef4444"
							: telemetry && telemetry.gpu.usage >= 40
								? "#fbbf24"
								: "#a855f7"
					}
				/>
				<StatCard
					title="CPU TEMP"
					value={
						telemetry
							? `${telemetry.cpu.temperature.toFixed(0)}°C`
							: undefined
					}
					subtitle={
						telemetry ? telemetry.cpu.temperatureStatus : undefined
					}
					color={
						telemetry && telemetry.cpu.temperature >= 80
							? "#ef4444"
							: "#fbbf24"
					}
				/>
			</div>

			<div className="middle-row">
				<PerCoreChart data={chartData} />
				<ActivityFeed />
			</div>

			<ProcessTable processes={processes} />
		</AppLayout>
	);
}
