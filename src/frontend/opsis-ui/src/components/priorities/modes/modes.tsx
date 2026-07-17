import { useMemo, useRef, useState } from "react";
import { Plus, X, Check, Search, Pencil, LoaderCircle } from "lucide-react";
import { useTelemetry } from "../../../context/TelemetryContext";
import { useProcessCatalog } from "../../../hooks/useProcessCatalog";
import type { ProcessOption } from "../processList/pList";
import "./modes.css";
import i18n from "../../../i18n";

// A mode is a named + emoji-tagged priority set. Activating one locks the priority list to its
// apps; "Off — Manual" clears the active mode so the user edits priorities freely.
export type Mode = {
	id: string;
	name: string;
	emoji: string;
	apps: ProcessOption[];
};

const MAX_APPS = 3;
const MEDAL = ["gold", "silver", "bronze"]; // rank index -> medal class
const EMOJIS = ["🎮", "🎬", "💼", "🎧", "🚀", "🧠", "🔥", "🎯", "📈", "🛠️", "🎨", "💻", "⚡", "🌙", "📚", "🎵"];

interface ModesProps {
	current: ProcessOption[];             // current priority list - prefilled into a new mode
	modes: Mode[];                        // saved modes (owned by ModesContext, shared with the sidebar)
	setModes: (list: Mode[]) => void;     // create/edit/delete - persists via the context
	activeMode: Mode | null;
	onActivate: (mode: Mode | null) => void;
}

