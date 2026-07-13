import React, { useState, useMemo } from "react";
import "./dbTable.css";
import { useTranslation } from "react-i18next";

// ─── Types ─────────────────────────────────────────────────────────

export interface DbColumn {
	key: string;
	label: string;
	format?: "number" | "percent" | "temp" | "bytes" | "status" | "text" | "argus";
	width?: string;
}

export interface DbTable {
	name: string;
	rowCount: number;
	columns: DbColumn[];
	accentColor: string;
}

export interface DbRow {
	[key: string]: string | number;
}

export interface DbTableViewerProps {
	tables: DbTable[];
	activeTable: string;
	onTableChange: (tableName: string) => void;
	rows: DbRow[];
	pageSize?: number;
}

// ─── Format Helpers ────────────────────────────────────────────────

function formatValue(value: string | number, format?: string): string {
	if (value === null || value === undefined) return "-";

	switch (format) {
		case "number":
			const num = typeof value === "string" ? parseFloat(value) : value;
			if (isNaN(num)) return String(value);
			if (num % 1 === 0) return num.toLocaleString();
			return num.toFixed(2);

		case "percent":
			const pct = typeof value === "string" ? parseFloat(value) : value;
			if (isNaN(pct)) return String(value);
			return pct.toFixed(1) + "%";

		case "temp":
			const temp = typeof value === "string" ? parseFloat(value) : value;
			if (isNaN(temp)) return String(value);
			return Math.round(temp) + "°C";

		case "bytes": {
			const bytes = typeof value === "string" ? parseFloat(value) : value;
			if (isNaN(bytes) || bytes === 0) return "-";
			if (bytes < 1024) return bytes.toFixed(0) + " B";
			if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + " KB";
			if (bytes < 1024 * 1024 * 1024)
				return (bytes / (1024 * 1024)).toFixed(2) + " MB";
			return (bytes / (1024 * 1024 * 1024)).toFixed(2) + " GB";
		}

		case "status":
			return String(value);

		case "argus": {
			// Stored as a bool/int; show the with/without-Argus label the analytics splits on.
			const on = value === 1 || value === "1" || value === "true";
			return on ? "Argus" : "NonArgus";
		}

		default:
			return String(value);
	}
}

function getStatusClass(value: string | number): string {
	const str = String(value).toLowerCase();
	if (str === "critical") return "dbv-status--critical";
	if (str === "high") return "dbv-status--high";
	if (str === "normal") return "dbv-status--normal";
	if (str === "idle") return "dbv-status--idle";
	if (str === "0" || str === "false") return "dbv-status--off";
	if (str === "1" || str === "true") return "dbv-status--on";
	return "";
}

// ─── Table Selector ──────────────────────────────────────────────

interface TableSelectorProps {
	tables: DbTable[];
	activeTable: string;
	onChange: (name: string) => void;
}

const TableSelector: React.FC<TableSelectorProps> = ({
	tables,
	activeTable,
	onChange,
}) => {
	const { t } = useTranslation();
	const totalRows = tables.reduce((sum, t) => sum + t.rowCount, 0);

	return (
		<div className="dbv-selector">
			<div className="dbv-selector__header">
				<div className="dbv-selector__title">
					<span className="dbv-selector__icon">🗃️</span>
					<span>opsis.db</span>
				</div>
				<div className="dbv-selector__stats">
					<div className="dbv-stat">
						<span className="dbv-stat__label">{t("database.tables")}</span>
						<span className="dbv-stat__value">{tables.length}</span>
					</div>
					<div className="dbv-stat">
						<span className="dbv-stat__label">{t("database.rows")}</span>
						<span className="dbv-stat__value">
							{totalRows.toLocaleString()}
						</span>
					</div>
				</div>
			</div>
			<div className="dbv-selector__list">
				{tables.map((table) => (
					<button
						key={table.name}
						className={`dbv-table-btn ${table.name === activeTable ? "dbv-table-btn--active" : ""}`}
						onClick={() => onChange(table.name)}
						style={
							table.name === activeTable
								? ({
										"--table-accent": table.accentColor,
									} as React.CSSProperties)
								: undefined
						}
					>
						<span className="dbv-table-btn__icon">⊞</span>
						<span className="dbv-table-btn__name">
							{table.name}
						</span>
						<span className="dbv-table-btn__count">
							{t("database.rowCount", { count: table.rowCount.toLocaleString() })}
						</span>
					</button>
				))}
			</div>
		</div>
	);
};

// ─── Data Table ──────────────────────────────────────────────────

interface DataTableProps {
	table: DbTable;
	rows: DbRow[];
	pageSize: number;
}

