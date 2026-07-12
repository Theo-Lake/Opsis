import { useState, useEffect, useRef } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
	Database,
	Bell,
	BrainCog,
	Minimize2,
	Rocket,
	AlertTriangle,
	AlarmClock,
	ShieldAlert,
	Mail,
	Crown,
	LogIn,
	Skull,
	Trash2,
	Archive,
	Sparkles,
	Languages,
	GraduationCap,
	RotateCcw,
	HelpCircle,
} from "lucide-react";
import AppLayout from "../../../components/layout/appLayout/AppLayout";
import Toggle from "../../../components/general/toggle/Toggle";
import SettingCard from "../../../components/general/settingCard/SettingCard";
import Select from "../../../components/general/select/Select";
import ConfirmDialog from "../../../components/general/confirmDialog/ConfirmDialog";
import { useArgusSettings, useRetrainSchedule } from "../../../hooks/useArgus";
import "./settings.css";

const SETTINGS_KEY = "opsis-settings";

// "3d 4h" / "5h 12m" / "8m" / "due now" - coarse countdown to the next scheduled retrain.
function formatCountdown(ms: number): string {
	if (ms <= 0) return "due now";
	const totalMin = Math.floor(ms / 60000);
	const d = Math.floor(totalMin / 1440);
	const h = Math.floor((totalMin % 1440) / 60);
	const m = totalMin % 60;
	if (d > 0) return `${d}d ${h}h`;
	if (h > 0) return `${h}h ${m}m`;
	return `${m}m`;
}

// TODO: replace with the real signed-in account once auth is wired up.
const ACCOUNT_EMAIL = "theoLake@Opsis.com";
const LICENSE_PLAN = "Free";

