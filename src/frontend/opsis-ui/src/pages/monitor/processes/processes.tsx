import { useState, useMemo } from "react";
import { Search, AlertTriangle, ShieldOff, GitBranch, Network } from "lucide-react";
import AppLayout from "../../../components/layout/appLayout/AppLayout";
import ProcessTable, { type ProcessEntry, type Priority, type SortCol } from "../../../components/general/processTable/ProcessTable";
import ProcessDetail from "../../../components/processes/processDetail/ProcessDetail";
import { useTelemetry } from "../../../context/TelemetryContext";
import "./processes.css";
import { useTranslation } from "react-i18next";

type QuickFilter = "suspicious" | "unsigned" | "noparent";
type FilterKey = QuickFilter | Priority;

const PRIORITY_MAP: Record<string, Priority> = {
	"Idle":        "Idle",
	"BelowNormal": "Below Normal",
	"Normal":      "Normal",
	"AboveNormal": "Above Normal",
	"High":        "High",
	"RealTime":    "Real Time",
	"Unknown":     "Normal",
};

const PRIORITY_CHIPS: Priority[] = ["Idle", "Below Normal", "Normal", "Above Normal", "High", "Real Time"];

const PRIORITY_COLOR: Record<Priority, string> = {
	"Idle":         "#4ade80",
	"Below Normal": "#94a3b8",
	"Normal":       "#cbd5e1",
	"Above Normal": "#fbbf24",
	"High":         "#f97316",
	"Real Time":    "#ef4444",
	"Protected":    "rgba(255,255,255,0.2)",
};

const PRIORITY_ORDER: Record<string, number> = {
	"Idle": 0, "BelowNormal": 1, "Normal": 2, "AboveNormal": 3, "High": 4, "RealTime": 5,
};

function formatRam(mb: number): string {
	return mb >= 1024 ? `${(mb / 1024).toFixed(1)} GB` : `${Math.round(mb)} MB`;
}

function riskLevel(score: number): "Low" | "Med" | "High" {
	if (score >= 70) return "High";
	if (score >= 30) return "Med";
	return "Low";
}

