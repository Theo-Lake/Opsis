import { useMemo, useState } from "react";
import { AlertTriangle, ChevronUp, ChevronDown, ChevronsUpDown, GitBranch, Network, ShieldOff } from "lucide-react";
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
	ramMb?:        number;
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
	defaultSortBy?: SortCol;
	defaultSortDir?: "asc" | "desc";
	showFilters?: boolean;
	groupable?: boolean;
	onGroupedChange?: (grouped: boolean) => void;
	limit?: number;
}

type QuickFilter = "suspicious" | "unsigned" | "noparent";
type FilterKey = QuickFilter | Priority;

const PRIORITY_CHIPS: Priority[] = ["Idle", "Below Normal", "Normal", "Above Normal", "High", "Real Time"];

const PRIORITY_ORDER: Record<Priority, number> = {
	"Idle": 0, "Below Normal": 1, "Normal": 2, "Above Normal": 3,
	"High": 4, "Real Time": 5, "Protected": 6,
};

const PRIORITY_COLOR: Record<Priority, string> = {
	"Idle":         "#4ade80",
	"Below Normal": "#94a3b8",
	"Normal":       "#cbd5e1",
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

export default function ProcessTable({
	processes, loading, selectedPid, onSelect, sortBy, sortDir, onSort, grouped,
	mode = "cpu", defaultSortBy, defaultSortDir = "desc", showFilters = false,
	groupable = false, onGroupedChange, limit,
}: ProcessTableProps) {
	const fallbackSort = defaultSortBy ?? (mode === "gpu" ? "gpu" : "cpu");
	const [internalSortBy, setInternalSortBy] = useState<SortCol>(fallbackSort);
	const [internalSortDir, setInternalSortDir] = useState<"asc" | "desc">(defaultSortDir);
	const [internalGrouped, setInternalGrouped] = useState(false);
	const [filters, setFilters] = useState<Set<FilterKey>>(new Set());
	const activeSortBy = onSort ? sortBy : internalSortBy;
	const activeSortDir = onSort ? sortDir : internalSortDir;
	const activeGrouped = grouped !== undefined ? grouped : internalGrouped;

	function toggleGrouped() {
		const next = !activeGrouped;
		if (grouped === undefined) setInternalGrouped(next);
		onGroupedChange?.(next);
	}

	const [collapsedGroups, setCollapsedGroups] = useState<Set<number>>(new Set());

	function toggleGroup(pid: number) {
		setCollapsedGroups(prev => {
			const next = new Set(prev);
			next.has(pid) ? next.delete(pid) : next.add(pid);
			return next;
		});
	}

	function toggleFilter(key: FilterKey) {
		setFilters(prev => {
			const next = new Set(prev);
			next.has(key) ? next.delete(key) : next.add(key);
			return next;
		});
	}

	function handleSort(col: SortCol) {
		if (onSort) {
			onSort(col);
			return;
		}
		if (col === internalSortBy) setInternalSortDir(dir => dir === "asc" ? "desc" : "asc");
		else {
			setInternalSortBy(col);
			setInternalSortDir("desc");
		}
	}

	function SortIcon({ col }: { col: SortCol }) {
		if (activeSortBy !== col) return <ChevronsUpDown size={11} className="sort-icon sort-icon-idle" />;
		return activeSortDir === "asc"
			? <ChevronUp   size={11} className="sort-icon sort-icon-active" />
			: <ChevronDown size={11} className="sort-icon sort-icon-active" />;
	}

	function SortHeader({ col, label }: { col: SortCol; label: string }) {
		return (
			<button className={`process-sort-header${activeSortBy === col ? " active" : ""}`} onClick={() => handleSort(col)}>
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

	// Group flat rows into [root, ...children] arrays by collector-assigned app identity.
	function buildGroupArrays(rows: ProcessEntry[]): ProcessEntry[][] {
		const map = new Map<string, ProcessEntry[]>();
		for (const p of rows) {
			const key = p.appRootPid && p.appRootPid > 0 ? `pid:${p.appRootPid}` : `process:${p.pid}`;
			const bucket = map.get(key);
			if (bucket) bucket.push(p);
			else map.set(key, [p]);
		}
		const result: ProcessEntry[][] = [];
		for (const members of map.values()) {
			const rootIndex = members.findIndex(m => m.pid === m.appRootPid);
			const root = members[rootIndex >= 0 ? rootIndex : 0];
			const children = members.filter(m => m.pid !== root.pid);
			const isApp = children.length > 0;
			result.push([
				{ ...root, name: isApp ? (root.appName || root.name) : root.name, depth: 0, entryKind: isApp ? "app" : "process" },
				...children.map(c => ({ ...c, depth: 1, entryKind: "process" as const })),
			]);
		}
		return result;
	}

	function ramValue(p: ProcessEntry): number {
		if (p.ramMb != null) return p.ramMb;
		const value = Number.parseFloat(p.ram) || 0;
		return /gb/i.test(p.ram) ? value * 1024 : value;
	}

	function compare(a: ProcessEntry, b: ProcessEntry): number {
		let diff = 0;
		switch (activeSortBy) {
			case "pid": diff = a.pid - b.pid; break;
			case "cpu": diff = a.cpu - b.cpu; break;
			case "gpu": diff = (a.gpuUsage ?? 0) - (b.gpuUsage ?? 0); break;
			case "ram": diff = ramValue(a) - ramValue(b); break;
			case "priority": diff = PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority]; break;
			case "risk": diff = a.risk.score - b.risk.score; break;
		}
		return activeSortDir === "asc" ? diff : -diff;
	}

	const counts = useMemo(() => ({
		suspicious: (processes ?? []).filter(p => p.isSuspicious).length,
		unsigned: (processes ?? []).filter(p => !p.isSigned).length,
		noparent: (processes ?? []).filter(p => p.parentPid === -1).length,
	}), [processes]);

	const priorityCounts = useMemo(() => {
		const result: Partial<Record<Priority, number>> = {};
		for (const p of processes ?? []) result[p.priority] = (result[p.priority] ?? 0) + 1;
		return result;
	}, [processes]);

	const displayed = useMemo(() => {
		const activePriorities = PRIORITY_CHIPS.filter(priority => filters.has(priority));
		const passes = (p: ProcessEntry) => {
			if (filters.has("suspicious") && !p.isSuspicious) return false;
			if (filters.has("unsigned") && p.isSigned) return false;
			if (filters.has("noparent") && p.parentPid !== -1) return false;
			return activePriorities.length === 0 || activePriorities.includes(p.priority);
		};
		const source = (processes ?? []).filter(passes);

		if (activeGrouped) {
			const groups = buildGroupArrays(source);
			if (!onSort) {
				groups.sort((a, b) => compare(a[0], b[0]));
				for (const group of groups) group.splice(1, group.length - 1, ...group.slice(1).sort(compare));
			}
			const flat = groups.flat();
			return limit == null ? flat : flat.slice(0, limit);
		}

		if (!onSort) source.sort(compare);
		return limit == null ? source : source.slice(0, limit);
	}, [processes, filters, activeGrouped, activeSortBy, activeSortDir, onSort, limit]);

	const hasData = displayed.length > 0;

	const filterBar = (showFilters || groupable) ? (
		<div className="process-filters process-table-filters">
			{showFilters && (
				<>
					<button className={`process-chip chip-suspicious${filters.has("suspicious") ? " active" : ""}`} onClick={() => toggleFilter("suspicious")}>
						<AlertTriangle size={12} />{i18n.t("monitor.processes.filters.suspicious")}
						{counts.suspicious > 0 && <span className="process-chip-count">{counts.suspicious}</span>}
					</button>
					<button className={`process-chip chip-unsigned${filters.has("unsigned") ? " active" : ""}`} onClick={() => toggleFilter("unsigned")}>
						<ShieldOff size={12} />{i18n.t("monitor.processes.filters.unsigned")}
						{counts.unsigned > 0 && <span className="process-chip-count">{counts.unsigned}</span>}
					</button>
					<button className={`process-chip chip-noparent${filters.has("noparent") ? " active" : ""}`} onClick={() => toggleFilter("noparent")}>
						<GitBranch size={12} />{i18n.t("monitor.processes.filters.noParent")}
						{counts.noparent > 0 && <span className="process-chip-count">{counts.noparent}</span>}
					</button>
					<div className="process-filter-sep" />
					{PRIORITY_CHIPS.map(priority => {
						const active = filters.has(priority);
						const color = PRIORITY_COLOR[priority];
						return (
							<button key={priority} className={`process-chip${active ? " active" : ""}`}
								style={active ? { borderColor: color + "80", color, background: color + "18" } : undefined}
								onClick={() => toggleFilter(priority)}>
								{i18n.t(`monitor.processes.filterPriorities.${priority}`)}
								{(priorityCounts[priority] ?? 0) > 0 && <span className="process-chip-count">{priorityCounts[priority]}</span>}
							</button>
						);
					})}
				</>
			)}
			{groupable && (
				<div className="process-filter-extra">
					<button className={`process-chip chip-group${activeGrouped ? " active" : ""}`} onClick={toggleGrouped}>
						<Network size={12} />{i18n.t("argusManaged.group")}
					</button>
				</div>
			)}
		</div>
	) : null;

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
				{filterBar}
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

	if (activeGrouped) {
		const groups = toGroups(displayed);
		return (
			<div className={tableClass}>
				{filterBar}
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
			{filterBar}
			{header}
			<div className="process-table-body">
				{displayed.map(p => <ProcessRow key={p.pid} p={p} />)}
			</div>
		</div>
	);
}
