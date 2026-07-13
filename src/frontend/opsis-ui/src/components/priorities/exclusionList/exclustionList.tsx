import { useMemo, useState } from "react";
import { Search, X, Lock, Plus, ShieldCheck, Cpu, Eye } from "lucide-react";
import { useTelemetry } from "../../../context/TelemetryContext";
import "./exclusionList.css";
import i18n from "../../../i18n";

export type ProcessOption = { pid: number; name: string };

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
}

export default function ExclusionList({ items, onChange }: ExclusionListProps) {
	const { telemetry } = useTelemetry();
	const [query, setQuery] = useState("");
	const [adding, setAdding] = useState(false); // "+ Add exclusion" reveals the search
	const [internal, setInternal] = useState<ProcessOption[]>([]);

	// Controlled when a parent passes `items` (the context persists + syncs); otherwise self-managed.
	const controlled = items !== undefined;
	const excluded = controlled ? items : internal;

	// Single choke-point for every change to the exclusion list. Runs on add AND remove, so the
	// parent always has the full set via onChange (ModesContext persists it and pushes SignalR
	// SetExclusions, which tells the PolicyEngine to skip these apps).
	const update = (list: ProcessOption[]) => {
		if (!controlled) setInternal(list);
		onChange?.(list);
	};

	// Match live processes against the query, de-duplicated by name, dropping ones already excluded.
	const matches = useMemo(() => {
		const procs: ProcessOption[] = telemetry?.processes ?? [];
		const q = query.trim().toLowerCase();
		if (!q) return [];
		const taken = new Set(excluded.map((e) => e.name.toLowerCase()));
		const seen = new Set<string>();
		const out: ProcessOption[] = [];
		for (const p of procs) {
			const key = p.name.toLowerCase();
			if (!key.includes(q) || seen.has(key) || taken.has(key)) continue;
			seen.add(key);
			out.push({ pid: p.pid, name: p.name });
		}
		return out.sort((a, b) => a.name.localeCompare(b.name)).slice(0, 8);
	}, [telemetry, query, excluded]);

	const choose = (proc: ProcessOption) => {
		setQuery("");
		setAdding(false);
		if (excluded.some((p) => p.name === proc.name)) return;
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
										key={m.name}
										className="excl-result"
										onMouseDown={() => choose(m)}
									>
										<span className="excl-result-name">{m.name}</span>
										<span className="excl-result-pid">pid {m.pid}</span>
									</li>
								))
							)}
						</ul>
					)}
				</div>
			)}

			<ul className="excl-rows">
				{/* user-added exclusions - removable */}
				{excluded.map((p, i) => (
					<li className="excl-row" key={p.name}>
						<span className="excl-avatar">
							{p.name.charAt(0).toUpperCase()}
						</span>
						<div className="excl-text">
							<span className="excl-name">{p.name}</span>
							<span className="excl-sub">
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

				{/* hardcoded protected processes - always shown, grayed, unremovable */}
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
			</ul>
		</div>
	);
}
