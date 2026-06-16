import "./MemoryRing.css";

interface MemoryRingProps {
	pct: number;
	usedGb: number;
	totalGb: number;
}

const R = 54;
const CX = 70;
const CY = 70;
const CIRCUMFERENCE = 2 * Math.PI * R;

function pressureColor(pct: number) {
	return pct >= 90 ? "#ef4444" : pct >= 75 ? "#f97316" : pct >= 50 ? "#f59e0b" : "#22c55e";
}

export default function MemoryRing({ pct, usedGb, totalGb }: MemoryRingProps) {
	const safePct = Math.min(100, Math.max(0, pct));
	const offset = CIRCUMFERENCE * (1 - safePct / 100);
	const color = pressureColor(safePct);

	return (
		<div className="memory-ring">
			<svg viewBox="0 0 140 140" className="memory-ring-svg">
				{/* Track */}
				<circle
					cx={CX} cy={CY} r={R}
					fill="none"
					stroke="rgba(255,255,255,0.07)"
					strokeWidth={13}
				/>
				{/* Progress arc */}
				<circle
					cx={CX} cy={CY} r={R}
					fill="none"
					stroke={color}
					strokeWidth={13}
					strokeLinecap="round"
					strokeDasharray={CIRCUMFERENCE}
					strokeDashoffset={offset}
					transform={`rotate(-90 ${CX} ${CY})`}
					style={{ transition: "stroke-dashoffset 0.5s ease, stroke 0.3s" }}
				/>
				{/* Center text */}
				<text
					x={CX} y={CY - 8}
					textAnchor="middle"
					style={{ fontFamily: "Poppins, sans-serif", fontSize: "22px", fontWeight: 700, fill: color }}
				>
					{safePct.toFixed(0)}%
				</text>
				<text
					x={CX} y={CY + 12}
					textAnchor="middle"
					style={{ fontFamily: "Poppins, sans-serif", fontSize: "10px", fontWeight: 500, fill: "rgba(255,255,255,0.4)" }}
				>
					{usedGb.toFixed(1)} / {totalGb.toFixed(0)} GB
				</text>
			</svg>
		</div>
	);
}
