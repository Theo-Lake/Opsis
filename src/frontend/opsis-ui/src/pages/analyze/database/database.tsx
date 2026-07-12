import AppLayout from "../../../components/layout/appLayout/AppLayout";
import StatCard from "../../../components/general/statCard/StatCard";
import "./database.css";
import TGraph from "../../../components/database/dTrendsGraph/Tgraph";
import DataShares from "../../../components/database/dataShares/DataShares";
import DbTable, { type DbColumn } from "../../../components/database/dbTable/dbTable";
import { useDbStats, useTableRows, useDbTrends } from "../../../hooks/useDatabase";
import { useArgusSettings } from "../../../hooks/useArgus";
import { useTelemetry } from "../../../context/TelemetryContext";
import ConfirmDialog from "../../../components/general/confirmDialog/ConfirmDialog";
import { Database as DatabaseIcon, Lock } from "lucide-react";
import { useState } from "react";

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
	const [activeTable, setActiveTable] = useState("CpuReadings");
	// TODO(logic): gate StorageService writes on this (a hub method e.g. SetDbStorageEnabled) and,
	// when off, lock the Telemetry retention option in Settings (nothing is being stored). The
	// Argus On/Off label mirrors MonitoringState.ArgusEnabled - what new rows get stamped with.
	const [storing, setStoring] = useState(true);
	const [showStorageOff, setShowStorageOff] = useState(false);
	const { argusEnabled } = useArgusSettings();
	const { status } = useTelemetry();
	// Blue while storing (Argus on or off); red only when the backend is unreachable; grey when off.
	const storageState = !storing
		? "off"
		: status !== "connected"
			? "no-signal"
			: "on";
	const stats = useDbStats();
	const trends = useDbTrends(30);
	const rows = useTableRows(activeTable, 100);

	const statByName = new Map((stats?.tables ?? []).map((t) => [t.name, t]));

	// Always render all four tables (columns are static); row counts fill in when stats arrive.
	const tables = TABLE_ORDER.map((name) => ({
		name,
		rowCount: statByName.get(name)?.rowCount ?? 0,
		accentColor: TABLE_COLUMNS[name].accentColor,
		columns: TABLE_COLUMNS[name].columns,
	}));

	const shareData = TABLE_ORDER.map((name) => {
		const t = statByName.get(name);
		return {
			resource: RESOURCE[name].label,
			color: RESOURCE[name].color,
			percentage: t?.percentage, // undefined until loaded -> no-data ring
			rows: t ? formatCount(t.rowCount) : undefined,
			storage: t ? formatBytes(t.storageBytes) : undefined,
		};
	});

	return (
		<AppLayout title="Database">
			<div className="database-page">
				<div className="db-header">
					<span className="db-section-title">Database Overview</span>

					<div className={`db-storage ${storageState}`}>
						<div className="db-store-text">
							<span className="db-store-label">
								DATABASE STORAGE
							</span>
							<span className="db-store-status">
								{storageState === "off" ? (
									"Storage off"
								) : storageState === "no-signal" ? (
									"No signal"
								) : (
									<>
										Storing ·{" "}
										<span
											className={
												argusEnabled ? "" : "db-argus-off"
											}
										>
											Argus {argusEnabled ? "On" : "Off"}
										</span>
									</>
								)}
							</span>
						</div>
						<button
							className="db-store-btn"
							onClick={() =>
								storing ? setShowStorageOff(true) : setStoring(true)
							}
							disabled={storageState === "no-signal"}
							title={
								storing
									? "Turn database storage off"
									: "Turn database storage on"
							}
						>
							{storing ? (
								<DatabaseIcon size={18} strokeWidth={2} />
							) : (
								<Lock size={17} strokeWidth={2.2} />
							)}
						</button>
					</div>
				</div>

				<div className="stat-row">
					<StatCard
						title="Total Records Stored"
						value={stats ? formatCount(stats.totalRecords) : undefined}
						color="#3b82f6"
					/>
					<StatCard
						title="Rows Saved (Last Hour)"
						value={stats ? formatCount(stats.rowsLastHour) : undefined}
						color="#2dd36f"
					/>
					<StatCard
						title="Storage Last Hour"
						value={stats ? formatBytes(stats.storageLastHourBytes) : undefined}
						color="#a855f7"
					/>
					<StatCard
						title="Database Size"
						value={stats ? formatBytes(stats.sizeBytes) : undefined}
						color="#2dd4bf"
					/>
				</div>

				{/* Cumulative storage (estimated) over time, from row timestamps. */}
				<div className="chart-row">
					<TGraph
						storageTrend={{
							title: "Storage Growth Over Time",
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
					title="Turn off database storage?"
					message={
						<>
							Opsis will stop saving telemetry to disk. Live
							optimisation keeps running, but{" "}
							<strong>
								Argus can no longer retrain on fresh data
							</strong>{" "}
							— so its accuracy gradually drifts as your apps and
							usage change, and it stops improving. You'll also stop
							building{" "}
							<strong>
								Analytics history and the with/without comparison
								baseline
							</strong>
							. You can turn it back on anytime.
						</>
					}
					confirmLabel="Turn off storage"
					onConfirm={() => {
						setShowStorageOff(false);
						setStoring(false);
						// TODO(logic): connection.invoke("SetDbStorageEnabled", false)
					}}
					onCancel={() => setShowStorageOff(false)}
				/>
			)}
		</AppLayout>
	);
}
