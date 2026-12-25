import AppLayout from "../../../components/layout/appLayout/AppLayout";
import StatCard from "../../../components/general/statCard/StatCard";
import DataFreshness from "../../../components/general/dataFreshness/DataFreshness";
import "./database.css";
import TGraph from "../../../components/database/dTrendsGraph/Tgraph";
import DataShares from "../../../components/database/dataShares/DataShares";
import DbTable, { type DbColumn } from "../../../components/database/dbTable/dbTable";
import { useDatabaseMaintenance, useDbStats, useTableRows, useDbTrends } from "../../../hooks/useDatabase";
import { useArgusSettings } from "../../../hooks/useArgus";
import { useTelemetry } from "../../../context/TelemetryContext";
import ConfirmDialog from "../../../components/general/confirmDialog/ConfirmDialog";
import { Database as DatabaseIcon, Lock } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useMonitoring } from "../../../context/MonitoringContext";

// Presentation config per table (labels, formats, accent). The row DATA comes from the backend
// (/api/history/*), keyed by the camelCased entity fields - so column keys are camelCase too.
const TABLE_ORDER = ["CpuReadings", "RamReadings", "GpuReadings", "ProcessReadings"];

const TABLE_COLUMNS: Record<string, { accentColor: string; columns: DbColumn[] }> = {
	CpuReadings: {
		accentColor: "#3b82f6",
		columns: [
			{ key: "id", label: "#", format: "number" },
			{ key: "timestamp", label: "Timestamp", format: "text" },
			{ key: "usage", label: "Usage", format: "percent" },
			{ key: "status", label: "Status", format: "status" },
			{ key: "temperature", label: "Temp", format: "temp" },
			{ key: "averageClock", label: "Clock", format: "number" },
			{ key: "powerDraw", label: "Power", format: "number" },
			{ key: "isThrottling", label: "Throttling", format: "status" },
			{ key: "argusEnabled", label: "Argus", format: "argus" },
		],
	},
	RamReadings: {
		accentColor: "#2dd36f",
		columns: [
			{ key: "id", label: "#", format: "number" },
			{ key: "timestamp", label: "Timestamp", format: "text" },
			{ key: "usedGb", label: "Used GB", format: "number" },
			{ key: "totalGb", label: "Total GB", format: "number" },
			{ key: "availableGb", label: "Free GB", format: "number" },
			{ key: "usagePercentage", label: "Usage", format: "percent" },
			{ key: "pageFileUsedGb", label: "Pagefile GB", format: "number" },
			{ key: "argusEnabled", label: "Argus", format: "argus" },
		],
	},
	GpuReadings: {
		accentColor: "#a855f7",
		columns: [
			{ key: "id", label: "#", format: "number" },
			{ key: "timestamp", label: "Timestamp", format: "text" },
			{ key: "usage", label: "Usage", format: "percent" },
			{ key: "status", label: "Status", format: "status" },
			{ key: "temperature", label: "Temp", format: "temp" },
			{ key: "clockSpeed", label: "Clock", format: "number" },
			{ key: "powerDraw", label: "Power", format: "number" },
			{ key: "vRamUsagePercent", label: "VRAM", format: "percent" },
			{ key: "argusEnabled", label: "Argus", format: "argus" },
		],
	},
	ProcessReadings: {
		accentColor: "#2dd4bf",
		columns: [
			{ key: "id", label: "#", format: "number" },
			{ key: "timestamp", label: "Timestamp", format: "text" },
			{ key: "name", label: "Name", format: "text" },
			{ key: "pid", label: "PID", format: "number" },
			{ key: "cpuUsage", label: "CPU", format: "percent" },
			{ key: "ramUsage", label: "RAM (MB)", format: "number" },
			{ key: "priority", label: "Priority", format: "text" },
			{ key: "riskScore", label: "Risk", format: "number" },
			{ key: "isSuspicious", label: "Suspicious", format: "status" },
			{ key: "argusEnabled", label: "Argus", format: "argus" },
		],
	},
};

// Resource labels + colors for the DataShares cards.
const RESOURCE: Record<string, { label: string; color: string }> = {
	CpuReadings: { label: "CPU", color: "#3b82f6" },
	RamReadings: { label: "RAM", color: "#2dd36f" },
	GpuReadings: { label: "GPU", color: "#a855f7" },
	ProcessReadings: { label: "Process", color: "#2dd4bf" },
};

function formatCount(n: number): string {
	if (n >= 1_000_000) return (n / 1_000_000).toFixed(n >= 10_000_000 ? 0 : 1) + "M";
	if (n >= 1_000) return (n / 1_000).toFixed(n >= 10_000 ? 0 : 1) + "K";
	return String(n);
}

function formatBytes(b: number): string {
	if (b >= 1024 ** 3) return (b / 1024 ** 3).toFixed(2) + " GB";
	if (b >= 1024 ** 2) return (b / 1024 ** 2).toFixed(1) + " MB";
	if (b >= 1024) return (b / 1024).toFixed(0) + " KB";
	return b + " B";
}

