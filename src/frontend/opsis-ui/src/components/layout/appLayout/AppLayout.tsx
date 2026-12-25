import { type ReactNode, useEffect, useState } from "react";
import { PauseIcon, X } from "lucide-react";
import Sidebar   from "../sidebar/Sidebar";
import TopBar    from "../topBar/TopBar";
import OpsisLogo from "../OpsisLogo";
import { useMonitoring } from "../../../context/MonitoringContext";
import "./AppLayout.css";
import { useTranslation } from "react-i18next";

interface AppLayoutProps {
	title:     string;
	children?: ReactNode;
}

export default function AppLayout({ title, children }: AppLayoutProps) {
	const { t } = useTranslation();
	const { paused, toggle, activity } = useMonitoring();
	const [showStartupWarning, setShowStartupWarning] = useState(
		() => sessionStorage.getItem("opsis-startup-degraded") === "true",
	);
	const dismissStartupWarning = () => {
		sessionStorage.removeItem("opsis-startup-degraded");
		setShowStartupWarning(false);
	};

	// The degraded flag is only a snapshot from splash time - the scorer may have started since.
	// While the banner is up, re-check health and dismiss it the moment the scorer is reachable.
	useEffect(() => {
		if (!showStartupWarning) return;
		let cancelled = false;
		let timer: ReturnType<typeof setTimeout> | undefined;

		const check = async () => {
			try {
				const response = await fetch("http://localhost:5000/api/health");
				if (response.ok) {
					const health = await response.json() as { scorer?: boolean };
					if (!cancelled && health.scorer === true) {
						sessionStorage.removeItem("opsis-startup-degraded");
						setShowStartupWarning(false);
						return;
					}
				}
			} catch {
				// backend/scorer still unreachable - keep the banner and retry
			}
			if (!cancelled) timer = setTimeout(check, 5000);
		};

		void check();
		return () => { cancelled = true; if (timer) clearTimeout(timer); };
	}, [showStartupWarning]);

	return (
		<div className="app-root">

			<div className="app-header">
				<div className="app-header-brand">
					<OpsisLogo fontSize={22} />
				</div>
				<TopBar title={title} paused={paused} activity={activity} onToggle={toggle} />
			</div>

			<div className="app-body">
				<Sidebar />
				<div className="app-content">
					{showStartupWarning && (
						<div className="startup-warning" role="status">
							<span>{t("splash.degraded")}</span>
							<button type="button" onClick={dismissStartupWarning} aria-label={t("splash.dismiss")}>
								<X size={15} strokeWidth={2} />
							</button>
						</div>
					)}
					{paused && (
						<div className="pause-banner">
							<PauseIcon size={16} strokeWidth={2} />
							<p>
								{t("shell.pauseBanner")} {t("shell.pauseAction")}
							</p>
						</div>
					)}
					{children}
				</div>
			</div>

		</div>
	);
}
