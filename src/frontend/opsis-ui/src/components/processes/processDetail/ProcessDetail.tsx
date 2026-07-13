import { useEffect, useRef, useState } from "react";
import {
	X,
	Skull,
	Pause,
	Play,
	ArrowDown,
	RefreshCw,
	FolderOpen,
	Copy,
	Check,
	ShieldAlert,
} from "lucide-react";
import type { ProcessEntry } from "../../general/processTable/ProcessTable";
import "./ProcessDetail.css";
import i18n from "../../../i18n";
import { useProcessActions, type BackendPriority } from "../../../hooks/useProcess";
import ConfirmDialog from "../../general/confirmDialog/ConfirmDialog";

interface ProcessDetailProps {
	process: ProcessEntry;
	onClose: () => void;
}

const PRIORITY_OPTIONS: { value: BackendPriority; label: string }[] = [
	{ value: "Idle",        label: "Idle" },
	{ value: "BelowNormal", label: "Below Normal" },
	{ value: "Normal",      label: "Normal" },
	{ value: "AboveNormal", label: "Above Normal" },
	{ value: "High",        label: "High" },
	{ value: "RealTime",    label: "Real Time" },
];

function priorityLabel(label: string) {
	if (label === "Idle") return i18n.t("common.idle");
	if (label === "Below Normal") return i18n.t("monitor.processes.priorities.below");
	if (label === "Normal") return i18n.t("common.normal");
	if (label === "Above Normal") return i18n.t("monitor.processes.priorities.above");
	if (label === "High") return i18n.t("common.high");
	if (label === "Real Time") return i18n.t("monitor.processes.priorities.realtime");
	return label;
}

// Module-scoped so a pending priority change survives the detail popup being closed and reopened.
const pendingPriorityByPid = new Map<number, string>();
const pendingPriorityTimers = new Map<number, ReturnType<typeof setTimeout>>();

// Optimistic bridge for the ~1 tick between a Suspend/Resume click and telemetry reflecting it.
// Module-scoped so it survives the popup being closed and reopened within that window.
const suspendedPids = new Set<number>();

// Backend telemetry (p.isSuspended) is authoritative when present; the Set is only a fallback
// for the brief window before the next tick catches up, or if detection returned nothing.
function deriveSuspended(p: ProcessEntry): boolean {
	if (p.isSuspended === true)  { suspendedPids.add(p.pid);    return true; }
	if (p.isSuspended === false) { suspendedPids.delete(p.pid); return false; }
	return suspendedPids.has(p.pid);
}

function clearPendingPriority(pid: number) {
	pendingPriorityByPid.delete(pid);
	const timer = pendingPriorityTimers.get(pid);
	if (timer) clearTimeout(timer);
	pendingPriorityTimers.delete(pid);
}

function InfoRow({
	label,
	value,
	valueColor,
}: {
	label: string;
	value: string | number;
	valueColor?: string;
}) {
	return (
		<div className="pd-row">
			<span className="pd-row-label">{label}</span>
			<span
				className="pd-row-value"
				style={valueColor ? { color: valueColor } : undefined}
			>
				{value}
			</span>
		</div>
	);
}

