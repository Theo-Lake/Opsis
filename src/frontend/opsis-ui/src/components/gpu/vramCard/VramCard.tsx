import "./VramCard.css";
import { useTranslation } from "react-i18next";

interface VramCardProps {
	used?: number;
	total?: number;
	pct?: number;
	pressure?: boolean;
}

export default function VramCard({ used, total, pct, pressure }: VramCardProps) {
	const { t } = useTranslation();
	const hasData = used != null && total != null && pct != null;
	const safePct = Math.min(100, Math.max(0, pct ?? 0));

	const labelColor =
		safePct >= 90 ? "#ef4444" :
		safePct >= 70 ? "#f59e0b" :
		"#a855f7";

	return (
		<div className="vram-card">
			<span className="vram-card-title">{t("monitor.gpu.vram")}</span>
			<hr className="vram-card-divider" />

			{hasData ? (
				<>
					<span className="vram-card-value" style={{ color: labelColor }}>
						{used!.toFixed(1)}
						<span className="vram-card-total"> / {total!.toFixed(0)} GB</span>
					</span>

					<div className="vram-bar-track">
						<div className="vram-bar-fill" style={{ width: `${safePct}%` }} />
					</div>

					<div className="vram-bar-labels">
						<span>0</span>
						<span className="vram-pct-label" style={{ color: labelColor }}>
							{safePct.toFixed(0)}%{safePct >= 70 ? " — high" : " — safe"}
						</span>
						<span>{total!.toFixed(0)} GB</span>
					</div>

					{pressure && (
						<div className="vram-pressure-warn">
							<span className="vram-pressure-icon">⚠</span>
							<span>{t("monitor.gpu.pressure")}</span>
						</div>
					)}
				</>
			) : (
				<span className="vram-card-nodata">{t("common.noData")}</span>
			)}
		</div>
	);
}
