import { useEffect, useRef, useState } from "react";
import AppLayout from "../../../components/layout/appLayout/AppLayout";
import StatCard from "../../../components/general/statCard/StatCard";
import MemoryRing from "../../../components/ram/memoryRing/MemoryRing";
import RamAreaChart, {
	type RamSnapshot,
} from "../../../components/ram/ramAreaChart/RamAreaChart";
import AllocationMap from "../../../components/general/allocationMap/AllocationMap";
import PageFileCard from "../../../components/ram/pageFileCard/PageFileCard";
import TopRamConsumers from "../../../components/ram/topRamConsumers/TopRamConsumers";
import { useTelemetry } from "../../../context/TelemetryContext";
import "./ram.css";
import { useTranslation } from "react-i18next";

interface RamStats {
	avg1hr: number | null;
	peakToday: number | null;
	peakTimestamp: string | null;
}

function pressureColor(p: string | undefined) {
	if (p === "Critical") return "#ef4444";
	if (p === "High") return "#f97316";
	if (p === "Medium") return "#f59e0b";
	return "#22c55e";
}

function formatPeakTime(iso: string | null | undefined) {
	if (!iso) return undefined;
	return `at ${new Date(iso).toTimeString().slice(0, 5)}`;
}

// Module-scoped so the buffer survives navigating away from and back to this page.
let ramUsageHistory: RamSnapshot[] = [];

export default function RAM() {
	const { t } = useTranslation();
	const { telemetry } = useTelemetry();

	const historyRef = useRef<RamSnapshot[]>(ramUsageHistory);
	const [chartData, setChartData] = useState<RamSnapshot[]>(ramUsageHistory);
	const [stats, setStats] = useState<RamStats | null>(null);

	useEffect(() => {
		const used = telemetry?.ram?.usedGb;
		if (used == null) return;
		historyRef.current = [
			...historyRef.current.slice(-59),
			{ time: Date.now(), used },
		];
		ramUsageHistory = historyRef.current;
		setChartData([...historyRef.current]);
	}, [telemetry]);

	useEffect(() => {
		const fetch_ = () =>
			fetch("http://localhost:5000/api/ram/stats")
				.then((r) => r.json())
				.then(setStats)
				.catch(() => {});
		fetch_();
		const id = setInterval(fetch_, 10000);
		return () => clearInterval(id);
	}, []);

	const ram = telemetry?.ram;
	const usedGb: number = ram?.usedGb ?? 0;
	const availableGb: number = ram?.availableGb ?? 0;
	const totalGb: number = ram?.totalGb ?? 0;
	const usagePct: number = ram?.usagePercentage ?? 0;
	const pressure: string = ram?.pressure ?? "Normal";
	const appsGb: number = ram?.appsGb ?? 0;
	const cacheGb: number = ram?.cacheGb ?? 0;
	const kernelGb: number = ram?.kernelGb ?? 0;

	const avg1hr = stats?.avg1hr ?? null;
	const peak = stats?.peakToday ?? null;

	const consumers = [...(telemetry?.processes ?? [])]
		.filter((p: any) => p.ramUsage > 0)
		.sort((a: any, b: any) => b.ramUsage - a.ramUsage)
		.slice(0, 8)
		.map((p: any) => ({
			name: p.name,
			ramGb: p.ramUsage / 1024,
			suspicious: p.isSuspicious,
		}));

	return (
		<AppLayout title="RAM">
			<div className="ram-page">
				{/* Top row — 4 stat cards horizontally */}
				<div className="ram-stat-row">
					<StatCard
						title={t("monitor.ram.available")}
						value={ram ? `${availableGb.toFixed(1)} GB` : undefined}
						subtitle={t("monitor.ram.free")}
						color={
							availableGb < 2
								? "#ef4444"
								: availableGb < 4
									? "#f59e0b"
									: "#22c55e"
						}
						loading={!ram}
					/>
					<StatCard
						title={t("monitor.ram.average")}
						value={
							avg1hr != null ? `${avg1hr.toFixed(0)}%` : undefined
						}
						subtitle={avg1hr != null ? "last hour" : undefined}
						color="#cbd5e1"
						loading={!stats}
					/>
					<StatCard
						title={t("monitor.ram.peak")}
						value={peak != null ? `${peak.toFixed(0)}%` : undefined}
						subtitle={formatPeakTime(stats?.peakTimestamp)}
						color="#f59e0b"
						loading={!stats}
					/>
					<PageFileCard
						usedGb={ram?.pageFileUsedGb}
						totalGb={ram?.pageFileTotalGb}
						pct={ram?.pageFileUsedPercentage}
						isActive={ram?.isPageFileActive}
					/>
				</div>

				{/* Main row — memory ring card + consumers */}
				<div className="ram-columns">
					<div className="ram-pressure-card chart-card">
						<div className="ram-pressure-top">
							<MemoryRing
								pct={usagePct}
								usedGb={usedGb}
								totalGb={totalGb}
							/>
							<div className="ram-pressure-info">
								<span className="ram-pressure-label">{t("monitor.ram.memoryUsage")}</span>
								<span className="ram-pressure-value">{usedGb.toFixed(1)} GB</span>
								<span className="ram-pressure-sub">used of {totalGb.toFixed(0)} GB total</span>
							</div>
						</div>
						{ram && (
							<span
								className="ram-pressure-badge"
								style={{
									color: pressureColor(pressure),
									borderColor: pressureColor(pressure),
								}}
							>
								Pressure: {pressure}
							</span>
						)}
					</div>

					<TopRamConsumers consumers={consumers} />
				</div>

				<RamAreaChart data={chartData} totalGb={totalGb || 32} />

				<AllocationMap
					segments={[
						{ label: t("monitor.ram.apps"), value: appsGb, color: "#22c55e" },
						{ label: t("monitor.ram.cache"), value: cacheGb, color: "#3b82f6" },
						{ label: t("monitor.ram.system"), value: kernelGb, color: "#a855f7" },
						{
							label: t("monitor.ram.freeSegment"),
							value: availableGb,
							color: "rgba(255,255,255,0.15)",
						},
					]}
					format={(v) => `${v.toFixed(1)} GB`}
				/>
			</div>
		</AppLayout>
	);
}

// TODO: Argus forecast on the RAM graph (projected usage trend line)
// TODO: "N min to pressure" metric — calculate from rolling rate of change
