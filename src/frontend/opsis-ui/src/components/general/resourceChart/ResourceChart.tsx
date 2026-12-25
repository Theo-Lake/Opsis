import {
	LineChart,
	Line,
	XAxis,
	YAxis,
	Tooltip,
	ResponsiveContainer,
} from "recharts";
import "./ResourceChart.css";
import i18n from "../../../i18n";

export interface ResourceDataPoint {
	time: number; // seconds ago (e.g. 60 → 0)
	cpu: number; // 0–100
	gpu: number; // 0–100
	ram: number; // 0–100
}

interface ResourceChartProps {
	data?: ResourceDataPoint[];
}

export default function ResourceChart({ data }: ResourceChartProps) {
	const hasData = data && data.length > 0;

	return (
		<div className="resource-chart">
			<div className="resource-chart-header">
				<span className="resource-chart-title">{i18n.t("monitor.processes.history")}</span>
				{hasData && (
					<div className="resource-chart-legend">
						<span
							className="legend-dot"
							style={{ background: "#3b82f6" }}
						/>
						CPU
						<span
							className="legend-dot"
							style={{ background: "#a855f7" }}
						/>
						GPU
						<span
							className="legend-dot"
							style={{ background: "#22c55e" }}
						/>
						RAM
					</div>
				)}
			</div>

			{hasData ? (
				<div className="resource-chart-plot">
				<ResponsiveContainer width="100%" height="100%">
					<LineChart
						data={data}
						margin={{ top: 8, right: 8, left: -24, bottom: 0 }}
					>
						<XAxis dataKey="time" hide />
						<YAxis
							domain={[0, 100]}
							ticks={[25, 50, 75]}
							tickFormatter={(v) => `${v}%`}
							tick={{
								fill: "rgba(255,255,255,0.25)",
								fontSize: 11,
							}}
							axisLine={false}
							tickLine={false}
						/>
						<Tooltip
							contentStyle={{
								background: "#0d1120",
								border: "1px solid rgba(255,255,255,0.08)",
								borderRadius: 8,
								fontSize: 12,
								fontFamily: "Poppins, sans-serif",
							}}
							labelStyle={{ color: "rgba(255,255,255,0.4)" }}
							formatter={(val, name) => [
								`${Number(val).toFixed(0)}%`,
								String(name).toUpperCase(),
							]}
						/>
						<Line
							dataKey="cpu"
							stroke="#3b82f6"
							strokeWidth={2}
							dot={false}
						/>
						<Line
							dataKey="gpu"
							stroke="#a855f7"
							strokeWidth={2}
							dot={false}
						/>
						<Line
							dataKey="ram"
							stroke="#22c55e"
							strokeWidth={2}
							dot={false}
						/>
					</LineChart>
				</ResponsiveContainer>
				</div>
			) : (
				<div className="resource-chart-nodata">
					<span>{i18n.t("common.noData")}</span>
				</div>
			)}
		</div>
	);
}
