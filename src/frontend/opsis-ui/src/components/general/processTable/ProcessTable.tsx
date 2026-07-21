import { useState } from "react";
import { ChevronUp, ChevronDown, ChevronsUpDown } from "lucide-react";
import "./ProcessTable.css";
import i18n from "../../../i18n";

export type SortCol = "pid" | "cpu" | "ram" | "priority" | "risk" | "gpu";

export type Priority = "Idle" | "Below Normal" | "Normal" | "Above Normal" | "High" | "Real Time" | "Protected";
export type RiskLevel = "Low" | "Med" | "High";

export interface ProcessEntry {
	pid:           number;
	name:          string;
	cpu:           number;
	ram:           string;
	priority:      Priority;
	risk:          { level: RiskLevel; score: number };
	nameColor?:    string;
	pinned?:       boolean;
	depth?:        number;
	path?:         string;
	isSuspicious?: boolean;
	isSigned?:     boolean;
	isSuspended?:  boolean;
	parentName?:   string;
	parentPid?:    number;
	appName?:      string;
	appRootPid?:   number;
	entryKind?:    "app" | "process";
	gpuUsage?:     number;
}

interface ProcessTableProps {
	processes?:   ProcessEntry[];
	loading?:     boolean;
	selectedPid?: number;
	onSelect?:    (p: ProcessEntry) => void;
	sortBy?:      SortCol;
	sortDir?:     "asc" | "desc";
	onSort?:      (col: SortCol) => void;
	grouped?:     boolean;
	mode?:        "cpu" | "gpu";
}

const PRIORITY_COLOR: Record<Priority, string> = {
	"Idle":         "#4ade80",
	"Below Normal": "#94a3b8",
	"Normal":       "rgba(255,255,255,0.4)",
	"Above Normal": "#fbbf24",
	"High":         "#f97316",
	"Real Time":    "#ef4444",
	"Protected":    "rgba(255,255,255,0.2)",
};

const PRIORITY_BG: Record<Priority, string> = {
	"Idle":         "rgba(74,222,128,0.08)",
	"Below Normal": "rgba(148,163,184,0.10)",
	"Normal":       "rgba(255,255,255,0.05)",
	"Above Normal": "rgba(251,191,36,0.12)",
	"High":         "rgba(249,115,22,0.12)",
	"Real Time":    "rgba(239,68,68,0.15)",
	"Protected":    "rgba(255,255,255,0.04)",
};

const RISK_COLOR: Record<RiskLevel, string> = {
	Low:  "rgba(34,197,94,0.15)",
	Med:  "rgba(245,158,11,0.15)",
	High: "rgba(239,68,68,0.15)",
};

const RISK_TEXT: Record<RiskLevel, string> = {
	Low:  "#22c55e",
	Med:  "#f59e0b",
	High: "#ef4444",
};

