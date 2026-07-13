import "./PerCoreLoad.css";
import { useTranslation } from "react-i18next";

function coreColor(v: number) {
	return v >= 70 ? "#ef4444" : v >= 40 ? "#fbbf24" : "#3b82f6";
}

interface PerCoreLoadProps {
	cores?: number[];
}

export default function PerCoreLoad({ cores }: PerCoreLoadProps) {
	const { t } = useTranslation();
	const hasData = cores && cores.length > 0;

	return (
		<div className="per-core-load">
			<div className="per-core-load-header">
				<span className="per-core-load-title">{t("monitor.cpu.perCore")}</span>
			</div>

			{hasData ? (
				<div className="per-core-load-grid">
					{cores!.map((v, i) => {
						const pct = Math.min(100, Math.max(0, v));
						return (
							<div key={i} className="core-gauge">
								<span className="core-gauge-label">C{i}</span>
								<div className="core-gauge-track">
									<div
										className="core-gauge-fill"
										style={{
											height: `${pct}%`,
											background: coreColor(v),
										}}
									/>
								</div>
								<span
									className="core-gauge-pct"
									style={{ color: coreColor(v) }}
								>
									{Math.round(v)}%
								</span>
							</div>
						);
					})}
				</div>
			) : (
				<div className="per-core-load-nodata">{t("common.noData")}</div>
			)}
		</div>
	);
}
