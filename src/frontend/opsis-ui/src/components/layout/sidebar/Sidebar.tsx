import { useEffect, useRef, useState } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import {
	LayoutDashboard,
	Cpu,
	MemoryStick,
	Activity,
	Monitor,
	Shield,
	BarChart2,
	Settings,
	SlidersHorizontal,
	Brain,
	Database,
	Check,
	ChevronUp,
} from "lucide-react";
import { useModes } from "../../../context/ModesContext";
import type { Mode } from "../../priorities/modes/modes";
import { useTranslation } from "react-i18next";
import "./Sidebar.css";

const NAV = [
	{
		section: "monitor",
		items: [
			{ icon: LayoutDashboard, label: "overview", path: "/overview" },
			{ icon: Cpu, label: "cpu", path: "/cpu" },
			{ icon: MemoryStick, label: "ram", path: "/ram" },
			{ icon: Activity, label: "processes", path: "/processes" },
			{ icon: Monitor, label: "gpu", path: "/gpu" },
		],
	},
	{
		section: "optimise",
		items: [
			{
				icon: SlidersHorizontal,
				label: "priorities",
				path: "/priorities",
			},
			{ icon: Brain, label: "argus", path: "/argus" },
		],
	},
	{
		section: "analyse",
		items: [
			{ icon: BarChart2, label: "analytics", path: "/analytics" },
			{ icon: Database, label: "database", path: "/database" },
			{ icon: Shield, label: "risk", path: "/risk" },
			{ icon: Settings, label: "settings", path: "/settings" },
		],
	},
];

export default function Sidebar() {
	const { t } = useTranslation();
	const navigate = useNavigate();
	const location = useLocation();
	const { modes, activeMode, activate } = useModes();
	const [menuOpen, setMenuOpen] = useState(false);
	const switchRef = useRef<HTMLDivElement>(null);

	// Close the switcher when clicking anywhere outside it.
	useEffect(() => {
		if (!menuOpen) return;
		const onDown = (e: MouseEvent) => {
			if (switchRef.current && !switchRef.current.contains(e.target as Node))
				setMenuOpen(false);
		};
		document.addEventListener("mousedown", onDown);
		return () => document.removeEventListener("mousedown", onDown);
	}, [menuOpen]);

	const choose = (mode: Mode | null) => {
		activate(mode);
		setMenuOpen(false);
	};

	return (
		<div className="sidebar">
			<nav className="sidebar-nav">
				{NAV.map(({ section, items }) => (
					<div key={section} className="nav-section">
						<span className="nav-section-label">{t(`shell.sections.${section}`)}</span>
						{items.map(({ icon: Icon, label, path }) => (
							<button
								key={path}
								data-tutorial={`nav-${label}`}
								className={`nav-item${location.pathname === path ? " active" : ""}`}
								onClick={() => navigate(path)}
							>
								<span className="nav-item-inner">
									<Icon size={16} strokeWidth={1.8} />
									<span>{t(`shell.nav.${label}`)}</span>
								</span>
							</button>
						))}
					</div>
				))}
			</nav>

			<div className="mode-switch" ref={switchRef}>
				{menuOpen && (
					<div className="mode-menu">
						<span className="mode-menu-label">{t("shell.modes.title")}</span>

						<button
							className={`mode-option${activeMode === null ? " active" : ""}`}
							onClick={() => choose(null)}
						>
							<span className="mode-option-emoji">✋</span>
							<span className="mode-option-name">{t("shell.modes.manual")}</span>
							{activeMode === null && <Check size={13} strokeWidth={2.4} />}
						</button>

						{modes.map((m) => (
							<button
								key={m.id}
								className={`mode-option${activeMode?.id === m.id ? " active" : ""}`}
								onClick={() => choose(m)}
							>
								<span className="mode-option-emoji">{m.emoji}</span>
								<span className="mode-option-name">{m.name}</span>
								{activeMode?.id === m.id && <Check size={13} strokeWidth={2.4} />}
							</button>
						))}

						{modes.length === 0 && (
							<span className="mode-menu-empty">{t("shell.modes.empty")}</span>
						)}

						<button
							className="mode-menu-manage"
							onClick={() => {
								setMenuOpen(false);
								navigate("/priorities");
							}}
						>
							<SlidersHorizontal size={13} strokeWidth={1.8} /> {t("shell.modes.manage")}
						</button>
					</div>
				)}

				<button
					data-tutorial="mode-switch"
					className={`mode-toggle${menuOpen ? " open" : ""}`}
					onClick={() => setMenuOpen((o) => !o)}
				>
					<span className="nav-item-inner">
						{/* lucide icon when off - emoji fallback glyphs look broken in WebView2 */}
						{activeMode ? (
							<span className="mode-toggle-emoji">{activeMode.emoji}</span>
						) : (
							<SlidersHorizontal
								size={15}
								strokeWidth={1.8}
								className="mode-toggle-icon"
							/>
						)}
						<span className="mode-toggle-text">
							{activeMode ? activeMode.name : t("shell.modes.button")}
						</span>
						<ChevronUp size={14} strokeWidth={2} className="mode-toggle-chevron" />
					</span>
				</button>
			</div>
		</div>
	);
}
