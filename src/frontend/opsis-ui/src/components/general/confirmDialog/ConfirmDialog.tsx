import { AlertTriangle } from "lucide-react";
import { type ReactNode } from "react";
import "./ConfirmDialog.css";

interface ConfirmDialogProps {
	title: string;
	message: ReactNode;
	confirmLabel: string;
	tone?: "danger" | "warning";
	icon?: ReactNode; // overrides the default AlertTriangle (caller styles it)
	onConfirm: () => void;
	onCancel: () => void;
}

export default function ConfirmDialog({
	title,
	message,
	confirmLabel,
	tone,
	icon,
	onConfirm,
	onCancel,
}: ConfirmDialogProps) {
	return (
		<div className="cd-overlay" onClick={onCancel}>
			<div className={`cd-card${tone ? ` cd-card-${tone}` : ""}`} onClick={(e) => e.stopPropagation()}>
				<div className="cd-title">
					{icon ??
						(tone && (
							<AlertTriangle
								size={16}
								className={`cd-warn-icon cd-warn-icon-${tone}`}
							/>
						))}
					{title}
				</div>
				<div className="cd-message">{message}</div>
				<div className="cd-actions">
					<button className="cd-btn cd-btn-cancel" onClick={onCancel}>
						Cancel
					</button>
					<button
						className={`cd-btn${tone ? ` cd-btn-${tone}` : " cd-btn-confirm"}`}
						onClick={onConfirm}
					>
						{confirmLabel}
					</button>
				</div>
			</div>
		</div>
	);
}
