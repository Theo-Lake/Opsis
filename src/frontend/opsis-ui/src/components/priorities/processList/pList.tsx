import { useMemo, useRef, useState } from "react";
import { Search, X, GripVertical, Lock, LoaderCircle } from "lucide-react";
import { useTelemetry } from "../../../context/TelemetryContext";
import { useProcessCatalog } from "../../../hooks/useProcessCatalog";
import "./plist.css";
import i18n from "../../../i18n";

export type ProcessOption = {
	pid: number;
	name: string;
	kind: "app" | "process";
	active?: boolean;
	appName?: string;
	appRootPid?: number;
	processCount?: number;
};

const MAX_PRIORITIES = 3;
const MEDAL = ["gold", "silver", "bronze"]; // rank index -> medal class

interface PlistProps {
	description?: string;
	placeholder?: string;
	items?: ProcessOption[];   // controlled list (e.g. driven by an active mode)
	locked?: boolean;          // a mode is active -> read-only: no add / remove / reorder
	onChange?: (list: ProcessOption[]) => void;
}

export default function Plist({
	description = i18n.t("priorities.addPriority"),
	placeholder = i18n.t("priorities.prioritySearch"),
	items,
	locked = false,
	onChange,
}: PlistProps) {
	const { telemetry } = useTelemetry();
	const [query, setQuery] = useState("");
	const [open, setOpen] = useState(false);
	const [internal, setInternal] = useState<ProcessOption[]>([]);
	const [full, setFull] = useState(false);        // "list full" message visible
	const dragFrom = useRef<number | null>(null);
	const fullTimer = useRef<number | undefined>(undefined);
	const activeProcesses: ProcessOption[] = (telemetry?.processes ?? []).map((process: any) => ({
		pid: process.pid,
		name: process.name,
		kind: "process",
		active: true,
		appName: process.appName,
		appRootPid: process.appRootPid,
	}));
	const { processes: searchableProcesses, loadingHistory } = useProcessCatalog(activeProcesses);

	// Controlled when a parent passes `items` (a mode sets the list); otherwise self-managed.
	const controlled = items !== undefined;
	const priorities = controlled ? items : internal;

	// Single choke-point for every change - add, remove, AND reorder all route through here, so the
	// parent always gets the full ordered set via onChange and pushes it to the backend (the
	// Priorities page owns the SignalR SetPriorities call). Order matters here (rank 1/2/3).
	const update = (list: ProcessOption[]) => {
		if (!controlled) setInternal(list);
		onChange?.(list);
	};

	// Match the query against the live process list, de-duplicated by name (many processes share
	// one), sorted, and capped so the dropdown stays readable.
	const matches = useMemo(() => {
		const q = query.trim().toLowerCase();
		if (!q) return [];
		const seen = new Set<string>();
		const out: ProcessOption[] = [];
		for (const p of searchableProcesses) {
			const key = `${p.kind}:${p.name.toLowerCase()}`;
			if (!p.name.toLowerCase().includes(q) || seen.has(key)) continue;
			seen.add(key);
			out.push(p);
		}
		return out.sort((a, b) => a.name.localeCompare(b.name)).slice(0, 8);
	}, [searchableProcesses, query]);

	const flashFull = () => {
		setFull(true);
		window.clearTimeout(fullTimer.current);
		fullTimer.current = window.setTimeout(() => setFull(false), 4000);
	};

	const choose = (proc: ProcessOption) => {
		setQuery("");
		setOpen(false);
		if (priorities.some((p) => p.kind === proc.kind && p.name === proc.name)) return;
		if (priorities.length >= MAX_PRIORITIES) {
			flashFull();                                            // no room - tell the user
			return;
		}
		update([...priorities, proc]);
	};

	const remove = (i: number) => {
		update(priorities.filter((_, idx) => idx !== i));
		setFull(false);                                             // room again
	};

	// native drag-to-reorder: reorder on DROP, not on dragover - mutating the list mid-drag moves
	// the dragged row out from under the cursor and the browser cancels the drag.
	const onDrop = (to: number) => {
		const from = dragFrom.current;
		dragFrom.current = null;
		if (from === null || from === to) return;
		const next = [...priorities];
		const [moved] = next.splice(from, 1);
		next.splice(to, 0, moved);
		update(next);
	};

	return (
		<div className="pl-card">
			{/* ---------- search (hidden while a mode locks the list) ---------- */}
			{!locked && (
				<>
					<div className="pl-section">
						<span className="description">{description}</span>

						<div className="search-pill-wrap">
							<div className={`search-pill${open ? " focused" : ""}`}>
								<Search size={16} className="search-icon" />
								<input
									className="search-input"
									value={query}
									placeholder={placeholder}
									onChange={(e) => {
										setQuery(e.target.value);
										setOpen(true);
									}}
									onFocus={() => setOpen(true)}
									// delay so a result's onMouseDown fires before the blur closes the list
									onBlur={() => setTimeout(() => setOpen(false), 120)}
								/>
								{loadingHistory && <LoaderCircle size={15} className="process-search-spinner" />}
							</div>

							{open && query.trim() !== "" && (
								<ul className="search-results">
									{matches.length === 0 ? (
										<li className="search-empty">
										{i18n.t("priorities.noMatch", { query: query.trim() })}
										</li>
									) : (
										matches.map((m) => (
											<li
												key={`${m.kind}:${m.name}`}
												className="search-result"
												onMouseDown={() => choose(m)}
											>
												<span className="result-name">{m.name}</span>
												<span className="result-pid">
													<span className={`target-kind ${m.kind}`}>{m.kind === "app" ? "App" : "Process"}</span>
													{m.kind === "app" ? `${m.processCount ?? 1} processes`
														: m.active ? `pid ${m.pid}` : i18n.t("priorities.previouslySeen")}
												</span>
											</li>
										))
									)}
								</ul>
							)}
						</div>
						<span className="process-search-help">{i18n.t("priorities.searchHistoryNote")}</span>

						{full && (
							<span className="pl-full">
								{i18n.t("priorities.listFull")}
							</span>
						)}
					</div>

					<div className="pl-divider" />
				</>
			)}

			{/* ---------- current priorities ---------- */}
			<div className="pl-section">
				<div className="pl-head">
					<span className="description">{i18n.t("priorities.current")}</span>
					<span className="pl-hint">
						{locked ? (
							<>
								<Lock size={12} strokeWidth={2} /> {i18n.t("priorities.setByMode")}
							</>
						) : (
							i18n.t("priorities.dragHint")
						)}
					</span>
				</div>

				{priorities.length === 0 ? (
					<div className="pl-empty">
						{locked
							? i18n.t("priorities.emptyMode")
							: i18n.t("priorities.noPriorities", { count: MAX_PRIORITIES })}
					</div>
				) : (
					<ul className="pl-rows">
						{priorities.map((p, i) => (
							<li
								key={`${p.kind}:${p.name}`}
								className={`pl-row${locked ? " locked" : ""}`}
								draggable={!locked}
								onDragStart={(e) => {
									if (locked) return;
									dragFrom.current = i;
									e.dataTransfer.effectAllowed = "move";
									e.dataTransfer.setData("text/plain", String(i)); // required for drag to start in some webviews
								}}
								onDragOver={(e) => !locked && e.preventDefault()}
								onDrop={() => !locked && onDrop(i)}
								onDragEnd={() => (dragFrom.current = null)}
							>
								{!locked && <GripVertical size={16} className="pl-grip" />}
								<span className={`pl-rank ${MEDAL[i]}`}>{i + 1}</span>
								<span className="pl-avatar">
									{p.name.charAt(0).toUpperCase()}
								</span>
								<div className="pl-text">
									<span className="pl-name">{p.name}</span>
									<span className="pl-sub">
										<span className={`target-kind ${p.kind}`}>{p.kind === "app" ? "App" : "Process"}</span>
										{p.kind === "app" ? `${p.processCount ?? 1} processes`
											: p.pid > 0 ? `boost active · pid ${p.pid}` : i18n.t("priorities.previouslySeen")}
									</span>
								</div>
								{!locked && (
									<button
										className="pl-remove"
										onClick={() => remove(i)}
										aria-label={`Remove ${p.name}`}
									>
										<X size={16} />
									</button>
								)}
							</li>
						))}
					</ul>
				)}
			</div>
		</div>
	);
}
