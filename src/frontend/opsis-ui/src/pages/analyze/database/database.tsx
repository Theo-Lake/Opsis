import AppLayout from "../../../components/layout/appLayout/AppLayout";
import StatCard from "../../../components/general/statCard/StatCard";
import "./database.css";
import TGraph from "../../../components/database/dTrendsGraph/Tgraph";
import DataShares from "../../../components/database/dataShares/DataShares";
import DbTable from "../../../components/database/dbTable/dbTable";
import { useState } from "react";

// FRONTEND ONLY - no-data scaffold. Every component below renders its empty state until wired.

// Table schema for the viewer (structure, not data). TODO(logic): pull the real tables + columns
// (CpuReadings, RamReadings, GpuReadings, ProcessReadings) and their row counts from the backend.
const tables = [
	{
		name: "CpuReadings",
		rowCount: 0,
		accentColor: "#3b82f6",
		columns: [
			{ key: "Id", label: "#", format: "number" as const },
			{ key: "Timestamp", label: "Timestamp", format: "text" as const },
			{ key: "Usage", label: "Usage", format: "percent" as const },
			{ key: "Status", label: "Status", format: "status" as const },
			{
				key: "Temperature",
				label: "Temperature",
				format: "temp" as const,
			},
			{
				key: "TempStatus",
				label: "TempStatus",
				format: "status" as const,
			},
			{
				key: "AverageClock",
				label: "AvgClock",
				format: "number" as const,
			},
			{ key: "Voltage", label: "Voltage", format: "number" as const },
			{ key: "PowerDraw", label: "PowerDraw", format: "number" as const },
			{
				key: "IsThrottling",
				label: "IsThrottling",
				format: "status" as const,
			},
		],
	},
];

// Fixed resource categories; the values come later. Processes are saved one row PER PROCESS per
// tick (CPU/RAM/GPU are one row per tick each), so ProcessReadings will dominate the real shares.
// TODO(logic): fill percentage / rows / storage per resource from the storage service.
const shareData = [
	{ resource: "CPU", color: "#3b82f6" },
	{ resource: "RAM", color: "#2dd36f" },
	{ resource: "GPU", color: "#a855f7" },
	{ resource: "Process", color: "#2dd4bf" },
];

export default function Database() {
	// TODO(logic): drive the selected table from real table metadata; for now it just switches
	// which mock column set the viewer shows.
	const [activeTable, setActiveTable] = useState("CpuReadings");

	return (
		<AppLayout title="Database">
			<div className="database-page">
				<span className="db-section-title">Database Overview</span>

				{/* TODO(logic): live totals from the storage service. */}
				<div className="stat-row">
					<StatCard title="Total Records Stored" />
					<StatCard title="Rows Saved (Last Hour)" />
					<StatCard title="Storage Last Hour" />
					<StatCard title="Database Size" />
				</div>

				{/* TODO(logic): real records/storage trend series (per-day points). */}
				<div className="chart-row">
					<TGraph
						recordsTrend={{
							title: "Records Collected Over Time",
							color: "#3b82f6",
							glowColor: "rgba(59,130,246,0.2)",
							unit: "records",
							data: [],
						}}
						storageTrend={{
							title: "Storage Growth Over Time",
							color: "#a855f7",
							glowColor: "rgba(168,85,247,0.2)",
							unit: "MB",
							data: [],
						}}
					/>
				</div>

				{/* TODO(logic): per-resource share of the DB. */}
				<div className="shares-row">
					<DataShares shares={shareData} />
				</div>

				{/* TODO(logic): stream real rows from the selected table (paged from the backend). */}
				<div className="table-row">
					<DbTable
						tables={tables}
						activeTable={activeTable}
						onTableChange={setActiveTable}
						rows={[]}
						pageSize={50}
					/>
				</div>
			</div>
		</AppLayout>
	);
}