export default function Processes() {
	const { t } = useTranslation();
	const { telemetry } = useTelemetry();
	const [query, setQuery]       = useState("");
	const [filters, setFilters]   = useState<Set<FilterKey>>(new Set());
	const [selected, setSelected] = useState<ProcessEntry | null>(null);
	const [grouped, setGrouped]   = useState(false);
	const [sortBy, setSortBy]     = useState<SortCol>("cpu");
	const [sortDir, setSortDir]   = useState<"asc" | "desc">("desc");

	const handleSort = (col: SortCol) => {
		if (col === sortBy) setSortDir(d => d === "asc" ? "desc" : "asc");
		else { setSortBy(col); setSortDir("desc"); }
	};

	const raw: any[] = telemetry?.processes ?? [];

	const toggleFilter = (key: FilterKey) => {
		setFilters(prev => {
			const next = new Set(prev);
			next.has(key) ? next.delete(key) : next.add(key);
			return next;
		});
	};

	const counts = useMemo(() => ({
		suspicious: raw.filter(p => p.isSuspicious).length,
		unsigned:   raw.filter(p => !p.isSigned).length,
		noparent:   raw.filter(p => p.parentPid === -1).length,
	}), [raw]);

	const priorityCounts = useMemo(() => {
		const map: Partial<Record<Priority, number>> = {};
		for (const p of raw) {
			const pr = PRIORITY_MAP[p.priority] ?? "Normal";
			map[pr] = (map[pr] ?? 0) + 1;
		}
		return map;
	}, [raw]);

	// 1. filter + map raw → ProcessEntry
	const filtered = useMemo((): ProcessEntry[] => {
		const q = query.trim().toLowerCase();
		const activePriorities = PRIORITY_CHIPS.filter(p => filters.has(p));

		const pass = raw.filter(p => {
			if (q && !(
				p.name?.toLowerCase().includes(q) ||
				p.appName?.toLowerCase().includes(q) ||
				String(p.pid).includes(q) ||
				p.path?.toLowerCase().includes(q)
			)) return false;
			if (filters.has("suspicious") && !p.isSuspicious)    return false;
			if (filters.has("unsigned")   &&  p.isSigned)         return false;
			if (filters.has("noparent")   &&  p.parentPid !== -1) return false;
			if (activePriorities.length > 0) {
				if (!activePriorities.includes(PRIORITY_MAP[p.priority] ?? "Normal")) return false;
			}
			return true;
		});

		pass.sort((a, b) => {
			let diff = 0;
			switch (sortBy) {
				case "pid":      diff = a.pid      - b.pid;      break;
				case "cpu":      diff = a.cpuUsage - b.cpuUsage; break;
				case "ram":      diff = a.ramUsage - b.ramUsage; break;
				case "priority": diff = (PRIORITY_ORDER[a.priority] ?? 2) - (PRIORITY_ORDER[b.priority] ?? 2); break;
				case "risk":     diff = a.riskScore - b.riskScore; break;
			}
			return sortDir === "asc" ? diff : -diff;
		});

		return pass.map(p => ({
			pid:          p.pid,
			name:         p.name,
			cpu:          Math.round(p.cpuUsage * 10) / 10,
			ram:          formatRam(p.ramUsage),
			priority:     PRIORITY_MAP[p.priority] ?? "Normal",
			risk:         { level: riskLevel(p.riskScore), score: Math.round(p.riskScore) },
			nameColor:    p.isSuspicious ? "#ef4444" : undefined,
			path:         p.path,
			isSuspicious: p.isSuspicious,
			isSigned:     p.isSigned,
			isSuspended:  p.isSuspended,
			parentName:   p.parentName,
			parentPid:    p.parentPid,
			appName:      p.appName,
			appRootPid:   p.appRootPid,
			gpuUsage:     p.gpuUsage,
		}));
	}, [raw, query, filters, sortBy, sortDir]);

	// 2. optionally group the visible rows by their collector-assigned app identity.
	const displayed = useMemo((): ProcessEntry[] => {
		if (!grouped) return filtered;

		const groups = new Map<string, ProcessEntry[]>();
		for (const p of filtered) {
			const key = p.appRootPid && p.appRootPid > 0 ? `pid:${p.appRootPid}` : `process:${p.pid}`;
			const members = groups.get(key) ?? [];
			members.push(p);
			groups.set(key, members);
		}

		const result: ProcessEntry[] = [];
		for (const members of groups.values()) {
			const rootIndex = members.findIndex(member => member.pid === member.appRootPid);
			const root = members[rootIndex >= 0 ? rootIndex : 0];
			const children = members.filter(member => member.pid !== root.pid);
			const isApp = children.length > 0;
			result.push({
				...root,
				name: isApp ? (root.appName || root.name) : root.name,
				depth: 0,
				entryKind: isApp ? "app" : "process",
			});
			for (const child of children)
				result.push({ ...child, depth: 1, entryKind: "process" });
		}
		return result;
	}, [filtered, grouped]);

	return (
		<AppLayout title="Processes">
			<div className="processes-page">

				<div className="process-search-wrap">
					<Search size={15} className="process-search-icon" />
					<input
						className="process-search-input"
						placeholder={t("monitor.processes.search")}
						value={query}
						onChange={e => setQuery(e.target.value)}
					/>
				</div>

				<div className="process-filters">
					{/* Quick filters */}
					<button
						className={`process-chip chip-suspicious${filters.has("suspicious") ? " active" : ""}`}
						onClick={() => toggleFilter("suspicious")}
					>
						<AlertTriangle size={12} />
						Suspicious
						{counts.suspicious > 0 && <span className="process-chip-count">{counts.suspicious}</span>}
					</button>

					<button
						className={`process-chip chip-unsigned${filters.has("unsigned") ? " active" : ""}`}
						onClick={() => toggleFilter("unsigned")}
					>
						<ShieldOff size={12} />
						Unsigned
						{counts.unsigned > 0 && <span className="process-chip-count">{counts.unsigned}</span>}
					</button>

					<button
						className={`process-chip chip-noparent${filters.has("noparent") ? " active" : ""}`}
						onClick={() => toggleFilter("noparent")}
					>
						<GitBranch size={12} />
						No Parent
						{counts.noparent > 0 && <span className="process-chip-count">{counts.noparent}</span>}
					</button>

					<div className="process-filter-sep" />

					{/* Priority filters */}
					{PRIORITY_CHIPS.map(p => {
						const isActive = filters.has(p);
						const col = PRIORITY_COLOR[p];
						return (
							<button
								key={p}
								className={`process-chip${isActive ? " active" : ""}`}
								style={isActive ? { borderColor: col + "80", color: col, background: col + "18" } : undefined}
								onClick={() => toggleFilter(p)}
							>
								{p}
								{(priorityCounts[p] ?? 0) > 0 && (
									<span className="process-chip-count">{priorityCounts[p]}</span>
								)}
							</button>
						);
					})}

					{/* Right side: count + Group button */}
					<div className="process-filter-right">
						<span className="process-count">
							{filtered.length !== raw.length
								? `${filtered.length} / ${raw.length}`
								: raw.length} processes
						</span>
						<button
							className={`process-chip chip-group${grouped ? " active" : ""}`}
							onClick={() => setGrouped(g => !g)}
						>
							<Network size={12} />
							Group
						</button>
					</div>
				</div>

				<ProcessTable
					processes={displayed}
					loading={!telemetry}
					selectedPid={selected?.pid}
					onSelect={setSelected}
					sortBy={sortBy}
					sortDir={sortDir}
					onSort={handleSort}
					grouped={grouped}
				/>

			</div>

			{selected && (
				<ProcessDetail process={selected} onClose={() => setSelected(null)} />
			)}

		</AppLayout>
	);
}
