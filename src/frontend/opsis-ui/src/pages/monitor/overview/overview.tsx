import { useEffect, useRef, useState } from "react";
import AppLayout from "../../../components/layout/appLayout/AppLayout";
import StatCard from "../../../components/general/statCard/StatCard";
import PerCoreChart, {
	type CoreSnapshot,
} from "../../../components/general/perCoreChart/PerCoreChart";
import ActivityFeed from "../../../components/general/activityFeed/ActivityFeed";
import ProcessTable, {
	type ProcessEntry,
	type Priority,
	type RiskLevel,
} from "../../../components/general/processTable/ProcessTable";
import { useTelemetry } from "../../../context/TelemetryContext";
import "./overview.css";
import { useTranslation } from "react-i18next";

function formatRam(mb: number): string {
	return mb >= 1024 ? `${(mb / 1024).toFixed(1)} GB` : `${Math.round(mb)} MB`;
}

function mapPriority(p: string): Priority {
	switch (p) {
		case "Idle":
			return "Idle";
		case "BelowNormal":
			return "Below Normal";
		case "Normal":
			return "Normal";
		case "AboveNormal":
			return "Above Normal";
		case "High":
			return "High";
		case "RealTime":
			return "Real Time";
		default:
			return "Protected";
	}
}

function mapRisk(score: number): RiskLevel {
	if (score >= 70) return "High";
	if (score >= 30) return "Med";
	return "Low";
}

// Module-scoped so the buffer survives navigating away from and back to this page.
let overviewCpuHistory: CoreSnapshot[] = [];

export default function Overview() {
	const { t } = useTranslation();
	const { telemetry } = useTelemetry();

	const historyRef = useRef<CoreSnapshot[]>(overviewCpuHistory);
	const [chartData, setChartData] =
		useState<CoreSnapshot[]>(overviewCpuHistory);

	useEffect(() => {
		if (!telemetry?.cpu.perCoreUsage?.length) return;
		const cores: number[] = telemetry.cpu.perCoreUsage;
		const avg =
			cores.reduce((a: number, b: number) => a + b, 0) / cores.length;

		historyRef.current = [
			...historyRef.current.slice(-59),
			{ time: Date.now(), avg },
		];
		overviewCpuHistory = historyRef.current;
		setChartData([...historyRef.current]);
	}, [telemetry]);

	const cpuUsage = telemetry?.cpu.usage ?? 0;
	const cpuColor =
		cpuUsage >= 70 ? "#ef4444" : cpuUsage >= 40 ? "#fbbf24" : "#3b82f6";

	const processes: ProcessEntry[] = (telemetry?.processes ?? [])
		.map((p: any) => ({
			pid: p.pid,
			name: p.name,
			cpu: Math.round(p.cpuUsage),
			ram: formatRam(p.ramUsage),
			ramMb: p.ramUsage,
			priority: mapPriority(p.priority),
			risk: {
				level: mapRisk(p.riskScore),
				score: Math.round(p.riskScore),
			},
			nameColor: p.isSuspicious ? "#ef4444" : undefined,
			isSuspicious: p.isSuspicious,
			isSigned: p.isSigned,
			parentPid: p.parentPid,
			parentName: p.parentName,
			path: p.path,
			appName: p.appName,
			appRootPid: p.appRootPid,
		}));

	const processCount = telemetry?.processes?.length ?? 0;
	const highRiskCount = (telemetry?.processes ?? []).filter(
		(p: any) => p.riskScore >= 70,
	).length;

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
					loading={!telemetry}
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
					loading={!telemetry}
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
					loading={!telemetry}
				/>
				<StatCard
					title={t("common.processes")}
					value={telemetry ? `${processCount}` : undefined}
					subtitle={
						telemetry
							? highRiskCount > 0
								? `${highRiskCount} high-risk`
								: "all clear"
							: undefined
					}
					color={highRiskCount > 0 ? "#ef4444" : "#2dd4bf"}
					loading={!telemetry}
				/>
			</div>

			<div className="middle-row">
				<PerCoreChart data={chartData} />
				<ActivityFeed />
			</div>

			<ProcessTable
				processes={processes}
				loading={processes.length === 0}
				showFilters
				groupable
				limit={15}
				defaultSortBy="cpu"
			/>
		</AppLayout>
	);
}
