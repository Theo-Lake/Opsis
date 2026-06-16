import { useEffect } from "react";
import {
	X, Skull, Pause, ArrowDown, RefreshCw, FolderOpen, Copy, ShieldAlert,
} from "lucide-react";
import type { ProcessEntry } from "../processTable/ProcessTable";
import "./ProcessDetail.css";

interface ProcessDetailProps {
	process: ProcessEntry;
	onClose: () => void;
}

function InfoRow({ label, value, valueColor }: { label: string; value: string | number; valueColor?: string }) {
	return (
		<div className="pd-row">
			<span className="pd-row-label">{label}</span>
			<span className="pd-row-value" style={valueColor ? { color: valueColor } : undefined}>{value}</span>
		</div>
	);
}

export default function ProcessDetail({ process: p, onClose }: ProcessDetailProps) {
	useEffect(() => {
		const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, [onClose]);

	const nameColor = p.isSuspicious ? "#ef4444" : "rgba(255,255,255,0.9)";
	const signedColor = p.isSigned ? "#22c55e" : "#ef4444";
	const suspiciousColor = p.isSuspicious ? "#ef4444" : "#22c55e";

	return (
		<div className="pd-overlay" onClick={onClose}>
			<div className="pd-card" onClick={e => e.stopPropagation()}>

				<button className="pd-close" onClick={onClose}><X size={14} /></button>

				{/* Header */}
				<div className="pd-header">
					<div className="pd-title">
						{p.isSuspicious && <ShieldAlert size={16} color="#ef4444" />}
						<span style={{ color: nameColor }}>{p.name}</span>
						<span className="pd-title-tag">— selected</span>
					</div>
					<div className="pd-subtitle">
						PID {p.pid}
						{p.parentName && <> · parent: <span className="pd-parent">{p.parentName} ({p.parentPid})</span></>}
					</div>
				</div>

				{/* Info grid */}
				<div className="pd-grid">
					<div className="pd-section">
						<div className="pd-section-label">METRICS</div>
						<InfoRow label="CPU usage"  value={`${p.cpu}%`} />
						<InfoRow label="RAM usage"  value={p.ram} />
						<InfoRow label="Priority"   value={p.priority} />
					</div>
					<div className="pd-section">
						<div className="pd-section-label">IDENTITY</div>
						<InfoRow label="Signed"     value={p.isSigned ? "Yes" : "No"} valueColor={signedColor} />
						<InfoRow label="Parent"     value={p.parentName || "—"} valueColor="#7aa9ff" />
						<InfoRow label="Parent PID" value={p.parentPid ?? "—"} />
					</div>
					<div className="pd-section">
						<div className="pd-section-label">STATUS</div>
						<InfoRow label="Suspicious" value={p.isSuspicious ? "Yes" : "No"} valueColor={suspiciousColor} />
						<InfoRow label="Suspended"  value="No" />
						<InfoRow label="GPU usage"  value={`${p.gpuUsage ?? 0}%`} />
					</div>
				</div>

				{/* Path */}
				{p.path && (
					<div className="pd-path" title={p.path}>{p.path}</div>
				)}

				{/* Actions */}
				<div className="pd-actions">
					<button className="pd-btn pd-btn-kill" onClick={() => { /* TODO: invoke kill process */ }}>
						<Skull size={13} /> Kill process
					</button>
					<button className="pd-btn pd-btn-warn" onClick={() => { /* TODO: invoke suspend process */ }}>
						<Pause size={13} /> Suspend
					</button>
					<button className="pd-btn" onClick={() => { /* TODO: invoke lower priority */ }}>
						<ArrowDown size={13} /> Lower priority
					</button>
					<button className="pd-btn pd-btn-success" onClick={() => { /* TODO: invoke restore priority */ }}>
						<RefreshCw size={13} /> Restore priority
					</button>
					<button className="pd-btn" onClick={() => { /* TODO: open file location via shell */ }}>
						<FolderOpen size={13} /> Open location
					</button>
					<button className="pd-btn" onClick={() => { /* TODO: copy path to clipboard */ }}>
						<Copy size={13} /> Copy path
					</button>
				</div>

			</div>
		</div>
	);
}
