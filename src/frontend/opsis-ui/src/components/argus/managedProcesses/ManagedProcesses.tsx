import { useEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronDown, Filter, Network, Play, RotateCcw } from "lucide-react";
import { useTranslation } from "react-i18next";
import {
	useArgusManagedProcesses,
	type ArgusManagedProcess,
} from "../../../hooks/useArgus";
import "./ManagedProcesses.css";

type Status = ArgusManagedProcess["status"];
type FilterValue = "All" | Status;

type ManagedItem = {
	key: string;
	name: string;
	pids: number[];
	status: Status;
	count: number;
};

const API = "http://localhost:5000/api";
const filters: FilterValue[] = ["All", "Boosted", "Reduced", "Suspended", "Killed"];

function makeItems(processes: ArgusManagedProcess[], grouped: boolean): ManagedItem[] {
	if (!grouped)
		return processes.map((process, index) => ({
			key: `${process.status}-${process.pid ?? `${process.name}-${index}`}`,
			name: process.name,
			pids: process.pid == null ? [] : [process.pid],
			status: process.status,
			count: process.count,
		}));

	const apps = new Map<string, ManagedItem>();
	for (const process of processes) {
		const key = `${process.status}-${process.name.toLowerCase()}`;
		const item = apps.get(key);
		if (item) {
			if (process.pid != null) item.pids.push(process.pid);
			item.count += process.count;
		} else {
			apps.set(key, {
				key,
				name: process.name,
				pids: process.pid == null ? [] : [process.pid],
				status: process.status,
				count: process.count,
			});
		}
	}
	return [...apps.values()].sort((a, b) => a.name.localeCompare(b.name));
}

export default function ManagedProcesses() {
	const { t } = useTranslation();
	const processes = useArgusManagedProcesses();
	const [grouped, setGrouped] = useState(false);
	const [filter, setFilter] = useState<FilterValue>("All");
	const [filterOpen, setFilterOpen] = useState(false);
	const [busy, setBusy] = useState<Set<string>>(new Set());
	const filterRef = useRef<HTMLDivElement>(null);

	useEffect(() => {
		if (!filterOpen) return;
		const close = (event: PointerEvent) => {
			if (!filterRef.current?.contains(event.target as Node)) setFilterOpen(false);
		};
		window.addEventListener("pointerdown", close);
		return () => window.removeEventListener("pointerdown", close);
	}, [filterOpen]);

	const items = useMemo(() => {
		const visible = filter === "All"
			? processes
			: processes.filter((process) => process.status === filter);
		return makeItems(visible, grouped);
	}, [processes, filter, grouped]);

	const runAction = async (item: ManagedItem) => {
		if (item.status === "Killed" || item.pids.length === 0) return;
		setBusy((current) => new Set(current).add(item.key));
		try {
			const responses = await Promise.all(
				item.pids.map((pid) =>
					fetch(`${API}/argus/managed-processes/${pid}/release`, { method: "POST" }),
				),
			);
			if (responses.some((response) => !response.ok))
				throw new Error("release failed for one or more processes");
		} catch (error) {
			console.error(`Could not release ${item.name}:`, error);
		} finally {
			setBusy((current) => {
				const next = new Set(current);
				next.delete(item.key);
				return next;
			});
		}
	};

	const empty = items.length === 0;
	const statusKey = (status: Status) => `argusManaged.${status.toLowerCase()}`;

	return (
		<section
			className={`managed${empty ? " managed-clear" : ""}`}
			data-tutorial="argus-managed-processes"
		>
			<div className="managed-head">
				<span className="managed-kicker">{t("argusManaged.title")}</span>
				<div className="managed-tools">
					<span className={`managed-badge${empty ? "" : " active"}`}>
						{empty
							? t(filter === "All" ? "argusManaged.allClear" : "argusManaged.noMatches")
							: t("argusManaged.visibleCount", { count: items.length })}
					</span>
					<div className="managed-filter" ref={filterRef}>
						<button
							className={`managed-filter-btn${filterOpen ? " active" : ""}`}
							type="button"
							onClick={() => setFilterOpen((value) => !value)}
							aria-label={t("argusManaged.filter")}
							aria-haspopup="listbox"
							aria-expanded={filterOpen}
						>
							<Filter size={12} />
							<span>{filter === "All" ? t("argusManaged.all") : t(statusKey(filter))}</span>
							<ChevronDown size={12} className="managed-filter-chevron" />
						</button>
						{filterOpen && (
							<div className="managed-filter-menu" role="listbox">
								{filters.map((value) => (
									<button
										key={value}
										type="button"
										role="option"
										aria-selected={filter === value}
										className={filter === value ? "selected" : ""}
										onClick={() => {
											setFilter(value);
											setFilterOpen(false);
										}}
									>
										<span>{value === "All" ? t("argusManaged.all") : t(statusKey(value))}</span>
										{filter === value && <Check size={13} />}
									</button>
								))}
							</div>
						)}
					</div>
					<button
						className={`managed-group-btn${grouped ? " active" : ""}`}
						onClick={() => setGrouped((value) => !value)}
						disabled={processes.length === 0}
					>
						<Network size={12} />
						{t("argusManaged.group")}
					</button>
				</div>
			</div>

			{!empty && (
				<ul className="managed-list">
					{items.map((item) => {
						const killed = item.status === "Killed";
						return (
							<li key={item.key} className="managed-row">
								<div className="managed-id">
									<span className="managed-name">{item.name}</span>
									<span className="managed-sub">
										{killed
											? t("argusManaged.killCount", { count: item.count })
											: grouped && item.pids.length > 1
												? t("argusManaged.processCount", { count: item.pids.length })
												: `PID ${item.pids[0]}`}
									</span>
								</div>
								<span className={`managed-chip ${item.status.toLowerCase()}`}>
									{t(statusKey(item.status))}
								</span>
								{!killed && (
									<button
										className="managed-action"
										disabled={busy.has(item.key)}
										onClick={() => runAction(item)}
									>
										{item.status === "Suspended"
											? <Play size={12} />
											: <RotateCcw size={12} />}
										{busy.has(item.key)
											? t("argusManaged.working")
											: t(item.status === "Suspended"
												? "argusManaged.resume"
												: "argusManaged.restore")}
									</button>
								)}
							</li>
						);
					})}
				</ul>
			)}
		</section>
	);
}