export default function ProcessTable({ processes, loading, selectedPid, onSelect, sortBy, sortDir, onSort, grouped, mode = "cpu" }: ProcessTableProps) {
	const hasData = processes && processes.length > 0;

	const [collapsedGroups, setCollapsedGroups] = useState<Set<number>>(new Set());

	function toggleGroup(pid: number) {
		setCollapsedGroups(prev => {
			const next = new Set(prev);
			next.has(pid) ? next.delete(pid) : next.add(pid);
			return next;
		});
	}

	function SortIcon({ col }: { col: SortCol }) {
		if (sortBy !== col) return <ChevronsUpDown size={11} className="sort-icon sort-icon-idle" />;
		return sortDir === "asc"
			? <ChevronUp   size={11} className="sort-icon sort-icon-active" />
			: <ChevronDown size={11} className="sort-icon sort-icon-active" />;
	}

	function SortHeader({ col, label }: { col: SortCol; label: string }) {
		return (
			<button className={`process-sort-header${sortBy === col ? " active" : ""}`} onClick={() => onSort?.(col)}>
				{label}<SortIcon col={col} />
			</button>
		);
	}

	function ProcessRow({ p, isRoot = false, hasChildren = false, collapsed = false, onToggleCollapse }: {
		p: ProcessEntry;
		isRoot?: boolean;
		hasChildren?: boolean;
		collapsed?: boolean;
		onToggleCollapse?: () => void;
	}) {
		return (
			<div
				className={`process-row${p.pid === selectedPid ? " selected" : ""}${isRoot ? " process-row-root" : ""}`}
				onClick={() => onSelect?.(p)}
			>
				<span className="process-name" style={{ color: p.nameColor }}>
					{(p.depth ?? 0) > 0 && (
						<span className="process-tree-indent" style={{ paddingLeft: (p.depth ?? 0) * 16 }}>
							<span className="process-tree-line" />
						</span>
					)}
					{hasChildren && (
						<button
							className="process-group-toggle"
							onClick={(e) => { e.stopPropagation(); onToggleCollapse?.(); }}
						>
							<ChevronDown size={12} className={`process-group-toggle-icon${collapsed ? " collapsed" : ""}`} />
						</button>
					)}
					{p.pinned && <span className="process-pin">✦</span>}
					<span className="process-name-text" title={p.name}>{p.name}</span>
					<span className={`process-kind-chip ${p.entryKind === "app" ? "app" : "process"}`}>
						{p.entryKind === "app" ? "App" : "Process"}
					</span>
				</span>

				<span className="process-pid">{p.pid}</span>

				{mode === "gpu" ? (
					<>
						<span className="process-gpu">
							<span className="gpu-bar-track">
								<span className="gpu-bar-fill" style={{ width: `${Math.min(p.gpuUsage ?? 0, 100)}%` }} />
							</span>
							<span className="gpu-pct">{(p.gpuUsage ?? 0).toFixed(1)}%</span>
						</span>

						<span className="process-priority" style={{ color: PRIORITY_COLOR[p.priority], background: PRIORITY_BG[p.priority] }}>
							{p.priority}
						</span>
					</>
				) : (
					<>
						<span className="process-cpu">
							<span className="cpu-bar-track">
								<span className="cpu-bar-fill" style={{ width: `${Math.min(p.cpu, 100)}%` }} />
							</span>
							<span className="cpu-pct">{p.cpu}%</span>
						</span>

						<span className="process-ram">{p.ram}</span>

						<span className="process-priority" style={{ color: PRIORITY_COLOR[p.priority], background: PRIORITY_BG[p.priority] }}>
							{p.priority}
						</span>
					</>
				)}

				<span className="process-risk" style={{ background: RISK_COLOR[p.risk.level], color: RISK_TEXT[p.risk.level] }}>
					{p.risk.level} · {p.risk.score}
				</span>
			</div>
		);
	}

	// Split flat list into groups at every depth=0 boundary
	function toGroups(flat: ProcessEntry[]): ProcessEntry[][] {
		const groups: ProcessEntry[][] = [];
		let current: ProcessEntry[] = [];
		for (const p of flat) {
			if ((p.depth ?? 0) === 0 && current.length > 0) {
				groups.push(current);
				current = [];
			}
			current.push(p);
		}
		if (current.length > 0) groups.push(current);
		return groups;
	}

	const header = (
		<div className="process-table-header">
			<span>{i18n.t("common.process")}</span>
			<SortHeader col="pid"      label="PID"      />
			{mode === "gpu" ? (
				<>
					<SortHeader col="gpu"      label="GPU"      />
					<SortHeader col="priority" label={i18n.t("monitor.processes.priority")} />
				</>
			) : (
				<>
					<SortHeader col="cpu"      label="CPU"      />
					<SortHeader col="ram"      label="RAM"      />
					<SortHeader col="priority" label={i18n.t("monitor.processes.priority")} />
				</>
			)}
			<SortHeader col="risk" label={i18n.t("monitor.processes.risk")} />
		</div>
	);

	const tableClass = `process-table${mode === "gpu" ? " process-table--gpu" : ""}`;

	if (!hasData) {
		return (
			<div className={tableClass}>
				{header}
				<div className="process-table-nodata">
					{loading ? (
						<><span className="process-table-spinner" /><span>{i18n.t("monitor.processes.checking")}</span></>
					) : (
						<div className="process-table-nodata-text">
							<span>{i18n.t("common.noDataYet")}</span>
							<span className="process-table-nodata-hint">{i18n.t("monitor.processes.wait")}</span>
						</div>
					)}
				</div>
			</div>
		);
	}

	if (grouped) {
		const groups = toGroups(processes!);
		return (
			<div className={tableClass}>
				{header}
				<div className="process-groups">
					{groups.map((group) => {
						const hasChildren = group.length > 1;
						const rootPid = group[0].pid;
						const collapsed = collapsedGroups.has(rootPid);
						return (
							<div key={rootPid} className={`process-group${hasChildren ? " process-group--multi" : ""}`}>
								<ProcessRow
									p={group[0]}
									isRoot
									hasChildren={hasChildren}
									collapsed={collapsed}
									onToggleCollapse={() => toggleGroup(rootPid)}
								/>
								{!collapsed && group.slice(1).map(child => (
									<ProcessRow key={child.pid} p={child} />
								))}
							</div>
						);
					})}
				</div>
			</div>
		);
	}

	return (
		<div className={tableClass}>
			{header}
			<div className="process-table-body">
				{processes!.map(p => <ProcessRow key={p.pid} p={p} />)}
			</div>
		</div>
	);
}
