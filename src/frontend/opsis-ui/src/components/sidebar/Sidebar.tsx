import { useNavigate, useLocation } from "react-router-dom";
import {
	LayoutDashboard, Cpu, MemoryStick, Activity,
	Monitor, Target, Shield, BarChart2, Settings, Gamepad2, SlidersHorizontal,
} from "lucide-react";
import "./Sidebar.css";

const NAV = [
	{
		section: "MONITOR",
		items: [
			{ icon: LayoutDashboard,   label: "Overview",  path: "/overview"  },
			{ icon: Cpu,               label: "CPU",       path: "/cpu"       },
			{ icon: MemoryStick,       label: "RAM",       path: "/ram"       },
			{ icon: Activity,          label: "Processes", path: "/processes" },
			{ icon: Monitor,           label: "GPU",       path: "/gpu"       },
		],
	},
	{
		section: "OPTIMISE",
		items: [
			{ icon: SlidersHorizontal, label: "Modes",      path: "/modes"      },
			{ icon: Target,            label: "Priorities", path: "/priorities" },
			{ icon: Shield,            label: "Risk",       path: "/risk"       },
		],
	},
	{
		section: "ANALYSE",
		items: [
			{ icon: BarChart2, label: "Analytics", path: "/analytics" },
			{ icon: Settings,  label: "Settings",  path: "/settings"  },
		],
	},
];

export default function Sidebar() {
	const navigate = useNavigate();
	const location = useLocation();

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

			<button className="mode-toggle">
				<span className="nav-item-inner">
					<Gamepad2 size={15} strokeWidth={1.8} />
					<span>Gaming mode</span>
				</span>
			</button>
		</div>
	);
}
