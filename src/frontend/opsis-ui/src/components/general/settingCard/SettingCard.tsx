import { type ReactNode } from "react";
import "./SettingCard.css";

interface SettingCardProps {
	icon: ReactNode;
	title: string;
	description: ReactNode;
	control?: ReactNode; // trailing element (toggle, select, badge…)
	footer?: ReactNode; // optional block below the row → stacked layout
	className?: string; // extra card classes (e.g. safe-mode styling)
	iconClassName?: string; // extra icon classes (safe-icon, license-icon)
}

export default function SettingCard({
	icon,
	title,
	description,
	control,
	footer,
	className,
	iconClassName,
}: SettingCardProps) {
	const head = (
		<>
			<div
				className={`settings-card-icon${iconClassName ? ` ${iconClassName}` : ""}`}
			>
				{icon}
			</div>
			<div className="settings-card-body">
				<span className="settings-card-title">{title}</span>
				<span className="settings-card-desc">{description}</span>
			</div>
			{control}
		</>
	);

	if (footer) {
		return (
			<div
				className={`settings-card settings-card-stacked${className ? ` ${className}` : ""}`}
			>
				<div className="settings-card-row">{head}</div>
				{footer}
			</div>
		);
	}

	return (
		<div className={`settings-card${className ? ` ${className}` : ""}`}>
			{head}
		</div>
	);
}