export default function Database() {
	const { t } = useTranslation();
	const [activeTable, setActiveTable] = useState("CpuReadings");
	// Backend-owned: turning this off skips telemetry writes only. Collection, live telemetry,
	// Argus scoring, and process policy continue normally.
	const { paused, storageEnabled: storing, setStorageEnabled } = useMonitoring();
	const [showStorageOff, setShowStorageOff] = useState(false);
	const { argusEnabled } = useArgusSettings();
	const { status } = useTelemetry();
	// Blue while storing (Argus on or off); red only when the backend is unreachable; grey when off.
	const storageActive = storing && !paused;
	const argusActive = argusEnabled && !paused;
	const storageState = !storageActive
		? "off"
		: status !== "connected"
			? "no-signal"
			: "on";
	const { stats, refreshing: statsRefreshing, lastUpdated: statsLastUpdated, refetch: refetchStats } = useDbStats();
	const { optimization } = useDatabaseMaintenance();
	const refreshedCompletion = useRef<string | null>(null);
	const trends = useDbTrends(30);
	const rows = useTableRows(activeTable, 100);

	useEffect(() => {
		if (optimization?.status !== "completed") return;
		const completion = optimization.completedAt ?? "completed";
		if (refreshedCompletion.current === completion) return;
		refreshedCompletion.current = completion;
		refetchStats();
	}, [optimization?.status, optimization?.completedAt, refetchStats]);

	const statByName = new Map((stats?.tables ?? []).map((t) => [t.name, t]));

	// Always render all four tables (columns are static); row counts fill in when stats arrive.
	const tables = TABLE_ORDER.map((name) => ({
		name,
		rowCount: statByName.get(name)?.rowCount ?? 0,
		accentColor: TABLE_COLUMNS[name].accentColor,
		columns: TABLE_COLUMNS[name].columns.map((column) => ({
			...column,
			label: column.key === "id" ? column.label : t(`database.columns.${column.key}`, { defaultValue: column.label }),
		})),
	}));

	const shareData = TABLE_ORDER.map((name) => {
		const tableStat = statByName.get(name);
		return {
			resource: name === "ProcessReadings" ? t("database.process") : RESOURCE[name].label,
			color: RESOURCE[name].color,
			percentage: tableStat?.percentage, // undefined until loaded -> no-data ring
			rows: tableStat ? formatCount(tableStat.rowCount) : undefined,
			storage: tableStat ? formatBytes(tableStat.storageBytes) : undefined,
		};
	});

	return (
		<AppLayout title="Database">
			<div className="database-page">
				<div className="db-header">
					<div className="db-header-left">
						<span className="db-section-title">{t("common.overview")}</span>
						<DataFreshness refreshing={statsRefreshing} lastUpdated={statsLastUpdated} />
					</div>

					<div className={`db-storage ${storageState}`}>
						<div className="db-store-text">
							<span className="db-store-label">
								{t("database.storageLabel")}
							</span>
							<span className="db-store-status">
								{storageState === "off" ? (
									t("database.storageOff")
								) : storageState === "no-signal" ? (
									t("database.noSignal")
								) : (
									<>
										{t("database.storing")} ·{" "}
										<span
											className={
												argusEnabled ? "" : "db-argus-off"
											}
										>
											Argus {argusActive ? t("database.on") : t("database.off")}
										</span>
									</>
								)}
							</span>
						</div>
						<button
							data-tutorial="database-storage"
							className="db-store-btn"
								onClick={() => {
									if (storageActive) setShowStorageOff(true);
									else void setStorageEnabled(true).then(refetchStats).catch(() => {});
								}}
							disabled={paused || storageState === "no-signal"}
							title={
								paused
									? t("shell.pauseBanner")
									: storageActive
									? t("database.turnOffTitle")
									: t("database.turnOnTitle")
							}
						>
							{storageActive ? (
								<DatabaseIcon size={18} strokeWidth={2} />
							) : (
								<Lock size={17} strokeWidth={2.2} />
							)}
						</button>
					</div>
				</div>

				<div className="stat-row">
					<StatCard
						title={t("database.stats.total")}
						value={stats ? formatCount(stats.totalRecords) : undefined}
						color="#3b82f6"
						loading={statsRefreshing}
					/>
					<StatCard
						title={t("database.stats.lastHourRows")}
						value={stats ? formatCount(stats.rowsLastHour) : undefined}
						color="#2dd36f"
						loading={statsRefreshing}
					/>
					<StatCard
						title={t("database.stats.lastHourStorage")}
						value={stats ? formatBytes(stats.storageLastHourBytes) : undefined}
						color="#a855f7"
						loading={statsRefreshing}
					/>
					<StatCard
						title={t("database.stats.size")}
						value={stats ? formatBytes(stats.sizeBytes) : undefined}
						color="#2dd4bf"
						loading={statsRefreshing}
					/>
				</div>

				{/* Cumulative storage (estimated) over time, from row timestamps. */}
				<div className="chart-row">
					<TGraph
						storageTrend={{
							title: t("database.growth"),
							color: "#a855f7",
							glowColor: "rgba(168,85,247,0.2)",
							unit: "MB",
							data: trends?.storage ?? [],
						}}
					/>
				</div>

				<div className="shares-row">
					<DataShares shares={shareData} />
				</div>

				<div className="table-row">
					<DbTable
						tables={tables}
						activeTable={activeTable}
						onTableChange={setActiveTable}
						rows={rows}
						pageSize={50}
					/>
				</div>
			</div>

			{showStorageOff && (
				<ConfirmDialog
					tone="warning"
					title={t("database.dialog.title")}
					message={t("database.dialog.message")}
					confirmLabel={t("database.dialog.confirm")}
					onConfirm={() => {
						setShowStorageOff(false);
						void setStorageEnabled(false).then(refetchStats).catch(() => {});
					}}
					onCancel={() => setShowStorageOff(false)}
				/>
			)}
		</AppLayout>
	);
}