export default function ProcessDetail({
	process: p,
	onClose,
}: ProcessDetailProps) {
	const { killProcess, suspendProcess, resumeProcess, setPriority, restorePriority, openLocation, copyPath } = useProcessActions();

	const [priorityMenuOpen, setPriorityMenuOpen] = useState(false);
	const priorityMenuRef = useRef<HTMLDivElement>(null);

	// Tracks the label we expect p.priority to become; cleared once telemetry catches up (or after a timeout fallback).
	// Backed by a module-level map so it survives this popup being closed and reopened.
	const [pendingPriority, setPendingPriority] = useState<string | null>(() => pendingPriorityByPid.get(p.pid) ?? null);

	useEffect(() => {
		setPendingPriority(pendingPriorityByPid.get(p.pid) ?? null);
	}, [p.pid]);

	useEffect(() => {
		if (pendingPriority && p.priority === pendingPriority) {
			clearPendingPriority(p.pid);
			setPendingPriority(null);
		}
	}, [p.priority, pendingPriority, p.pid]);

	const [isSuspended, setIsSuspended] = useState(() => deriveSuspended(p));
	useEffect(() => {
		setIsSuspended(deriveSuspended(p));
	}, [p.pid, p.isSuspended]);

	const [confirmAction, setConfirmAction] = useState<"kill" | "suspend" | null>(null);

	// Processes that are unsigned, parentless, or flagged suspicious are the ones most likely
	// to destabilize the OS if killed/suspended by mistake, so they get a stronger warning.
	const isHighRisk = !p.isSigned || p.parentPid === -1 || p.parentPid == null || p.isSuspicious || p.pid <= 4;

	const [pathCopied, setPathCopied] = useState(false);
	const copiedTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
	useEffect(() => {
		return () => {
			if (copiedTimeoutRef.current) clearTimeout(copiedTimeoutRef.current);
		};
	}, []);

	useEffect(() => {
		const onKey = (e: KeyboardEvent) => {
			if (e.key === "Escape") onClose();
		};
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, [onClose]);

	useEffect(() => {
		if (!priorityMenuOpen) return;
		const onClickOutside = (e: MouseEvent) => {
			if (priorityMenuRef.current && !priorityMenuRef.current.contains(e.target as Node)) {
				setPriorityMenuOpen(false);
			}
		};
		window.addEventListener("mousedown", onClickOutside);
		return () => window.removeEventListener("mousedown", onClickOutside);
	}, [priorityMenuOpen]);

	const nameColor = p.isSuspicious ? "#ef4444" : "rgba(255,255,255,0.9)";
	const signedColor = p.isSigned ? "#22c55e" : "#ef4444";
	const suspiciousColor = p.isSuspicious ? "#ef4444" : "#22c55e";

	return (
		<>
		<div className="pd-overlay" onClick={onClose}>
			<div className="pd-card" onClick={(e) => e.stopPropagation()}>
				<button className="pd-close" onClick={onClose}>
					<X size={14} />
				</button>

				{/* Header */}
				<div className="pd-header">
					<div className="pd-title">
						{p.isSuspicious && (
							<ShieldAlert size={16} color="#ef4444" />
						)}
						<span style={{ color: nameColor }}>{p.name}</span>
						<span className="pd-title-tag">{i18n.t("monitor.processes.selected")}</span>
					</div>
					<div className="pd-subtitle">
						PID {p.pid}
						{p.parentName && (
							<>
								{" "}
								· {i18n.t("monitor.processes.parent")}:{" "}
								<span className="pd-parent">
									{p.parentName} ({p.parentPid})
								</span>
							</>
						)}
					</div>
				</div>

				{/* Info grid */}
				<div className="pd-grid">
					<div className="pd-section">
						<div className="pd-section-label">{i18n.t("monitor.processes.metrics")}</div>
						<InfoRow label={i18n.t("monitor.processes.cpuUsage")} value={`${p.cpu}%`} />
						<InfoRow label={i18n.t("monitor.processes.ramUsage")} value={p.ram} />
						<InfoRow label={i18n.t("monitor.processes.priority")} value={p.priority} />
					</div>
					<div className="pd-section">
						<div className="pd-section-label">{i18n.t("monitor.processes.identity")}</div>
						<InfoRow
							label={i18n.t("monitor.processes.signed")}
							value={p.isSigned ? i18n.t("monitor.processes.yes") : i18n.t("monitor.processes.no")}
							valueColor={signedColor}
						/>
						<InfoRow
							label={i18n.t("monitor.processes.parent")}
							value={p.parentName || "—"}
							valueColor="#7aa9ff"
						/>
						<InfoRow
							label={i18n.t("monitor.processes.parentPid")}
							value={p.parentPid ?? "—"}
						/>
					</div>
					<div className="pd-section">
						<div className="pd-section-label">{i18n.t("monitor.processes.status")}</div>
						<InfoRow
							label={i18n.t("monitor.processes.suspicious")}
							value={p.isSuspicious ? i18n.t("monitor.processes.yes") : i18n.t("monitor.processes.no")}
							valueColor={suspiciousColor}
						/>
						<InfoRow
							label={i18n.t("monitor.processes.suspended")}
							value={isSuspended ? i18n.t("monitor.processes.yes") : i18n.t("monitor.processes.no")}
							valueColor={isSuspended ? "#f59e0b" : "#22c55e"}
						/>
						<InfoRow
							label={i18n.t("monitor.processes.gpuUsage")}
							value={`${p.gpuUsage ?? 0}%`}
						/>
					</div>
				</div>

				{/* Path */}
				{p.path && (
					<div className="pd-path" title={p.path}>
						{p.path}
					</div>
				)}

				{/* Actions */}
				<div className="pd-actions">
					<button
						className="pd-btn pd-btn-kill"
						onClick={() => setConfirmAction("kill")}
					>
						<Skull size={13} /> {i18n.t("monitor.processes.kill")}
					</button>
					{isSuspended ? (
						<button
							className="pd-btn pd-btn-success"
							onClick={() => {
								resumeProcess(p.pid);
								suspendedPids.delete(p.pid);
								setIsSuspended(false);
							}}
						>
							<Play size={13} /> {i18n.t("monitor.processes.resume")}
						</button>
					) : (
						<button
							className="pd-btn pd-btn-warn"
							onClick={() => setConfirmAction("suspend")}
						>
							<Pause size={13} /> {i18n.t("monitor.processes.suspend")}
						</button>
					)}
					<div className="pd-priority-dropdown" ref={priorityMenuRef}>
						<button
							className="pd-btn"
							disabled={pendingPriority !== null}
							onClick={() => setPriorityMenuOpen(o => !o)}
						>
							{pendingPriority !== null ? (
								<><span className="pd-spinner" /> {i18n.t("monitor.processes.settingPriority")}</>
							) : (
								<><ArrowDown size={13} /> {i18n.t("monitor.processes.setPriority")}</>
							)}
						</button>
						{priorityMenuOpen && (
							<div className="pd-priority-menu">
								{PRIORITY_OPTIONS.map(o => (
									<button
										key={o.value}
										className="pd-priority-menu-item"
										onClick={async () => {
											setPriorityMenuOpen(false);
											const pid = p.pid;
											pendingPriorityByPid.set(pid, o.label);
											setPendingPriority(o.label);
											const existing = pendingPriorityTimers.get(pid);
											if (existing) clearTimeout(existing);
											pendingPriorityTimers.set(pid, setTimeout(() => {
												clearPendingPriority(pid);
												setPendingPriority(null);
											}, 8000));
											try {
												await setPriority(pid, o.value);
											} catch {
												clearPendingPriority(pid);
												setPendingPriority(null);
											}
										}}
									>
									{priorityLabel(o.label)}
									</button>
								))}
							</div>
						)}
					</div>
					<button
						className="pd-btn pd-btn-success"
						onClick={() => restorePriority(p.pid)}
					>
						<RefreshCw size={13} /> {i18n.t("monitor.processes.restorePriority")}
					</button>
					<button
						className="pd-btn"
						onClick={() => openLocation(p.pid)}
					>
						<FolderOpen size={13} /> {i18n.t("monitor.processes.openLocation")}
					</button>
					<button
						className={`pd-btn${pathCopied ? " pd-btn-success" : ""}`}
						onClick={async () => {
							await copyPath(p.pid);
							setPathCopied(true);
							if (copiedTimeoutRef.current) clearTimeout(copiedTimeoutRef.current);
							copiedTimeoutRef.current = setTimeout(() => setPathCopied(false), 2000);
						}}
					>
						{pathCopied ? <Check size={13} /> : <Copy size={13} />}
						{pathCopied ? i18n.t("monitor.processes.copied") : i18n.t("monitor.processes.copyPath")}
					</button>
				</div>
			</div>
		</div>

		{confirmAction === "kill" && (
			<ConfirmDialog
				title={isHighRisk ? "Kill system/unsigned process?" : "Kill process?"}
				message={
					isHighRisk
						? `${p.name} (PID ${p.pid}) is unsigned, parentless, or flagged suspicious — killing it may destabilize the system or cause data loss.`
						: `Are you sure you want to end ${p.name} (PID ${p.pid})? Unsaved data in this process may be lost.`
				}
				confirmLabel="Kill process"
				tone="danger"
				onConfirm={() => {
					killProcess(p.pid);
						suspendedPids.delete(p.pid);
					setConfirmAction(null);
				}}
				onCancel={() => setConfirmAction(null)}
			/>
		)}

		{confirmAction === "suspend" && (
			<ConfirmDialog
				title={isHighRisk ? "Suspend system/unsigned process?" : "Suspend process?"}
				message={
					isHighRisk
						? `${p.name} (PID ${p.pid}) is unsigned, parentless, or flagged suspicious — suspending it may destabilize the system.`
						: `Are you sure you want to suspend ${p.name} (PID ${p.pid})?`
				}
				confirmLabel="Suspend"
				tone="warning"
				onConfirm={() => {
					suspendProcess(p.pid);
						suspendedPids.add(p.pid);
					setIsSuspended(true);
					setConfirmAction(null);
				}}
				onCancel={() => setConfirmAction(null)}
			/>
		)}
		</>
	);
}
