// TODO: Add user customization — let users choose what metric to display in this chart
// (per-core CPU, temperature trend, top process CPU, per-core clocks, etc.)
// Store preference in local storage so it persists across sessions.

//TODO make graph updating more fluid and less choppy.

//TODO make it so the graph does not reset when another page is opened.

import {
	AreaChart,
	Area,
	XAxis,
	YAxis,
	Tooltip,
	ResponsiveContainer,
} from "recharts";
import "./PerCoreChart.css";
import i18n from "../../../i18n";

export interface CoreSnapshot {
	time: number;
	avg?: number;
}

interface PerCoreChartProps {
	data?: CoreSnapshot[];
	title?: string;
}

export default function PerCoreChart({ data, title = i18n.t("monitor.cpu.coreAverage") }: PerCoreChartProps) {
	const hasData = data && data.length > 0;

	const yMax = hasData
		? Math.min(100, Math.max(20, Math.ceil(Math.max(...data!.map(d => d.avg ?? 0)) * 1.3 / 5) * 5))
		: 100;
	const yTicks = [0, yMax * 0.25, yMax * 0.5, yMax * 0.75, yMax].map(Math.round);

	return (
		<div className="per-core-chart chart-card">
			<div className="per-core-chart-header">
				<span className="per-core-chart-title">{title}</span>
			</div>

			{hasData ? (
				<div className="per-core-chart-plot">
				<ResponsiveContainer width="100%" height="100%">
					<AreaChart
						data={data}
						margin={{ top: 18, right: 8, left: -16, bottom: 8 }}
					>
						<defs>
							<linearGradient id="perCoreGradient" x1="0" y1="0" x2="0" y2="1">
								<stop offset="5%" stopColor="#3b82f6" stopOpacity={0.35} />
								<stop offset="95%" stopColor="#3b82f6" stopOpacity={0.02} />
							</linearGradient>
						</defs>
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
							formatter={(val) => [`${Number(val).toFixed(0)}%`, i18n.t("common.average")]}
						/>
						<Area
							type="monotone"
							dataKey="avg"
							stroke="#3b82f6"
							strokeWidth={2}
							fill="url(#perCoreGradient)"
							dot={false}
							isAnimationActive={false}
						/>
					</AreaChart>
				</ResponsiveContainer>
				</div>
			) : (
				<div className="per-core-chart-nodata">{i18n.t("common.noData")}</div>
			)}
		</div>
	);
}
