import { useState, useEffect, type ReactNode } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
	Database,
	Clock,
	Bell,
	Minimize2,
	Rocket,
	AlertTriangle,
	Mail,
	Crown,
	LogIn,
} from "lucide-react";
import AppLayout from "../../../components/appLayout/AppLayout";
import "./settings.css";

function Toggle({ on, onChange }: { on: boolean; onChange: () => void }) {
	return (
		<button
			className={`settings-toggle${on ? " on" : ""}`}
			onClick={onChange}
		>
			<span className="settings-toggle-thumb" />
			<span className="settings-toggle-text">{on ? "On" : "Off"}</span>
		</button>
	);
}

interface SettingCardProps {
	icon: ReactNode;
	title: string;
	description: ReactNode;
	control?: ReactNode; // trailing element (toggle, select, badge…)
	footer?: ReactNode; // optional block below the row → stacked layout
	className?: string; // extra card classes (e.g. safe-mode styling)
	iconClassName?: string; // extra icon classes (safe-icon, license-icon)
}

function SettingCard({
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

const SETTINGS_KEY = "opsis-settings";

// TODO: replace with the real signed-in account once auth is wired up.
const ACCOUNT_EMAIL = "scarton.nathalia@gmail.com";
const LICENSE_PLAN = "Free";

export default function Settings() {
	const [safeMode, setSafeMode] = useState(false);
	const [startup, setStartup] = useState(true);
	const [retention, setRetention] = useState("30");
	const [polling, setPolling] = useState("1s");
	const [riskAlerts, setRiskAlerts] = useState(true);
	const [minimiseToTray, setMinimiseToTray] = useState(false);

	// Load persisted settings on mount. Read-only — this effect never writes,
	// so it can't clobber saved values the way a state-watching save effect would.
	useEffect(() => {
		try {
			const raw = localStorage.getItem(SETTINGS_KEY);
			if (!raw) return;
			const s = JSON.parse(raw);
			if (s.safeMode !== undefined) setSafeMode(s.safeMode);
			if (s.startup !== undefined) setStartup(s.startup);
			if (s.retention !== undefined) setRetention(s.retention);
			if (s.polling !== undefined) setPolling(s.polling);
			if (s.riskAlerts !== undefined) setRiskAlerts(s.riskAlerts);
			if (s.minimiseToTray !== undefined)
				setMinimiseToTray(s.minimiseToTray);
		} catch {}
	}, []);

	// Merge one field into the saved blob. Only ever called from user actions,
	// so it can never run with stale default values on mount.
	const persist = (patch: Record<string, unknown>) => {
		try {
			const raw = localStorage.getItem(SETTINGS_KEY);
			const current = raw ? JSON.parse(raw) : {};
			localStorage.setItem(
				SETTINGS_KEY,
				JSON.stringify({ ...current, ...patch }),
			);
		} catch {}
	};

	const setSafe = (v: boolean) => {
		setSafeMode(v);
		persist({ safeMode: v });
	};
	const setStart = (v: boolean) => {
		setStartup(v);
		persist({ startup: v });
	};
	const setRet = (v: string) => {
		setRetention(v);
		persist({ retention: v });
	};
	const setPoll = (v: string) => {
		setPolling(v);
		persist({ polling: v });
	};
	const setRisk = (v: boolean) => {
		setRiskAlerts(v);
		persist({ riskAlerts: v });
	};

	const handleMinimiseToTray = (enabled: boolean) => {
		setMinimiseToTray(enabled);
		persist({ minimiseToTray: enabled });
		invoke("set_minimise_to_tray", { enabled }).catch(console.error);
	};

	return (
		<AppLayout title="Settings">
			<div className="settings-page">
				<section className="settings-section">
					<span className="settings-section-label">
						MONITORING ENGINE
					</span>

					<SettingCard
						className={`settings-card-safe${!safeMode ? " safe-active" : ""}`}
						iconClassName="safe-icon"
						icon={<AlertTriangle size={16} strokeWidth={1.8} />}
						title="Safe Mode"
						description={
							<>
								When enabled, Opsis will not make automatic
								changes to process priorities or hardware settings
								— all optimisations require your approval.
								{!safeMode && (
									<span className="safe-mode-warning">
										{" "}
										Opsis is actively managing your system.
									</span>
								)}
							</>
						}
						control={
							<Toggle
								on={safeMode}
								onChange={() => setSafe(!safeMode)}
							/>
						}
					/>

					<SettingCard
						icon={<Rocket size={16} strokeWidth={1.8} />}
						title="Start Opsis automatically on Windows startup"
						description="Registers a startup entry via the Windows registry"
						control={
							<Toggle
								on={startup}
								onChange={() => setStart(!startup)}
							/>
						}
					/>
				</section>

				<section className="settings-section">
					<span className="settings-section-label">
						DATA & STORAGE
					</span>

					<SettingCard
						icon={<Database size={16} strokeWidth={1.8} />}
						title="Telemetry retention"
						description="How long historical data is kept on disk"
						control={
							<select
								className="settings-select"
								value={retention}
								onChange={(e) => setRet(e.target.value)}
							>
								<option value="7">7 days</option>
								<option value="30">30 days</option>
								<option value="90">90 days</option>
								<option value="365">1 year</option>
							</select>
						}
					/>

					<SettingCard
						icon={<Clock size={16} strokeWidth={1.8} />}
						title="Polling interval"
						description="How frequently the engine reads system metrics"
						control={
							<div className="settings-btn-group">
								{["500ms", "1s", "2s"].map((v) => (
									<button
										key={v}
										className={`settings-btn-option${polling === v ? " active" : ""}`}
										onClick={() => setPoll(v)}
									>
										{v}
									</button>
								))}
							</div>
						}
					/>
				</section>

				<section className="settings-section">
					<span className="settings-section-label">INTERFACE</span>

					<SettingCard
						icon={<Bell size={16} strokeWidth={1.8} />}
						title="Risk score alerts"
						description="Notify when a process exceeds score 70"
						control={
							<Toggle
								on={riskAlerts}
								onChange={() => setRisk(!riskAlerts)}
							/>
						}
					/>

					<SettingCard
						icon={<Minimize2 size={16} strokeWidth={1.8} />}
						title="Minimise to system tray on close"
						description="Keeps the engine running in the background"
						control={
							<Toggle
								on={minimiseToTray}
								onChange={() =>
									handleMinimiseToTray(!minimiseToTray)
								}
							/>
						}
					/>
				</section>

				<section className="settings-section">
					<span className="settings-section-label">
						ACCOUNT & LICENSE
					</span>

					<SettingCard
						icon={<Mail size={16} strokeWidth={1.8} />}
						title="Opsis Account"
						description={
							<>
								Connected as{" "}
								<span className="settings-account-email">
									{ACCOUNT_EMAIL}
								</span>
							</>
						}
						footer={
							<button className="settings-login-btn">
								<LogIn size={15} strokeWidth={1.8} />
								Log in
							</button>
						}
					/>

					<SettingCard
						iconClassName="license-icon"
						icon={<Crown size={16} strokeWidth={1.8} />}
						title="Subscription"
						description="Your current Opsis plan"
						control={
							<span className="settings-license-badge">
								{LICENSE_PLAN}
							</span>
						}
					/>
				</section>
			</div>
		</AppLayout>
	);
}
