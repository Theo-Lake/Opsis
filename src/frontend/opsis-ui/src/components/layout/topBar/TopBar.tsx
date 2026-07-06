import { useEffect, useRef, useState } from "react";
import { Pause, Play } from "lucide-react";
import { useTelemetry } from "../../../context/TelemetryContext";
import "./TopBar.css";

interface TopBarProps {
	title:    string;
	paused:   boolean;
	onToggle: () => void;
}

export default function TopBar({ title, paused, onToggle }: TopBarProps) {
	const { lastUpdated, status } = useTelemetry();
	const [stoppedSec, setStoppedSec] = useState(0);
	const [agoSec, setAgoSec]         = useState(0);
	const pauseRef = useRef<ReturnType<typeof setInterval> | null>(null);
	const agoRef   = useRef<ReturnType<typeof setInterval> | null>(null);

	// Paused countdown
	useEffect(() => {
		if (paused) {
			setStoppedSec(0);
			pauseRef.current = setInterval(() => setStoppedSec(s => s + 1), 1000);
		} else {
			if (pauseRef.current) clearInterval(pauseRef.current);
		}
		return () => { if (pauseRef.current) clearInterval(pauseRef.current); };
	}, [paused]);

	// Live "Xs ago" ticker — resets whenever a new telemetry payload arrives
	useEffect(() => {
		if (agoRef.current) clearInterval(agoRef.current);
		if (!lastUpdated) { setAgoSec(0); return; }
		setAgoSec(Math.floor((Date.now() - lastUpdated.getTime()) / 1000));
		agoRef.current = setInterval(() => {
			setAgoSec(Math.floor((Date.now() - lastUpdated.getTime()) / 1000));
		}, 1000);
		return () => { if (agoRef.current) clearInterval(agoRef.current); };
	}, [lastUpdated]);

	const agoLabel = agoSec === 0 ? "just now" : agoSec < 60 ? `${agoSec}s ago` : `${Math.floor(agoSec / 60)}m ago`;

	return (
		<div className="topbar">
			<h1 className="topbar-title">{title}</h1>

			<div className="topbar-right">
				<div className={`live-pill${paused ? " paused" : status !== "connected" ? " offline" : ""}`}>
					<span className="live-dot" />
					<span className="live-label">
						{paused ? "Paused" : status !== "connected" ? "Offline" : "Live"}
					</span>
					<span className="live-divider">|</span>
					<span className="live-ago">
						{paused ? `stopped ${stoppedSec}s ago` : status !== "connected" ? "no signal" : lastUpdated ? agoLabel : "—"}
					</span>
				</div>

				<button
					className={`pause-btn${paused ? " resume" : ""}`}
					onClick={onToggle}
				>
					{paused ? <Play size={13} strokeWidth={2} /> : <Pause size={13} strokeWidth={2} />}
					{paused ? "Resume" : "Pause"}
				</button>
			</div>
		</div>
	);
}
