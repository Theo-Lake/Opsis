import { type ReactNode, useState } from "react";
import { PauseIcon } from "lucide-react";
import Sidebar   from "../sidebar/Sidebar";
import TopBar    from "../topBar/TopBar";
import OpsisLogo from "../OpsisLogo";
import { connection } from "../../hooks/useTelemetry";
import "./AppLayout.css";

interface AppLayoutProps {
	title:     string;
	children?: ReactNode;
}

export default function AppLayout({ title, children }: AppLayoutProps) {
	const [paused, setPaused] = useState(false);

	const handleToggle = () => {
		const next = !paused;
		setPaused(next);
		connection.invoke(next ? "StopMonitoring" : "StartMonitoring")
			.catch(err => console.error("Monitoring toggle failed:", err));
	};

	return (
		<div className="app-root">

			<div className="app-header">
				<div className="app-header-brand">
					<OpsisLogo fontSize={22} />
				</div>
				<TopBar title={title} paused={paused} onToggle={handleToggle} />
			</div>

			<div className="app-body">
				<Sidebar />
				<div className="app-content">
					{paused && (
						<div className="pause-banner">
							<PauseIcon size={16} strokeWidth={2} />
							<p>
								Monitoring is paused. The engine has stopped collecting and writing to the database.
								Hit <strong>Resume</strong> above or toggle it in Settings.
							</p>
						</div>
					)}
					{children}
				</div>
			</div>

		</div>
	);
}
