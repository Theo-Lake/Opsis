import { useState, useEffect, useRef } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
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
	Brain,
	ClockAlertIcon,
	Copy,
	Check,
} from "lucide-react";
import AppLayout from "../../../components/layout/appLayout/AppLayout";
import Toggle from "../../../components/general/toggle/Toggle";
import SettingCard from "../../../components/general/settingCard/SettingCard";
import Select from "../../../components/general/select/Select";
import ConfirmDialog from "../../../components/general/confirmDialog/ConfirmDialog";
import { useArgusSettings, useRetrainSchedule } from "../../../hooks/useArgus";
import { useDatabaseMaintenance } from "../../../hooks/useDatabase";
import { useTranslation } from "react-i18next";
import {
	connection,
	waitForTelemetryConnection,
} from "../../../hooks/useTelemetry";
import { resetTutorial } from "../../../utils/tutorialState";
import { useModes } from "../../../context/ModesContext";
import { copyAlphaTestReport } from "../../../hooks/useAlphaReport";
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
	const { t, i18n } = useTranslation();
	// safeMode lives in useArgusSettings - the hook owns state + localStorage + backend sync.
	const { safeMode, setSafeMode } = useArgusSettings();
	const { activeMode, priorities } = useModes();
	// Delete / Optimize DB backends + the optimizer's live status (queued -> running -> completed).
	const {
		optimization,
		optimizing,
		deleting,
		deleteDatabase,
		optimizeDatabase,
	} = useDatabaseMaintenance();

	const [startup, setStartup] = useState(false);
	const [argusStartup, setArgusStartup] = useState(false);
	const [showDelete, setShowDelete] = useState(false);
	const [showOptimize, setShowOptimize] = useState(false);
	const [pendingRetrainDays, setPendingRetrainDays] = useState<number | null>(null);
	const [showEmail, setShowEmail] = useState(false);
	const [language, setLanguage] = useState(
		i18n.resolvedLanguage === "pt-BR" ? "pt-BR" : "en",
	);
	const [retrainDays, setRetrainDays] = useState(4);
	const [nowTs, setNowTs] = useState(Date.now());
	// Retrain schedule owned by the backend scheduler (interval + last/next retrain).
	const { schedule, setRetrainDays: pushRetrainDays } = useRetrainSchedule();
	const adoptedInterval = useRef(false); // adopt the persisted interval once, on first load
	const [riskAlerts, setRiskAlerts] = useState(true);
	const [argusNotifs, setArgusNotifs] = useState(true); //TODO add set argus notifications
	// Notification grouping is frontend-only for now. Kill/watchdog settings sync to the backend.
	const [groupArgusNotifs, setGroupArgusNotifs] = useState(false);
	const [allowKill, setAllowKill] = useState(false);
	const [watchdogOn, setWatchdogOn] = useState(true);
	const [watchdogMins, setWatchdogMins] = useState(10);
	const [inactiveSuspendMins, setInactiveSuspendMins] = useState(10);
	const watchdogRevision = useRef(0);
	const inactiveSuspendRevision = useRef(0);
	const killRevision = useRef(0);
	const [minimiseToTray, setMinimiseToTray] = useState(false);
	const [alphaExportState, setAlphaExportState] = useState<
		"idle" | "copying" | "copied" | "error"
	>("idle");

	// Load persisted settings on mount. Read-only — this effect never writes,
	// so it can't clobber saved values the way a state-watching save effect would.
	useEffect(() => {
		let loadedWatchdogOn = true;
		let loadedWatchdogMins = 10;
		let loadedInactiveSuspendMins = 10;
		try {
			const raw = localStorage.getItem(SETTINGS_KEY);
			const s = raw ? JSON.parse(raw) : {};
			if (s.argusStartup !== undefined) setArgusStartup(s.argusStartup);
			if (s.language !== undefined) setLanguage(s.language);
			if (s.retrainDays !== undefined) setRetrainDays(s.retrainDays);
			if (s.riskAlerts !== undefined) setRiskAlerts(s.riskAlerts);
			if (s.argusNotifs !== undefined) setArgusNotifs(s.argusNotifs);
			if (s.groupArgusNotifs !== undefined) setGroupArgusNotifs(s.groupArgusNotifs);
			if (s.allowKill !== undefined) setAllowKill(s.allowKill);
			if (s.watchdogOn !== undefined)
				loadedWatchdogOn = Boolean(s.watchdogOn);
			if (s.watchdogMins !== undefined)
				loadedWatchdogMins = Math.min(
					60,
					Math.max(1, Math.round(s.watchdogMins) || 1),
				);
			if (s.inactiveSuspendMins !== undefined)
				loadedInactiveSuspendMins =
					s.inactiveSuspendMins < 1
						? 0
						: Math.min(120, Math.round(s.inactiveSuspendMins));
			setInactiveSuspendMins(loadedInactiveSuspendMins);
			setWatchdogOn(loadedWatchdogOn);
			setWatchdogMins(loadedWatchdogMins);
			if (s.minimiseToTray !== undefined)
				setMinimiseToTray(s.minimiseToTray);
		} catch {}
		pushWatchdog(loadedWatchdogOn, loadedWatchdogMins);
		pushInactiveSuspend(loadedInactiveSuspendMins);
		invoke<boolean>("is_autostart_enabled")
			.then(setStartup)
			.catch((error) => console.error("Could not query Windows autostart:", error));
	}, []);

	const pushWatchdog = (enabled: boolean, minutes: number) => {
		const revision = ++watchdogRevision.current;
		void waitForTelemetryConnection()
			.then(() => {
				// If the user changed a control while SignalR was connecting, send only the newest pair.
				if (revision !== watchdogRevision.current) return;
				return connection.invoke("SetWatchdog", enabled, minutes);
			})
			.catch(console.error);
	};

	const pushInactiveSuspend = (minutes: number) => {
		const revision = ++inactiveSuspendRevision.current;
		void waitForTelemetryConnection()
			.then(() => {
				if (revision !== inactiveSuspendRevision.current) return;
				return connection.invoke("SetInactiveSuspend", minutes);
			})
			.catch(console.error);
	};

	const pushKillPermission = (enabled: boolean) => {
		const revision = ++killRevision.current;
		void waitForTelemetryConnection()
			.then(() => {
				if (revision !== killRevision.current) return;
				return connection.invoke("SetArgusKillAllowed", enabled);
			})
			.catch(console.error);
	};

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

	// Tick every second so the control locks promptly at the five-minute boundary.
	useEffect(() => {
		const id = setInterval(() => setNowTs(Date.now()), 1000);
		return () => clearInterval(id);
	}, []);

	// Countdown from the backend's nextRetrainAt - resets on screen when a real retrain runs.
	const retrainCountdown = schedule
		? formatCountdown(new Date(schedule.nextRetrainAt).getTime() - nowTs)
		: "—";
	const retrainIntervalLocked = Boolean(schedule) && (
		schedule!.isRetraining ||
		schedule!.intervalLocked ||
		new Date(schedule!.nextRetrainAt).getTime() - nowTs < 5 * 60 * 1000
	);
	const retrainLockReason = schedule?.isRetraining
		? t("settings.retrain.lockedRetraining")
		: t("settings.retrain.lockedSoon");
	const retrainDaysRemaining = schedule
		? Math.max(0, new Date(schedule.nextRetrainAt).getTime() - nowTs)
		: 0;
	const minimumRetrainDays = schedule
		? Math.max(
				1,
				schedule.intervalDays -
					Math.floor(retrainDaysRemaining / (24 * 60 * 60 * 1000)),
			)
		: 1;

	const setStart = async (v: boolean) => {
		const previous = startup;
		setStartup(v);
		try {
			await invoke("set_autostart", { enabled: v });
		} catch (error) {
			setStartup(previous);
			console.error("Could not update Windows autostart:", error);
		}
	};
	const setArgusStart = (v: boolean) => {
		setArgusStartup(v);
		persist({ argusStartup: v });
	};
	const handleDeleteDb = async () => {
		setShowDelete(false);
		// Failures surface via the hook's `error` state; catch so the rejection isn't unhandled.
		try {
			await deleteDatabase();
		} catch {
			/* handled in-hook */
		}
	};

	const handleOptimizeDb = async () => {
		setShowOptimize(false);
		try {
			await optimizeDatabase();
		} catch {
			/* handled in-hook */
		}
	};

	const setLang = (v: string) => {
		setLanguage(v);
		persist({ language: v });
		void i18n.changeLanguage(v);
	};

	const handleReplayTutorial = () => {
		resetTutorial();
		window.dispatchEvent(new Event("opsis:start-tutorial"));
	};
	const setRisk = (v: boolean) => {
		setRiskAlerts(v);
		persist({ riskAlerts: v });
	};
	const applyRetrainDays = async (days: number) => {
		try {
			if (!(await pushRetrainDays(days))) return;
			setRetrainDays(days);
			persist({ retrainDays: days });
		} catch (error) {
			console.error("Could not update retrain interval:", error);
		}
	};
	const setRetrain = (v: number) => {
		if (retrainIntervalLocked) return;
		const days = Math.min(30, Math.max(minimumRetrainDays, Math.round(v) || 1));
		const proposedNextRetrain = schedule
			? new Date(schedule.nextRetrainAt).getTime() +
				(days - schedule.intervalDays) * 24 * 60 * 60 * 1000
			: Number.POSITIVE_INFINITY;
		if (
			days < retrainDays &&
			proposedNextRetrain - Date.now() <= 5 * 60 * 1000
		) {
			setPendingRetrainDays(days);
			return;
		}
		void applyRetrainDays(days);
	};
	const confirmRetrainDays = () => {
		const days = pendingRetrainDays;
		setPendingRetrainDays(null);
		if (days !== null) void applyRetrainDays(days);
	};
	const setArgusN = (v: boolean) => {
		setArgusNotifs(v);
		persist({ argusNotifs: v });
	};
	const setGroupArgusN = (v: boolean) => {
		setGroupArgusNotifs(v);
		persist({ groupArgusNotifs: v });
	};
	const setKill = (v: boolean) => {
		setAllowKill(v);
		persist({ allowKill: v });
		pushKillPermission(v);
	};
	const setWatchdog = (v: boolean) => {
		setWatchdogOn(v);
		persist({ watchdogOn: v });
		pushWatchdog(v, watchdogMins);
	};
	const setWatchdogM = (v: number) => {
		const mins = Math.min(60, Math.max(1, Math.round(v) || 1));
		setWatchdogMins(mins);
		persist({ watchdogMins: mins });
		pushWatchdog(watchdogOn, mins);
	};
	const setInactiveSuspend = (value: number) => {
		const minutes = !Number.isFinite(value) || value < 1
			? 0
			: Math.min(120, Math.round(value));
		setInactiveSuspendMins(minutes);
		persist({ inactiveSuspendMins: minutes });
		pushInactiveSuspend(minutes);
	};

	// The automatic unused-process rule only applies when the user has not expressed a workload
	// preference: Off — Manual must be selected and its priority list must be empty.
	const inactiveSuspendLocked = activeMode !== null || priorities.length > 0;
	const inactiveSuspendLockReason = activeMode
		? t("settings.inactiveSuspend.lockedMode", { mode: activeMode.name })
		: t("settings.inactiveSuspend.lockedPriorities");

	const handleMinimiseToTray = (enabled: boolean) => {
		setMinimiseToTray(enabled);
		persist({ minimiseToTray: enabled });
		invoke("set_minimise_to_tray", { enabled }).catch(console.error);
	};

	const handleCopyAlphaReport = async () => {
		setAlphaExportState("copying");
		try {
			await copyAlphaTestReport();
			setAlphaExportState("copied");
			window.setTimeout(() => setAlphaExportState("idle"), 2500);
		} catch (error) {
			console.error("Alpha testing export failed:", error);
			setAlphaExportState("error");
		}
	};

	return (
		<AppLayout title={t("settings.pageTitle")}>
			<div className="settings-page">
				<section className="settings-section">
					<span className="settings-section-label">
						{t("settings.sections.monitoring")}
					</span>

					<SettingCard
						className={`settings-card-safe${!safeMode ? " safe-active" : ""}`}
						iconClassName="safe-icon"
						icon={<AlertTriangle size={16} strokeWidth={1.8} />}
						title={t("settings.safeMode.title")}
						description={
							<>
								{t("settings.safeMode.description")}
								{!safeMode && (
									<span className="safe-mode-warning">
										{" "}
										{t("settings.safeMode.warning")}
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
						title={t("settings.allowKill.title")}
						description={t("settings.allowKill.description")}
						control={
							<Toggle
								on={allowKill}
								onChange={() => setKill(!allowKill)}
							/>
						}
					/>

					<SettingCard
						className={retrainIntervalLocked ? "locked" : ""}
						icon={<BrainCog size={16} strokeWidth={1.8} />}
						title={t("settings.retrain.title")}
						description={t("settings.retrain.description")}
						control={
							<div className="settings-retrain-col">
								<div className="settings-retrain-meta">
									<span className="settings-retrain-next">
										<AlarmClock size={11} strokeWidth={2} />
										{t("settings.retrain.next", {
											countdown: retrainCountdown,
										})}
									</span>
									<button
										className={`settings-recommend-pill${retrainDays === 4 ? " met" : ""}`}
										onClick={() => setRetrain(4)}
										disabled={retrainDays === 4 || 4 < minimumRetrainDays || retrainIntervalLocked}
									>
										{retrainDays === 4
											? t(
													"settings.retrain.recommendedMet",
												)
											: t("settings.retrain.recommended")}
									</button>
								</div>
								<div className="settings-stepper">
									<button
										className="settings-stepper-btn"
										onClick={() =>
											setRetrain(retrainDays - 1)
										}
										disabled={retrainDays <= minimumRetrainDays || retrainIntervalLocked}
									>
										−
									</button>
									<input
										className="settings-stepper-value"
										type="number"
										min={minimumRetrainDays}
										max={30}
										value={retrainDays}
										disabled={retrainIntervalLocked}
										onChange={(e) =>
											setRetrain(Number(e.target.value))
										}
									/>
									<span className="settings-stepper-unit">
										{t("settings.retrain.days")}
									</span>
									<button
										className="settings-stepper-btn"
										onClick={() =>
											setRetrain(retrainDays + 1)
										}
										disabled={retrainDays >= 30 || retrainIntervalLocked}
									>
										+
									</button>
								</div>
								{retrainIntervalLocked && (
									<span className="settings-inactive-status locked">
										{retrainLockReason}
									</span>
								)}
							</div>
						}
					/>

					<SettingCard
						className={`settings-card-inactive-suspend${inactiveSuspendLocked ? " locked" : ""}`}
						title={t("settings.inactiveSuspend.title")}
						description={t("settings.inactiveSuspend.description")}
						icon={<ClockAlertIcon size={16} strokeWidth={1.8} />}
						control={
							<div className="settings-retrain-col">
								<div
									className={`settings-inactive-status${inactiveSuspendLocked ? " locked" : " available"}`}
								>
									{inactiveSuspendLocked
										? inactiveSuspendLockReason
										: t("settings.inactiveSuspend.available")}
								</div>
								<div className="settings-stepper">
									<button
										className="settings-stepper-btn"
										onClick={() => setInactiveSuspend(inactiveSuspendMins - 1)}
										disabled={inactiveSuspendLocked || inactiveSuspendMins <= 0}
									>
										−
									</button>
									{inactiveSuspendMins === 0 ? (
										<span className="settings-stepper-value settings-stepper-off">
											{t("settings.inactiveSuspend.off")}
										</span>
									) : (
										<>
											<input
												className="settings-stepper-value"
												type="number"
												min={0}
												max={120}
												value={inactiveSuspendMins}
												disabled={inactiveSuspendLocked}
												onChange={(event) =>
													setInactiveSuspend(Number(event.target.value))
												}
											/>
											<span className="settings-stepper-unit">
												{t("settings.inactiveSuspend.minutes")}
											</span>
										</>
									)}
									<button
										className="settings-stepper-btn"
										onClick={() => setInactiveSuspend(inactiveSuspendMins + 1)}
										disabled={inactiveSuspendLocked || inactiveSuspendMins >= 120}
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
						{t("settings.sections.data")}
					</span>

					<SettingCard
						icon={<Copy size={16} strokeWidth={1.8} />}
						title={t("settings.alphaExport.title")}
						description={
							alphaExportState === "error"
								? t("settings.alphaExport.error")
								: t("settings.alphaExport.description")
						}
						control={
							<button
								className={`settings-copy-btn${alphaExportState === "copied" ? " copied" : ""}`}
								onClick={handleCopyAlphaReport}
								disabled={alphaExportState === "copying"}
							>
								{alphaExportState === "copied" ? <Check size={13} /> : <Copy size={13} />}
								{alphaExportState === "copying"
									? t("settings.alphaExport.copying")
									: alphaExportState === "copied"
										? t("settings.alphaExport.copied")
										: t("settings.alphaExport.button")}
							</button>
						}
					/>

					<SettingCard
						className="settings-card-optimize"
						iconClassName="optimize-icon"
						icon={<Archive size={16} strokeWidth={1.8} />}
						title={t("settings.optimize.title")}
						description={t("settings.optimize.description")}
						control={
							<button
								className="settings-optimize-btn"
								onClick={() => setShowOptimize(true)}
								disabled={optimizing || deleting}
							>
								<Sparkles size={14} strokeWidth={1.8} />
								{optimizing
									? optimization?.status === "running"
										? t("settings.optimize.running", {
												day: optimization.currentDay
													? ` ${optimization.currentDay}`
													: "",
											})
										: t("settings.optimize.queued")
									: t("settings.optimize.button")}
							</button>
						}
					/>

					<SettingCard
						className="settings-card-danger"
						iconClassName="danger-icon"
						icon={<Skull size={16} strokeWidth={1.8} />}
						title={t("settings.reset.title")}
						description={t("settings.reset.description")}
						control={
							<button
								className="settings-delete-btn"
								onClick={() => setShowDelete(true)}
								disabled={optimizing || deleting}
							>
								<Trash2 size={14} strokeWidth={1.8} />
								{deleting
									? t("settings.reset.deleting")
									: t("settings.reset.button")}
							</button>
						}
					/>
				</section>

				<section className="settings-section">
					<span className="settings-section-label">
						{t("settings.sections.interface")}
					</span>

					<SettingCard
						icon={<Rocket size={16} strokeWidth={1.8} />}
						title={t("settings.startup.title")}
						description={t("settings.startup.description")}
						control={
							<Toggle
								on={startup}
								onChange={() => void setStart(!startup)}
							/>
						}
					/>

					<SettingCard
						icon={<Brain size={16} strokeWidth={1.8} />}
						title={t("settings.argusStartup.title")}
						description={t("settings.argusStartup.description")}
						control={
							<Toggle
								on={argusStartup}
								onChange={() => setArgusStart(!argusStartup)}
							/>
						}
					/>

					<SettingCard
						icon={<Minimize2 size={16} strokeWidth={1.8} />}
						title={t("settings.tray.title")}
						description={t("settings.tray.description")}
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
						title={t("settings.riskAlerts.title")}
						description={t("settings.riskAlerts.description")}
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
						title={t("settings.argusNotifications.title")}
						description={
							<>
								{t("settings.argusNotifications.description")}
								{safeMode && !argusNotifs && (
									<span className="settings-forced-note">
										{" "}
										{t(
											"settings.argusNotifications.safeModeNote",
										)}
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
										{t(
											"settings.argusNotifications.recommended",
										)}
									</button>
								)}
								<Toggle
									on={argusNotifs}
									onChange={() => setArgusN(!argusNotifs)}
								/>
							</div>
						}
					/>

					{argusNotifs && (
						<SettingCard
							className="settings-card-dependent"
							icon={<Bell size={16} strokeWidth={1.8} />}
							title={t("settings.groupArgusNotifications.title")}
							description={t("settings.groupArgusNotifications.description")}
							control={
								<Toggle
									on={groupArgusNotifs}
									onChange={() => setGroupArgusN(!groupArgusNotifs)}
								/>
							}
						/>
					)}

					<SettingCard
						icon={<AlarmClock size={16} strokeWidth={1.8} />}
						title={t("settings.watchdog.title")}
						description={t("settings.watchdog.description")}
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
											{t("settings.watchdog.minutes")}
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
					<span className="settings-section-label">
						{t("settings.sections.support")}
					</span>

					<SettingCard
						icon={<HelpCircle size={16} strokeWidth={1.8} />}
						title={t("settings.help.title")}
						description={t("settings.help.description")}
						control={
							<button
								className="settings-help-btn"
								onClick={() => setShowEmail((s) => !s)}
								aria-label={t("settings.help.aria")}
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
						title={t("settings.tutorial.title")}
						description={t("settings.tutorial.description")}
						control={
							<button
								className="settings-replay-btn"
								onClick={handleReplayTutorial}
							>
								<RotateCcw size={14} strokeWidth={1.8} />
								{t("settings.tutorial.button")}
							</button>
						}
					/>
				</section>

				<section className="settings-section">
					<span className="settings-section-label">
						{t("settings.sections.language")}
					</span>

					<SettingCard
						icon={<Languages size={16} strokeWidth={1.8} />}
						title={t("settings.language.title")}
						description={t("settings.language.description")}
						control={
							<Select
								value={language}
								onChange={setLang}
								options={[
									{
										value: "en",
										label: t("settings.language.english"),
									},
									{
										value: "pt-BR",
										label: t(
											"settings.language.portuguese",
										),
									},
								]}
							/>
						}
					/>
				</section>

				<section className="settings-section">
					<span className="settings-section-label">
						{t("settings.sections.account")}
					</span>

					<SettingCard
						icon={<Mail size={16} strokeWidth={1.8} />}
						title={t("settings.account.title")}
						description={
							<>
								{t("settings.account.connected")}{" "}
								<span className="settings-account-email">
									{ACCOUNT_EMAIL}
								</span>
							</>
						}
						footer={
							<button className="settings-login-btn">
								<LogIn size={15} strokeWidth={1.8} />
								{t("settings.account.login")}
							</button>
						}
					/>

					<SettingCard
						iconClassName="license-icon"
						icon={<Crown size={16} strokeWidth={1.8} />}
						title={t("settings.account.subscription")}
						description={t("settings.account.currentPlan")}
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
					title={t("settings.dialogs.deleteTitle")}
					message={t("settings.dialogs.deleteMessage")}
					confirmLabel={t("settings.dialogs.deleteConfirm")}
					onConfirm={handleDeleteDb}
					onCancel={() => setShowDelete(false)}
				/>
			)}

			{showOptimize && (
				<ConfirmDialog
					tone="warning"
					title={t("settings.dialogs.optimizeTitle")}
					message={t("settings.dialogs.optimizeMessage")}
					confirmLabel={t("settings.dialogs.optimizeConfirm")}
					onConfirm={handleOptimizeDb}
					onCancel={() => setShowOptimize(false)}
				/>
			)}

			{pendingRetrainDays !== null && (
				<ConfirmDialog
					tone="warning"
					title={t("settings.dialogs.retrainLockTitle")}
					message={t("settings.dialogs.retrainLockMessage")}
					confirmLabel={t("settings.dialogs.retrainLockConfirm")}
					onConfirm={confirmRetrainDays}
					onCancel={() => setPendingRetrainDays(null)}
				/>
			)}
		</AppLayout>
	);
}
