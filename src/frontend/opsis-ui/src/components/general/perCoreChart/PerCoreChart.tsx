// TODO: Add user customization — let users choose what metric to display in this chart
// (per-core CPU, temperature trend, top process CPU, per-core clocks, etc.)
// Store preference in local storage so it persists across sessions.

//TODO make graph updating more fluid and less choppy.

//TODO make it so the graph does not reset when another page is opened.

import {
	LineChart,
	Line,
	XAxis,
	YAxis,
	Tooltip,
	ResponsiveContainer,
} from "recharts";
import "./PerCoreChart.css";

export interface CoreSnapshot {
	time: number;
	avg?: number;
}

interface PerCoreChartProps {
	data?: CoreSnapshot[];
	title?: string;
}

export default function PerCoreChart({ data, title = "CPU core average" }: PerCoreChartProps) {
	const hasData = data && data.length > 0;

	const yMax = hasData
		? Math.min(100, Math.max(20, Math.ceil(Math.max(...data!.map(d => d.avg ?? 0)) * 1.3 / 5) * 5))
		: 100;
	const yTicks = [0, yMax * 0.25, yMax * 0.5, yMax * 0.75, yMax].map(Math.round);

	return (
		<div className="per-core-chart">
			<div className="per-core-chart-header">
				<span className="per-core-chart-title">{title}</span>
			</div>

			{hasData ? (
				<ResponsiveContainer width="100%" height={200}>
					<LineChart
						data={data}
						margin={{ top: 18, right: 8, left: -16, bottom: 8 }}
					>
						<XAxis dataKey="time" hide />
						<YAxis
							domain={[0, yMax]}
							allowDataOverflow
							ticks={yTicks}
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
								fontSize: 11,
								fontFamily: "Poppins, sans-serif",
							}}
							labelFormatter={() => ""}
							formatter={(val) => [`${Number(val).toFixed(0)}%`, "Average"]}
						/>
						<Line
							dataKey="avg"
							stroke="#3b82f6"
							strokeWidth={2}
							dot={false}
							isAnimationActive={false}
						/>
					</LineChart>
				</ResponsiveContainer>
			) : (
				<div className="per-core-chart-nodata">no data</div>
			)}
		</div>
	);
}
