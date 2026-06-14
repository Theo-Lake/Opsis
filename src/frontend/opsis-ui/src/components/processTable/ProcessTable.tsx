import "./ProcessTable.css";

export type Priority = "Normal" | "Boosted" | "Throttled" | "Deferred";
export type RiskLevel = "Low" | "Med" | "High";

export interface ProcessEntry {
	pid:        number;
	name:       string;
	cpu:        number;
	ram:        string;
	priority:   Priority;
	risk:       { level: RiskLevel; score: number };
	nameColor?: string;
	pinned?:    boolean;
}

interface ProcessTableProps {
	processes?: ProcessEntry[];
}

const PRIORITY_COLOR: Record<Priority, string> = {
	Normal:    "rgba(255,255,255,0.35)",
	Boosted:   "#3b82f6",
	Throttled: "#f97316",
	Deferred:  "rgba(255,255,255,0.2)",
};

const RISK_COLOR: Record<RiskLevel, string> = {
	Low:  "rgba(34,197,94,0.15)",
	Med:  "rgba(245,158,11,0.15)",
	High: "rgba(239,68,68,0.15)",
};

const RISK_TEXT: Record<RiskLevel, string> = {
	Low:  "#22c55e",
	Med:  "#f59e0b",
	High: "#ef4444",
};

export default function ProcessTable({ processes }: ProcessTableProps) {
	const hasData = processes && processes.length > 0;

	return (
		<div className="process-table">
			<div className="process-table-header">
				<span>PROCESS</span>
				<span>PID</span>
				<span>CPU</span>
				<span>RAM</span>
				<span>PRIORITY</span>
				<span>RISK</span>
			</div>

			{hasData ? (
				<div className="process-table-body">
					{processes.map(p => (
						<div key={p.pid} className="process-row">

							<span className="process-name" style={{ color: p.nameColor }}>
								{p.pinned && <span className="process-pin">✦</span>}
								<span className="process-name-text" title={p.name}>{p.name}</span>
							</span>

							<span className="process-pid">{p.pid}</span>

							<span className="process-cpu">
								<span className="cpu-bar-track">
									<span
										className="cpu-bar-fill"
										style={{ width: `${Math.min(p.cpu, 100)}%` }}
									/>
								</span>
								<span className="cpu-pct">{p.cpu}%</span>
							</span>

							<span className="process-ram">{p.ram}</span>

							<span className="process-priority" style={{ color: PRIORITY_COLOR[p.priority] }}>
								{p.priority}
							</span>

							<span
								className="process-risk"
								style={{
									background: RISK_COLOR[p.risk.level],
									color: RISK_TEXT[p.risk.level],
								}}
							>
								{p.risk.level} · {p.risk.score}
							</span>

						</div>
					))}
				</div>
			) : (
				<div className="process-table-nodata">no data</div>
			)}
		</div>
	);
}