export default function Modes({ current, modes, setModes, activeMode, onActivate }: ModesProps) {
	const { telemetry } = useTelemetry();
	const [creating, setCreating] = useState(false);
	const [name, setName] = useState("");
	const [emoji, setEmoji] = useState(EMOJIS[0]);
	const [apps, setApps] = useState<ProcessOption[]>([]);   // the mode's chosen priorities
	const [pickQuery, setPickQuery] = useState("");
	const [editingId, setEditingId] = useState<string | null>(null); // null = creating a new mode
	const activeProcesses: ProcessOption[] = telemetry?.processes ?? [];
	const { processes: searchableProcesses, loadingHistory } = useProcessCatalog(activeProcesses);

	// Search live processes to add to the mode, dropping ones already picked. Capped for readability.
	const pickMatches = useMemo(() => {
		const q = pickQuery.trim().toLowerCase();
		if (!q) return [];
		const taken = new Set(apps.map((a) => a.name.toLowerCase()));
		const seen = new Set<string>();
		const out: ProcessOption[] = [];
		for (const p of searchableProcesses) {
			const key = p.name.toLowerCase();
			if (!key.includes(q) || seen.has(key) || taken.has(key)) continue;
			seen.add(key);
			out.push({ pid: p.pid, name: p.name });
		}
		return out.sort((a, b) => a.name.localeCompare(b.name)).slice(0, 6);
	}, [searchableProcesses, pickQuery, apps]);

	const openCreator = () => {
		setEditingId(null);
		setApps(current.slice(0, MAX_APPS)); // prefill with what's already prioritised
		setName("");
		setEmoji(EMOJIS[0]);
		setPickQuery("");
		setCreating(true);
	};

	const openEditor = (m: Mode) => {
		setEditingId(m.id);
		setApps(m.apps.slice(0, MAX_APPS));
		setName(m.name);
		setEmoji(m.emoji);
		setPickQuery("");
		setCreating(true);
	};

	const addApp = (proc: ProcessOption) => {
		setPickQuery("");
		if (apps.length >= MAX_APPS || apps.some((a) => a.name === proc.name)) return;
		setApps([...apps, proc]);
	};

	const removeApp = (i: number) => setApps(apps.filter((_, idx) => idx !== i));

	// drag-to-reorder the chosen apps so the rank (1/2/3) is explicit. Reorder on DROP (not on
	// dragover): the chips are small + inline, so mutating the list mid-drag moves the source node
	// out from under the cursor and the browser cancels the drag.
	const chipDrag = useRef<number | null>(null);
	const dropChip = (to: number) => {
		const from = chipDrag.current;
		chipDrag.current = null;
		if (from === null || from === to) return;
		const next = [...apps];
		const [moved] = next.splice(from, 1);
		next.splice(to, 0, moved);
		setApps(next);
	};

	const save = () => {
		const trimmed = name.trim();
		if (!trimmed || apps.length === 0) return;
		if (editingId) {
			const edited: Mode = { id: editingId, name: trimmed, emoji, apps };
			setModes(modes.map((m) => (m.id === editingId ? edited : m)));
			// If it's the active mode, the context re-derives it by id, so the locked priority list
			// (and the backend push) reflect the edit automatically - no re-activate needed.
		} else {
			setModes([...modes, { id: Date.now().toString(), name: trimmed, emoji, apps }]);
		}
		setCreating(false);
		setEditingId(null);
	};

	const del = (id: string) => {
		if (activeMode?.id === id) onActivate(null);   // deleting the active mode turns it off
		setModes(modes.filter((m) => m.id !== id));
	};

	return (
		<div className="modes-card">
			<div className="modes-head">
				<span className="modes-label">{i18n.t("priorities.savedModes")}</span>
				<button
					className={`modes-new${creating ? " active" : ""}`}
					onClick={() => (creating ? setCreating(false) : openCreator())}
				>
					<Plus size={15} strokeWidth={2} /> {i18n.t("priorities.newMode")}
				</button>
			</div>

			{creating && (
				<div className="modes-creator">
					<input
						className="modes-name-input"
						autoFocus
						value={name}
						placeholder={i18n.t("priorities.modeName")}
						maxLength={24}
						onChange={(e) => setName(e.target.value)}
					/>

					<div className="modes-emoji-grid">
						{EMOJIS.map((e) => (
							<button
								key={e}
								className={`modes-emoji${emoji === e ? " selected" : ""}`}
								onClick={() => setEmoji(e)}
							>
								{e}
							</button>
						))}
					</div>

					{/* pick the mode's priorities */}
					<div className="modes-picker">
						<span className="modes-picker-label">
							{i18n.t("priorities.modePriorities", { count: MAX_APPS })}
						</span>

						<div className="modes-search-wrap">
							<div className="modes-search-pill">
								<Search size={15} className="modes-search-icon" />
								<input
									className="modes-search-input"
									value={pickQuery}
									disabled={apps.length >= MAX_APPS}
									placeholder={
										apps.length >= MAX_APPS
											? i18n.t("priorities.maxReached")
											: i18n.t("priorities.searchApps")
									}
									onChange={(e) => setPickQuery(e.target.value)}
								/>
								{loadingHistory && <LoaderCircle size={14} className="process-search-spinner" />}
							</div>

							{pickQuery.trim() !== "" && (
								<ul className="modes-results">
									{pickMatches.length === 0 ? (
										<li className="modes-results-empty">
											{i18n.t("priorities.noMatch", { query: pickQuery.trim() })}
										</li>
									) : (
										pickMatches.map((m) => (
											<li
												key={m.name}
												className="modes-result"
												onMouseDown={() => addApp(m)}
											>
												<span className="modes-result-name">{m.name}</span>
												<span className="modes-result-pid">
													{m.active ? `pid ${m.pid}` : i18n.t("priorities.previouslySeen")}
												</span>
											</li>
										))
									)}
								</ul>
							)}
						</div>
						<span className="process-search-help">{i18n.t("priorities.searchHistoryNote")}</span>

						{apps.length > 0 && (
							<ul className="modes-chips">
								{apps.map((a, i) => (
									<li
										className="modes-chip"
										key={a.name}
										draggable
										onDragStart={(e) => {
											chipDrag.current = i;
											e.dataTransfer.effectAllowed = "move";
											e.dataTransfer.setData("text/plain", String(i)); // required for drag to start in some webviews
										}}
										onDragOver={(e) => e.preventDefault()}
										onDrop={() => dropChip(i)}
										onDragEnd={() => (chipDrag.current = null)}
									>
										<span className={`modes-chip-rank ${MEDAL[i]}`}>
											{i + 1}
										</span>
										<span className="modes-chip-name">{a.name}</span>
										<button
											className="modes-chip-x"
											onClick={() => removeApp(i)}
											aria-label={`Remove ${a.name}`}
										>
											<X size={12} />
										</button>
									</li>
								))}
							</ul>
						)}
					</div>

					<div className="modes-creator-actions">
						<button className="modes-btn ghost" onClick={() => setCreating(false)}>
							{i18n.t("priorities.cancel")}
						</button>
						<button
							className="modes-btn save"
							onClick={save}
							disabled={!name.trim() || apps.length === 0}
						>
							<Check size={14} strokeWidth={2.4} />
							{editingId ? i18n.t("priorities.updateMode") : i18n.t("priorities.saveMode")}
						</button>
					</div>
					{apps.length === 0 && (
						<span className="modes-empty-warning">{i18n.t("priorities.modeNeedsProcess")}</span>
					)}
				</div>
			)}

			<div className="modes-strip">
				{/* Off — always present, deactivates any mode. Whole tile is clickable. */}
				<div
					className={`mode-tile off${activeMode === null ? " active" : ""}`}
					onClick={() => onActivate(null)}
				>
					<span className="mode-emoji">✋</span>
					<span className="mode-name">{i18n.t("priorities.manual")}</span>
					<span className="mode-apps">{i18n.t("priorities.manualDescription")}</span>
					<span className={`mode-status ${activeMode === null ? "active" : "switch"}`}>
						{activeMode === null ? i18n.t("priorities.activeNow") : i18n.t("priorities.switchTo")}
					</span>
				</div>

				{modes.map((m) => {
					const isActive = activeMode?.id === m.id;
					return (
						<div
							className={`mode-tile${isActive ? " active" : ""}`}
							key={m.id}
							onClick={() => onActivate(m)}
						>
							<div className="mode-actions">
								<button
									className="mode-action edit"
									onClick={(e) => {
										e.stopPropagation(); // don't activate when editing
										openEditor(m);
									}}
									aria-label={`Edit ${m.name}`}
								>
									<Pencil size={12} />
								</button>
								<button
									className="mode-action del"
									onClick={(e) => {
										e.stopPropagation(); // don't activate when deleting
										del(m.id);
									}}
									aria-label={`Delete ${m.name}`}
								>
									<X size={13} />
								</button>
							</div>
							<span className="mode-emoji">{m.emoji}</span>
							<span className="mode-name">{m.name}</span>
							<span className="mode-apps">
								{m.apps.length ? m.apps.map((a) => a.name).join(", ") : i18n.t("priorities.noApps")}
							</span>
							<span className={`mode-status ${isActive ? "active" : "switch"}`}>
								{isActive ? i18n.t("priorities.activeNow") : i18n.t("priorities.switchTo")}
							</span>
						</div>
					);
				})}
			</div>
		</div>
	);
}
