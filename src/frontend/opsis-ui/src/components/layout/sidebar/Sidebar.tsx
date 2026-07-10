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
import "./Sidebar.css";

const NAV = [
	{
		section: "MONITOR",
		items: [
			{ icon: LayoutDashboard, label: "Overview", path: "/overview" },
			{ icon: Cpu, label: "CPU", path: "/cpu" },
			{ icon: MemoryStick, label: "RAM", path: "/ram" },
			{ icon: Activity, label: "Processes", path: "/processes" },
			{ icon: Monitor, label: "GPU", path: "/gpu" },
		],
	},
	{
		section: "OPTIMISE",
		items: [
			{
				icon: SlidersHorizontal,
				label: "Priorities",
				path: "/priorities",
			},
			{ icon: Brain, label: "Argus", path: "/argus" },
		],
	},
	{
		section: "ANALYSE",
		items: [
			{ icon: BarChart2, label: "Analytics", path: "/analytics" },
			{ icon: Database, label: "Database", path: "/database" },
			{ icon: Shield, label: "Risk", path: "/risk" },
			{ icon: Settings, label: "Settings", path: "/settings" },
		],
	},
];

export default function Sidebar() {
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
						<span className="nav-section-label">{section}</span>
						{items.map(({ icon: Icon, label, path }) => (
							<button
								key={path}
								className={`nav-item${location.pathname === path ? " active" : ""}`}
								onClick={() => navigate(path)}
							>
								<span className="nav-item-inner">
									<Icon size={16} strokeWidth={1.8} />
									<span>{label}</span>
								</span>
							</button>
						))}
					</div>
				))}
			</nav>

			<div className="mode-switch" ref={switchRef}>
				{menuOpen && (
					<div className="mode-menu">
						<span className="mode-menu-label">SWITCH MODE</span>

						<button
							className={`mode-option${activeMode === null ? " active" : ""}`}
							onClick={() => choose(null)}
						>
							<span className="mode-option-emoji">✋</span>
							<span className="mode-option-name">Off — Manual</span>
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
							<span className="mode-menu-empty">No saved modes yet.</span>
						)}

						<button
							className="mode-menu-manage"
							onClick={() => {
								setMenuOpen(false);
								navigate("/priorities");
							}}
						>
							<SlidersHorizontal size={13} strokeWidth={1.8} /> Manage modes
						</button>
					</div>
				)}

				<button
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
							{activeMode ? activeMode.name : "Modes"}
						</span>
						<ChevronUp size={14} strokeWidth={2} className="mode-toggle-chevron" />
					</span>
				</button>
			</div>
		</div>
	);
}
