import { useMemo, useState } from "react";
import { Search, X, Lock, Plus, ShieldCheck, Cpu, Eye, LoaderCircle } from "lucide-react";
import { useTelemetry } from "../../../context/TelemetryContext";
import { useProcessCatalog } from "../../../hooks/useProcessCatalog";
import type { ProcessOption } from "../processList/pList";
import type { Mode } from "../modes/modes";
import "./exclusionList.css";
import i18n from "../../../i18n";

// Always-excluded, non-removable processes - mirrors the backend PolicyEngine NeverTouch set.
// Shown grayed out so the user can see what Argus will never touch (and can't turn off).
const LOCKED = [
	{ name: "Opsis", note: "the monitoring app — never optimises itself", Icon: Eye },
	{ name: "Windows system", note: "core OS & session processes — excluded by default", Icon: Cpu },
	{ name: "Windows Defender", note: "security service — excluded by default", Icon: ShieldCheck },
];

interface ExclusionListProps {
	items?: ProcessOption[];   // controlled list (owned by ModesContext, persisted + synced there)
	onChange?: (list: ProcessOption[]) => void;
	activeMode?: Mode | null;
	modeExclusions?: ProcessOption[];
	effectiveExclusions?: ProcessOption[];
}

export default function ExclusionList({
	items,
	onChange,
	activeMode = null,
	modeExclusions = [],
	effectiveExclusions,
}: ExclusionListProps) {
	const { telemetry } = useTelemetry();
	const [query, setQuery] = useState("");
	const [adding, setAdding] = useState(false); // "+ Add exclusion" reveals the search
	const [internal, setInternal] = useState<ProcessOption[]>([]);
	const activeProcesses: ProcessOption[] = (telemetry?.processes ?? []).map((process: any) => ({
		pid: process.pid, name: process.name, kind: "process", active: true,
		appName: process.appName, appRootPid: process.appRootPid,
	}));
	const { processes: searchableProcesses, loadingHistory } = useProcessCatalog(activeProcesses);

	// Controlled when a parent passes `items` (the context persists + syncs); otherwise self-managed.
	const controlled = items !== undefined;
	const excluded = controlled ? items : internal;
	const effectiveTargets = effectiveExclusions ?? excluded;
	const globalKeys = useMemo(() => new Set(
		excluded.map((target) => `${target.kind}:${target.name.toLowerCase()}`),
	), [excluded]);
	const visibleModeExclusions = useMemo(() => modeExclusions.filter((target) =>
		!globalKeys.has(`${target.kind}:${target.name.toLowerCase()}`)), [modeExclusions, globalKeys]);

	// Single choke-point for every change to the exclusion list. Runs on add AND remove, so the
	// parent always has the full set via onChange (ModesContext persists it and pushes SignalR
	// SetExclusions, which tells the PolicyEngine to skip these apps).
	const update = (list: ProcessOption[]) => {
		if (!controlled) setInternal(list);
		onChange?.(list);
	};

	// Match live processes against the query, de-duplicated by name, dropping ones already excluded.
	const matches = useMemo(() => {
		const q = query.trim().toLowerCase();
		if (!q) return [];
		const taken = new Set(effectiveTargets.map((e) => `${e.kind}:${e.name.toLowerCase()}`));
		const seen = new Set<string>();
		const out: ProcessOption[] = [];
		for (const p of searchableProcesses) {
			const key = `${p.kind}:${p.name.toLowerCase()}`;
			if (!p.name.toLowerCase().includes(q) || seen.has(key) || taken.has(key)) continue;
			seen.add(key);
			out.push(p);
		}
		return out.sort((a, b) => a.name.localeCompare(b.name)).slice(0, 8);
	}, [searchableProcesses, query, effectiveTargets]);

	const choose = (proc: ProcessOption) => {
		setQuery("");
		setAdding(false);
		if (excluded.some((p) => p.kind === proc.kind && p.name === proc.name)) return;
		update([...excluded, proc]);
	};

	const remove = (i: number) => update(excluded.filter((_, idx) => idx !== i));

	return (
		<div className="excl-card">
			<div className="excl-head">
				<span className="excl-label">{i18n.t("priorities.excluded")}</span>
				<button
					className={`excl-add${adding ? " active" : ""}`}
					onClick={() => setAdding((a) => !a)}
				>
					<Plus size={15} strokeWidth={2} /> {i18n.t("priorities.addExclusion")}
				</button>
			</div>

			{adding && (
				<div className="excl-search-wrap">
					<div className="excl-pill focused">
						<Search size={16} className="excl-search-icon" />
						<input
							className="excl-input"
							autoFocus
							value={query}
							placeholder={i18n.t("priorities.exclusionSearch")}
							onChange={(e) => setQuery(e.target.value)}
							onBlur={() => setTimeout(() => setAdding(false), 120)}
						/>
						{loadingHistory && <LoaderCircle size={15} className="process-search-spinner" />}
					</div>

					{query.trim() !== "" && (
						<ul className="excl-results">
							{matches.length === 0 ? (
								<li className="excl-results-empty">
									{i18n.t("priorities.noMatch", { query: query.trim() })}
								</li>
							) : (
								matches.map((m) => (
									<li
									key={`${m.kind}:${m.name}`}
										className="excl-result"
										onMouseDown={() => choose(m)}
									>
										<span className="excl-result-name">{m.name}</span>
									<span className="excl-result-pid">
										<span className={`target-kind ${m.kind}`}>{m.kind === "app" ? "App" : "Process"}</span>
										{m.kind === "app" ? `${m.processCount ?? 1} processes` : `pid ${m.pid}`}
									</span>
									</li>
								))
							)}
						</ul>
					)}
				</div>
			)}

			<ul className="excl-rows">
				{/* permanent hard-floor protections */}
				{LOCKED.map(({ name, note, Icon }) => (
					<li className="excl-row locked" key={name}>
						<span className="excl-avatar locked">
							<Icon size={16} strokeWidth={1.8} />
						</span>
						<div className="excl-text">
							<span className="excl-name">{name}</span>
							<span className="excl-sub">{note}</span>
						</div>
						<span className="excl-protected">
							<Lock size={13} strokeWidth={2} /> {i18n.t("priorities.protected")}
						</span>
					</li>
				))}

				{/* active-mode protections: visible but not removable from the global card */}
				{activeMode && visibleModeExclusions.map((target) => (
					<li className="excl-row locked mode-locked" key={`mode:${target.kind}:${target.name}`}>
						<span className="excl-avatar locked mode-emoji-avatar">{activeMode.emoji}</span>
						<div className="excl-text">
							<span className="excl-name">{target.name}</span>
							<span className="excl-sub">
								<span className={`target-kind ${target.kind}`}>
									{target.kind === "app" ? "App" : "Process"}
								</span>
								{i18n.t("priorities.excludedByMode", {
									emoji: activeMode.emoji,
									name: activeMode.name,
								})}
							</span>
						</div>
						<span className="excl-protected">
							<Lock size={13} strokeWidth={2} /> {i18n.t("priorities.protected")}
						</span>
					</li>
				))}

				{/* user-added exclusions - removable */}
				{excluded.map((p, i) => (
					<li className="excl-row" key={`${p.kind}:${p.name}`}>
						<span className="excl-avatar">
							{p.name.charAt(0).toUpperCase()}
						</span>
						<div className="excl-text">
							<span className="excl-name">{p.name}</span>
							<span className="excl-sub">
								<span className={`target-kind ${p.kind}`}>{p.kind === "app" ? "App" : "Process"}</span>
								{p.kind === "app" && `${p.processCount ?? 1} processes · `}
								{i18n.t("priorities.excludedDescription")}
							</span>
						</div>
						<button
							className="excl-remove"
							onClick={() => remove(i)}
							aria-label={`Remove ${p.name}`}
						>
							<X size={15} strokeWidth={2} /> {i18n.t("priorities.remove")}
						</button>
					</li>
				))}
			</ul>
		</div>
	);
}