const DataTable: React.FC<DataTableProps> = ({ table, rows, pageSize }) => {
	const { t } = useTranslation();
	const [page, setPage] = useState(1);
	const [sortKey, setSortKey] = useState<string | null>(null);
	const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");

	const sortedRows = useMemo(() => {
		if (!sortKey) return rows;
		return [...rows].sort((a, b) => {
			const aVal = a[sortKey];
			const bVal = b[sortKey];
			const aNum = typeof aVal === "string" ? parseFloat(aVal) : aVal;
			const bNum = typeof bVal === "string" ? parseFloat(bVal) : bVal;
			if (!isNaN(aNum) && !isNaN(bNum)) {
				return sortDir === "asc" ? aNum - bNum : bNum - aNum;
			}
			return sortDir === "asc"
				? String(aVal).localeCompare(String(bVal))
				: String(bVal).localeCompare(String(aVal));
		});
	}, [rows, sortKey, sortDir]);

	const totalPages = Math.max(1, Math.ceil(rows.length / pageSize));
	const startIdx = (page - 1) * pageSize;
	const endIdx = Math.min(page * pageSize, rows.length);
	const pageRows = sortedRows.slice(startIdx, endIdx);

	const handleSort = (key: string) => {
		if (sortKey === key) {
			setSortDir((d) => (d === "asc" ? "desc" : "asc"));
		} else {
			setSortKey(key);
			setSortDir("desc");
		}
	};

	return (
		<div
			className="dbv-table-wrap"
			style={
				{ "--table-accent": table.accentColor } as React.CSSProperties
			}
		>
			<div className="dbv-table-header">
				<div className="dbv-table-header__left">
					<span className="dbv-table-header__icon">⊞</span>
					<span className="dbv-table-header__name">{table.name}</span>
					<span className="dbv-table-header__count">
						{t("database.rowCount", { count: table.rowCount.toLocaleString() })}
					</span>
				</div>
				<button className="dbv-table-header__export">📥 {t("database.export")}</button>
			</div>

			<div className="dbv-table-scroll">
				<table className="dbv-table">
					<thead>
						<tr>
							<th className="dbv-th dbv-th--id">#</th>
							{table.columns.map((col) => (
								<th
									key={col.key}
									className="dbv-th"
									style={
										col.width
											? { width: col.width }
											: undefined
									}
									onClick={() => handleSort(col.key)}
								>
									{col.label}
									{sortKey === col.key && (
										<span className="dbv-sort-indicator">
											{sortDir === "asc" ? "▲" : "▼"}
										</span>
									)}
								</th>
							))}
						</tr>
					</thead>
					<tbody>
						{pageRows.length === 0 && (
							<tr>
								<td
									className="dbv-empty"
									colSpan={table.columns.length + 1}
								>
									{t("database.noData")}
								</td>
							</tr>
						)}
						{pageRows.map((row, idx) => (
							<tr key={idx} className="dbv-tr">
								<td className="dbv-td dbv-td--id">
									{(
										(page - 1) * pageSize +
										idx +
										1
									).toLocaleString()}
								</td>
								{table.columns.map((col) => {
									const val = row[col.key];
									const formatted = formatValue(
										val,
										col.format,
									);
									const statusClass =
										col.format === "status"
											? getStatusClass(val)
											: "";
									return (
										<td
											key={col.key}
											className={`dbv-td ${statusClass}`}
										>
											{col.format === "status" ? (
												<span className="dbv-status-pill">
													{formatted}
												</span>
											) : (
												formatted
											)}
										</td>
									);
								})}
							</tr>
						))}
					</tbody>
				</table>
			</div>

			<div className="dbv-table-footer">
				<span className="dbv-table-footer__info">
					{rows.length === 0 ? (
						t("database.noRows")
					) : (
						<>
							{t("database.showing", {
								start: startIdx + 1,
								end: endIdx,
								total: table.rowCount.toLocaleString(),
							})}
						</>
					)}
				</span>
				<div className="dbv-table-footer__pages">
					<button
						className="dbv-page-btn"
						onClick={() => setPage((p) => Math.max(1, p - 1))}
						disabled={page === 1}
					>
						←
					</button>
					{Array.from({ length: Math.min(5, totalPages) }, (_, i) => {
						const p = i + 1;
						return (
							<button
								key={p}
								className={`dbv-page-btn ${page === p ? "dbv-page-btn--active" : ""}`}
								onClick={() => setPage(p)}
							>
								{p}
							</button>
						);
					})}
					{totalPages > 5 && (
						<span className="dbv-page-ellipsis">...</span>
					)}
					{totalPages > 5 && (
						<button
							className={`dbv-page-btn ${page === totalPages ? "dbv-page-btn--active" : ""}`}
							onClick={() => setPage(totalPages)}
						>
							{totalPages.toLocaleString()}
						</button>
					)}
					<button
						className="dbv-page-btn"
						onClick={() =>
							setPage((p) => Math.min(totalPages, p + 1))
						}
						disabled={page === totalPages}
					>
						→
					</button>
				</div>
			</div>
		</div>
	);
};

// ─── Main Export ─────────────────────────────────────────────────

const DbTable: React.FC<DbTableViewerProps> = ({
	tables,
	activeTable,
	onTableChange,
	rows,
	pageSize = 50,
}) => {
	const currentTable =
		tables.find((t) => t.name === activeTable) || tables[0];

	return (
		<div className="dbv-layout">
			<TableSelector
				tables={tables}
				activeTable={activeTable}
				onChange={onTableChange}
			/>
			<DataTable table={currentTable} rows={rows} pageSize={pageSize} />
		</div>
	);
};

export default DbTable;
