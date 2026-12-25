import {
	AreaChart,
	Area,
	XAxis,
	YAxis,
	Tooltip,
	ResponsiveContainer,
} from "recharts";
import "./RamAreaChart.css";
import i18n from "../../../i18n";

export interface RamSnapshot {
	time: number;
	used: number;
}

interface RamAreaChartProps {
	data?: RamSnapshot[];
	totalGb?: number;
}

export default function RamAreaChart({
	data,
	totalGb = 32,
}: RamAreaChartProps) {
	const hasData = data && data.length > 0;

	const yTicks = [
		0,
		totalGb * 0.25,
		totalGb * 0.5,
		totalGb * 0.75,
		totalGb,
	].map((v) => Math.round(v * 10) / 10);

	return (
		<div className="ram-area-chart chart-card">
			<div className="ram-area-chart-header">
				<span className="ram-area-chart-title">{i18n.t("monitor.ram.memoryUsage")}</span>
			</div>

			{hasData ? (
				<div style={{ flex: 1, minHeight: 0 }}>
					<ResponsiveContainer width="100%" height="100%">
						<AreaChart
							data={data}
							margin={{ top: 12, right: 8, left: -8, bottom: 8 }}
						>
							<defs>
								<linearGradient
									id="ramGradient"
									x1="0"
									y1="0"
									x2="0"
									y2="1"
								>
									<stop
										offset="5%"
										stopColor="#f59e0b"
										stopOpacity={0.35}
									/>
									<stop
										offset="95%"
										stopColor="#f59e0b"
										stopOpacity={0.02}
									/>
								</linearGradient>
							</defs>
							<XAxis dataKey="time" hide />
							<YAxis
								domain={[0, totalGb]}
								allowDataOverflow
								ticks={yTicks}
								axisLine={false}
								tickLine={false}
								tick={(props: any) => (
									<text
										x={props.x}
										y={props.y}
										textAnchor="end"
										dominantBaseline="middle"
										style={{
											fill: "rgba(255,255,255,0.25)",
											fontSize: "11px",
											fontFamily: "Poppins, sans-serif",
										}}
									>
										{`${props.payload.value} GB`}
									</text>
								)}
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
								formatter={(val) => [
									`${Number(val).toFixed(1)} GB`,
									"Used",
								]}
							/>
							<Area
								type="monotone"
								dataKey="used"
								stroke="#f59e0b"
								strokeWidth={2}
								fill="url(#ramGradient)"
								dot={false}
								isAnimationActive={false}
							/>
						</AreaChart>
					</ResponsiveContainer>
				</div>
			) : (
				<div className="ram-area-chart-nodata">{i18n.t("common.noData")}</div>
			)}
		</div>
	);
}
