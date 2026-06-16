import "./TopRamConsumers.css";

interface RamConsumer {
	name: string;
	ramGb: number;
	suspicious?: boolean;
}

interface TopRamConsumersProps {
	consumers?: RamConsumer[];
}

export default function TopRamConsumers({ consumers }: TopRamConsumersProps) {
	const hasData = consumers && consumers.length > 0;
	const maxRam = hasData ? consumers![0].ramGb : 1;

	return (
		<div className="top-ram-consumers">
			<div className="top-ram-header">
				<span className="top-ram-col-process">TOP RAM CONSUMERS</span>
				<span className="top-ram-col-ram">RAM USAGE</span>
			</div>

			{hasData ? (
				<div className="top-ram-body">
					{consumers!.map((p, i) => (
						<div key={i} className="top-ram-row">
							<span
								className="top-ram-name"
								style={{ color: p.suspicious ? "#ef4444" : undefined }}
								title={p.name}
							>
								{p.name}
							</span>
							<span className="top-ram-usage">
								<span
									className="top-ram-bar"
									style={{ width: `${(p.ramGb / maxRam) * 100}%` }}
								/>
								<span className="top-ram-value">
									{p.ramGb >= 1
										? `${p.ramGb.toFixed(1)} GB`
										: `${(p.ramGb * 1024).toFixed(0)} MB`}
								</span>
							</span>
						</div>
					))}
				</div>
			) : (
				<div className="top-ram-nodata">no data</div>
			)}
		</div>
	);
}
