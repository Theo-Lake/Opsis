import "./Toggle.css";

interface ToggleProps {
	on: boolean;
	onChange: () => void;
	disabled?: boolean; // locked by another setting (e.g. forced on by Safe Mode)
	variant?: "warn"; // amber on-state for elevated-permission settings (e.g. allow kill)
}

export default function Toggle({ on, onChange, disabled, variant }: ToggleProps) {
	return (
		<button
			className={`settings-toggle${on ? " on" : ""}${variant ? ` ${variant}` : ""}`}
			onClick={onChange}
			disabled={disabled}
		>
			<span className="settings-toggle-thumb" />
			<span className="settings-toggle-text">{on ? "On" : "Off"}</span>
		</button>
	);
}
