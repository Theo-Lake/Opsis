import { useEffect, useRef, useState } from "react";
import { useArgusScatter, useArgusSettings, type ScatterPoint } from "../../../hooks/useArgus";
import "./IsolationForest.css";
import i18n from "../../../i18n";

// z-score domain the axes span; points are clamped to this by the scorer.
const Z_MIN = -4;
const Z_MAX = 12;
const MAX_NORMAL_DOTS = 90; // keep the cloud readable; anomalies are always shown
const ANOMALY_LINGER_MS = 10000; // an anomaly stays lit this long after it was last flagged

type StickyAnomaly = { pid: number; name: string; x: number; y: number; expiresAt: number };

// map a z-score to a percentage position inside the plot
const xPct = (z: number) => 5 + ((clamp(z) - Z_MIN) / (Z_MAX - Z_MIN)) * 90;
const yPct = (z: number) => 92 - ((clamp(z) - Z_MIN) / (Z_MAX - Z_MIN)) * 84; // inverted: high z on top
const clamp = (z: number) => Math.max(Z_MIN, Math.min(Z_MAX, z));

// static decorative "random partition" lines - a stylised view of the forest's splits
const PARTITIONS = [18, 30, 41, 52, 63, 74, 85];

export default function IsolationForest() {
	const data = useArgusScatter();
	const { argusEnabled } = useArgusSettings();
	const [hover, setHover] = useState<{ p: ScatterPoint; left: number; top: number } | null>(null);
	// pid -> last time each anomaly was flagged (+ where it sat). Lets a point stay lit for
	// ANOMALY_LINGER_MS after Argus stops flagging it, instead of blinking out next tick.
	const stickyRef = useRef<Map<number, StickyAnomaly>>(new Map());
	const [, repaint] = useState(0); // bumped by the prune timer so faded points actually leave

	// Record this tick's anomalies (refreshing position + expiry) so they can linger later.
	useEffect(() => {
		if (!data) return;
		const now = Date.now();
		for (const p of data.points) {
			if (p.anomaly)
				stickyRef.current.set(p.pid, { pid: p.pid, name: p.name, x: p.x, y: p.y, expiresAt: now + ANOMALY_LINGER_MS });
		}
	}, [data]);

	// Drop expired anomalies once a second and repaint if anything left.
	useEffect(() => {
		const id = setInterval(() => {
			const now = Date.now();
			let changed = false;
			for (const [pid, a] of stickyRef.current)
				if (a.expiresAt <= now) { stickyRef.current.delete(pid); changed = true; }
			if (changed) repaint((n) => n + 1);
		}, 1000);
		return () => clearInterval(id);
	}, []);

	// Two very different empty states: Argus off is the user's own doing, while Argus on with no
	// frames means the first scoring pass hasn't landed yet. Showing "turn it on" for both made a
	// warming-up chart look broken.
	if (!data || data.points.length === 0) {
		return (
			<div className="iforest chart-card">
				<Header trees={data?.trees ?? 300} watched={0} found={0} />
				<div className="iforest-plot empty">
					<span>{i18n.t(argusEnabled ? "argus.warmingUp" : "argus.notScoring")}</span>
				</div>
			</div>
		);
	}

	const anomalies = data.points.filter((p) => p.anomaly);
	const normals = data.points.filter((p) => !p.anomaly);
	const stride = Math.max(1, Math.ceil(normals.length / MAX_NORMAL_DOTS));
	const shownNormals = normals.filter((_, i) => i % stride === 0);

	// Past anomalies still within their linger window that AREN'T flagged this tick - drawn faded.
	const now = Date.now();
	const currentPids = new Set(anomalies.map((a) => a.pid));
	const lingering = [...stickyRef.current.values()].filter(
		(a) => a.expiresAt > now && !currentPids.has(a.pid),
	);

	return (
		<div className="iforest chart-card">
			<Header trees={data.trees} watched={data.watched} found={data.found} />

			<div className="iforest-plot">
				{/* decorative random-partition lines */}
				{PARTITIONS.map((top, i) => (
					<div key={i} className="iforest-partition" style={{ top: `${top}%` }} />
				))}

				{/* normal telemetry cloud */}
				{shownNormals.map((p, i) => {
					const left = xPct(p.x);
					const top = yPct(p.y);
					return (
						<div
							key={`n${i}`}
							className="iforest-dot normal"
							style={{ left: `${left}%`, top: `${top}%` }}
							onMouseEnter={() => setHover({ p, left, top })}
							onMouseLeave={() => setHover(null)}
						/>
					);
				})}

				{/* lingering anomalies (fading out) drawn first, so live ones sit on top */}
				{lingering.map((a) => {
					const p: ScatterPoint = { pid: a.pid, name: a.name, x: a.x, y: a.y, anomaly: true };
					const left = xPct(a.x);
					const top = yPct(a.y);
					return (
						<div
							key={`l${a.pid}`}
							className="iforest-anomaly-wrap fading"
							style={{ left: `${left}%`, top: `${top}%` }}
							onMouseEnter={() => setHover({ p, left, top })}
							onMouseLeave={() => setHover(null)}
						>
							<span className="iforest-box b3" />
							<span className="iforest-box b2" />
							<span className="iforest-box b1" />
							<span className="iforest-dot anomaly" />
						</div>
					);
				})}

				{/* anomalies flagged this tick, with concentric isolation-depth boxes */}
				{anomalies.map((p) => {
					const left = xPct(p.x);
					const top = yPct(p.y);
					return (
						<div
							key={`a${p.pid}`}
							className="iforest-anomaly-wrap"
							style={{ left: `${left}%`, top: `${top}%` }}
							onMouseEnter={() => setHover({ p, left, top })}
							onMouseLeave={() => setHover(null)}
						>
							<span className="iforest-box b3" />
							<span className="iforest-box b2" />
							<span className="iforest-box b1" />
							<span className="iforest-dot anomaly" />
						</div>
					);
				})}

				{/* hover tooltip */}
				{hover && (
					<div
						className={`iforest-tip${hover.top < 22 ? " below" : ""}`}
						style={{ left: `${hover.left}%`, top: `${hover.top}%` }}
					>
						<span className="iforest-tip-name">{hover.p.name}</span>
						<span className="iforest-tip-meta">
							{hover.p.anomaly ? "anomaly" : "normal"} · cpuZ {hover.p.x.toFixed(1)} · ramZ{" "}
							{hover.p.y.toFixed(1)}
						</span>
					</div>
				)}
			</div>

			<div className="iforest-legend">
				<span><i className="lg-dot normal" /> {i18n.t("argus.normalTelemetry")}</span>
				<span><i className="lg-dot anomaly" /> {i18n.t("argus.anomaly")}</span>
				<span><i className="lg-line" /> {i18n.t("argus.partition")}</span>
				<span><i className="lg-box" /> {i18n.t("argus.depth")}</span>
			</div>
		</div>
	);
}

function Header({ trees, watched, found }: { trees: number; watched: number; found: number }) {
	return (
		<div className="iforest-head">
			<div className="iforest-head-text">
				<span className="iforest-kicker">{i18n.t("argus.isolation")}</span>
				<span className="iforest-sub">
					{i18n.t("argus.isolationSubtitle")}
				</span>
			</div>
			<div className="iforest-stats">
				<div className="iforest-stat">
					<span className="iforest-stat-num blue">{trees}</span>
					<span className="iforest-stat-label">{i18n.t("argus.trees")}</span>
				</div>
				<div className="iforest-stat">
					<span className="iforest-stat-num">{watched}</span>
					<span className="iforest-stat-label">{i18n.t("argus.processes")}</span>
				</div>
				<div className="iforest-stat">
					<span className="iforest-stat-num amber">{found}</span>
					<span className="iforest-stat-label">{i18n.t("argus.found")}</span>
				</div>
			</div>
		</div>
	);
}