export default function Settings() {
	// safeMode lives in useArgusSettings - the hook owns state + localStorage + backend sync.
	const { safeMode, setSafeMode } = useArgusSettings();

	const [startup, setStartup] = useState(true);
	const [retention, setRetention] = useState("30");
	const [showDelete, setShowDelete] = useState(false);
	const [showOptimize, setShowOptimize] = useState(false);
	const [showEmail, setShowEmail] = useState(false);
	const [language, setLanguage] = useState("en");
	const [retrainDays, setRetrainDays] = useState(4);
	const [nowTs, setNowTs] = useState(Date.now());
	// Retrain schedule owned by the backend scheduler (interval + last/next retrain).
	const { schedule, setRetrainDays: pushRetrainDays } = useRetrainSchedule();
	const adoptedInterval = useRef(false); // adopt the persisted interval once, on first load
	const [riskAlerts, setRiskAlerts] = useState(true);
	const [argusNotifs, setArgusNotifs] = useState(true); //TODO add set argus notifications
	// UI-only for now - the backend doesn't consume these two yet (see TODO).
	const [allowKill, setAllowKill] = useState(false);
	const [watchdogOn, setWatchdogOn] = useState(true);
	const [watchdogMins, setWatchdogMins] = useState(10);
	const [minimiseToTray, setMinimiseToTray] = useState(false);

	// Load persisted settings on mount. Read-only — this effect never writes,
	// so it can't clobber saved values the way a state-watching save effect would.
	useEffect(() => {
		try {
			const raw = localStorage.getItem(SETTINGS_KEY);
			if (!raw) return;
			const s = JSON.parse(raw);
			if (s.startup !== undefined) setStartup(s.startup);
			if (s.retention !== undefined) setRetention(s.retention);
			if (s.language !== undefined) setLanguage(s.language);
			if (s.retrainDays !== undefined) setRetrainDays(s.retrainDays);
			if (s.riskAlerts !== undefined) setRiskAlerts(s.riskAlerts);
			if (s.argusNotifs !== undefined) setArgusNotifs(s.argusNotifs);
			if (s.allowKill !== undefined) setAllowKill(s.allowKill);
			if (s.watchdogOn !== undefined) setWatchdogOn(s.watchdogOn);
			if (s.watchdogMins !== undefined) setWatchdogMins(s.watchdogMins);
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

	// Adopt the backend's persisted interval once (so a restart shows the real saved value);
	// after that the local stepper leads and pushes changes down.
	useEffect(() => {
		if (schedule && !adoptedInterval.current) {
			adoptedInterval.current = true;
			setRetrainDays(schedule.intervalDays);
		}
	}, [schedule]);

	// Live tick for the countdown (coarse d/h/m display, so 20s is plenty).
	useEffect(() => {
		const id = setInterval(() => setNowTs(Date.now()), 20000);
		return () => clearInterval(id);
	}, []);

	// Countdown from the backend's nextRetrainAt - resets on screen when a real retrain runs.
	const retrainCountdown = schedule
		? formatCountdown(new Date(schedule.nextRetrainAt).getTime() - nowTs)
		: "—";

	const setStart = (v: boolean) => {
		setStartup(v);
		persist({ startup: v });
	};
	const setRet = (v: string) => {
		setRetention(v);
		persist({ retention: v });
	};
	const handleDeleteDb = () => {
		setShowDelete(false);
		// TODO(logic): wipe the telemetry DB on the backend (and optionally reset the Argus model).
		//   e.g. fetch("http://localhost:5000/api/db/reset", { method: "POST" }).catch(() => {});
	};

	const handleOptimizeDb = () => {
		setShowOptimize(false);
		// TODO(logic): trigger backend DB optimization - roll up old raw telemetry into daily
		//   summaries + VACUUM, keeping the important rows. e.g. POST /api/db/optimize.
	};

	const setLang = (v: string) => {
		setLanguage(v);
		persist({ language: v });
		// TODO(logic): switch the app locale (i18n) - nothing consumes `language` yet.
	};

	const handleReplayTutorial = () => {
		// TODO(logic): restart the onboarding tour (no tutorial system yet). Likely clear the
		//   "seen" flag and route to Overview, e.g.
		//   localStorage.removeItem("opsis-tutorial-done"); navigate("/overview");
	};
	const setRisk = (v: boolean) => {
		setRiskAlerts(v);
		persist({ riskAlerts: v });
	};
	const setRetrain = (v: number) => {
		const days = Math.min(30, Math.max(1, Math.round(v) || 1));
		setRetrainDays(days);
		persist({ retrainDays: days });
		pushRetrainDays(days); // hand the interval to the backend scheduler
	};
	const setArgusN = (v: boolean) => {
		setArgusNotifs(v);
		persist({ argusNotifs: v });
	};
	const setKill = (v: boolean) => {
		setAllowKill(v);
		persist({ allowKill: v });
	};
	const setWatchdog = (v: boolean) => {
		setWatchdogOn(v);
		persist({ watchdogOn: v });
	};
	const setWatchdogM = (v: number) => {
		const mins = Math.min(60, Math.max(1, Math.round(v) || 1));
		setWatchdogMins(mins);
		persist({ watchdogMins: mins });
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
								changes to process priorities or hardware
								settings — all optimisations require your
								approval.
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
								onChange={() => setSafeMode(!safeMode)}
							/>
						}
					/>

					<SettingCard
						className={`settings-card-kill${allowKill ? " kill-active" : ""}`}
						icon={<ShieldAlert size={16} strokeWidth={1.8} />}
						title="Allow Argus to kill processes"
						description={
							<>
								Lets Argus terminate high-risk, misbehaving
								processes —{" "}
								<strong className="settings-forced-note">
									it always asks for your approval first.
								</strong>{" "}
								When off, Argus can only slow down or pause
								them.
								{/* TODO: backend doesn't read this yet - wire to PolicyEngine kill branch */}
							</>
						}
						control={
							<Toggle
								on={allowKill}
								onChange={() => setKill(!allowKill)}
							/>
						}
					/>

					<SettingCard
						icon={<BrainCog size={16} strokeWidth={1.8} />}
						title="Argus retrain"
						description="How often Argus retrains itself on fresh data"
						control={
							<div className="settings-retrain-col">
								<div className="settings-retrain-meta">
									<span className="settings-retrain-next">
										<AlarmClock size={11} strokeWidth={2} />
										next in {retrainCountdown}
									</span>
									<button
										className={`settings-recommend-pill${retrainDays === 4 ? " met" : ""}`}
										onClick={() => setRetrain(4)}
										disabled={retrainDays === 4}
									>
										{retrainDays === 4
											? "✓ recommended"
											: "recommended"}
									</button>
								</div>
								<div className="settings-stepper">
									<button
										className="settings-stepper-btn"
										onClick={() =>
											setRetrain(retrainDays - 1)
										}
										disabled={retrainDays <= 1}
									>
										−
									</button>
									<input
										className="settings-stepper-value"
										type="number"
										min={1}
										max={30}
										value={retrainDays}
										onChange={(e) =>
											setRetrain(Number(e.target.value))
										}
									/>
									<span className="settings-stepper-unit">
										days
									</span>
									<button
										className="settings-stepper-btn"
										onClick={() =>
											setRetrain(retrainDays + 1)
										}
										disabled={retrainDays >= 30}
									>
										+
									</button>
								</div>
							</div>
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
							<Select
								value={retention}
								onChange={setRet}
								options={[
									{ value: "7", label: "7 days" },
									{ value: "30", label: "30 days" },
									{ value: "90", label: "90 days" },
									{ value: "365", label: "1 year" },
									{ value: "inf", label: "Infinite" },
								]}
							/>
						}
					/>

					<SettingCard
						className="settings-card-optimize"
						iconClassName="optimize-icon"
						icon={<Archive size={16} strokeWidth={1.8} />}
						title="Optimize database size"
						description={
							<>
								Compacts the database by rolling up old,
								detailed telemetry into daily summaries —
								keeping the{" "}
								<span className="settings-optimize-note">
									important rows (most-used apps, trends,
									Argus's history)
								</span>{" "}
								while reclaiming disk space. Recent detail is
								untouched.
							</>
						}
						control={
							<button
								className="settings-optimize-btn"
								onClick={() => setShowOptimize(true)}
							>
								<Sparkles size={14} strokeWidth={1.8} />
								Optimize
							</button>
						}
					/>

					<SettingCard
						className="settings-card-danger"
						iconClassName="danger-icon"
						icon={<Skull size={16} strokeWidth={1.8} />}
						title="Reset database"
						description={
							<>
								Permanently erases all stored telemetry.{" "}
								<span className="settings-danger-note">
									This also wipes Argus's training data and
									baseline — the model will cold-start and
									re-learn from scratch.
								</span>{" "}
								Your settings and modes are kept. This cannot be
								undone.
							</>
						}
						control={
							<button
								className="settings-delete-btn"
								onClick={() => setShowDelete(true)}
							>
								<Trash2 size={14} strokeWidth={1.8} />
								Delete
							</button>
						}
					/>
				</section>

				<section className="settings-section">
					<span className="settings-section-label">INTERFACE</span>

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

					<SettingCard
						icon={<Bell size={16} strokeWidth={1.8} />}
						title="Risk score alerts"
						description="Notify when a process exceeds a score of 90"
						control={
							<Toggle
								on={riskAlerts}
								onChange={() => setRisk(!riskAlerts)}
							/>
						}
					/>

					<SettingCard
						icon={
							<>
								<BrainCog size={14} strokeWidth={1.8} />
								<Bell size={12} strokeWidth={1.8} />
							</>
						}
						title="Argus notifications" //TODO have notifications when argus does something.
						description={
							<>
								Notify when Argus has recommendations or commits
								auto-actions.
								{safeMode && !argusNotifs && (
									<span className="settings-forced-note">
										{" "}
										Safe Mode relies on these to ask for
										your approval.
									</span>
								)}
							</>
						}
						control={
							<div className="settings-retrain">
								{safeMode && !argusNotifs && (
									<button
										className="settings-recommend"
										onClick={() => setArgusN(true)}
									>
										recommended with Safe Mode
									</button>
								)}
								<Toggle
									on={argusNotifs}
									onChange={() => setArgusN(!argusNotifs)}
								/>
							</div>
						}
					/>

					<SettingCard
						icon={<AlarmClock size={16} strokeWidth={1.8} />}
						title="Suspended process watchdog"
						description="Notify when a process has been paused by Argus for longer than this"
						control={
							<div className="settings-retrain">
								<Toggle
									on={watchdogOn}
									onChange={() => setWatchdog(!watchdogOn)}
								/>
								{watchdogOn && (
									<div className="settings-stepper">
										<button
											className="settings-stepper-btn"
											onClick={() =>
												setWatchdogM(watchdogMins - 1)
											}
											disabled={watchdogMins <= 1}
										>
											−
										</button>
										<input
											className="settings-stepper-value"
											type="number"
											min={1}
											max={60}
											value={watchdogMins}
											onChange={(e) =>
												setWatchdogM(
													Number(e.target.value),
												)
											}
										/>
										<span className="settings-stepper-unit">
											min
										</span>
										<button
											className="settings-stepper-btn"
											onClick={() =>
												setWatchdogM(watchdogMins + 1)
											}
											disabled={watchdogMins >= 60}
										>
											+
										</button>
									</div>
								)}
							</div>
						}
					/>
				</section>

				<section className="settings-section">
					<span className="settings-section-label">SUPPORT</span>

					<SettingCard
						icon={<HelpCircle size={16} strokeWidth={1.8} />}
						title="Help Me"
						description="Report issues and share feedback here."
						control={
							<button
								className="settings-help-btn"
								onClick={() => setShowEmail((s) => !s)}
								aria-label="Show contact email"
							>
								<HelpCircle size={18} strokeWidth={2} />
							</button>
						}
						footer={
							showEmail ? (
								<a
									className="settings-help-email"
									href="mailto:theolake2422@gmail.com"
								>
									<Mail size={14} strokeWidth={1.8} />
									theolake2422@gmail.com
								</a>
							) : undefined
						}
					/>

					<SettingCard
						icon={<GraduationCap size={16} strokeWidth={1.8} />}
						title="Replay tutorial"
						description="Walk through the Opsis onboarding tour again"
						control={
							<button
								className="settings-replay-btn"
								onClick={handleReplayTutorial}
							>
								<RotateCcw size={14} strokeWidth={1.8} />
								Replay Tutorial
							</button>
						}
					/>
				</section>

				<section className="settings-section">
					<span className="settings-section-label">LANGUAGE</span>

					<SettingCard
						icon={<Languages size={16} strokeWidth={1.8} />}
						title="Language"
						description="Display language for the Opsis interface"
						control={
							<Select
								value={language}
								onChange={setLang}
								options={[
									{ value: "en", label: "English" },
									{
										value: "pt-BR",
										label: "Português (Brasil)",
									},
								]}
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

			{showDelete && (
				<ConfirmDialog
					tone="danger"
					icon={
						<Skull
							size={16}
							className="cd-warn-icon cd-warn-icon-danger"
						/>
					}
					title="Delete the database?"
					message={
						<>
							This permanently erases{" "}
							<strong>all stored telemetry</strong>. It also wipes{" "}
							<strong>Argus's training data and baseline</strong>{" "}
							— the model will cold-start and have to re-learn
							your system from scratch, and the with/without
							efficiency history resets. Your settings and modes
							are kept. <strong>This cannot be undone.</strong>
						</>
					}
					confirmLabel="Delete everything"
					onConfirm={handleDeleteDb}
					onCancel={() => setShowDelete(false)}
				/>
			)}

			{showOptimize && (
				<ConfirmDialog
					tone="warning"
					title="Optimize database size?"
					message={
						<>
							This rolls up old, detailed{" "}
							<strong>per-tick</strong> telemetry into{" "}
							<strong>daily summaries</strong> (averages, peaks,
							per-app totals) and reclaims the freed space. Recent
							detail is untouched.
							<br />
							<br />
							<strong style={{ color: "#f59e0b" }}>
								It does slightly hinder Argus and Opsis
							</strong>{" "}
							— there's less granular history to learn from and to
							chart — but only a little: the rollups keep the
							patterns that actually matter (per-app baselines,
							trends and Argus's history), and Argus mainly trains
							on recent detailed data, which this leaves alone.{" "}
							<strong>
								The summarized per-tick detail can't be
								restored.
							</strong>
						</>
					}
					confirmLabel="Optimize"
					onConfirm={handleOptimizeDb}
					onCancel={() => setShowOptimize(false)}
				/>
			)}
		</AppLayout>
	);
}
