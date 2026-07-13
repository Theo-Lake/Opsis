import { type ReactNode } from "react";
import { PauseIcon } from "lucide-react";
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
