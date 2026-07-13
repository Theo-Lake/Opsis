import React, { useMemo } from "react";
import "./DataShares.css";
import { useTranslation } from "react-i18next";

// ─── Types ─────────────────────────────────────────────────────────

export interface ShareItem {
	resource: string; // e.g. "CPU", "RAM", "GPU"
	color: string; // hex color, e.g. "#4a9eff"
	percentage?: number; // 0-100; undefined = no data
	rows?: string; // formatted row count, e.g. "816K"
	storage?: string; // formatted storage, e.g. "483 MB"
}

export interface DataSharesProps {
	shares: ShareItem[];
}

// ─── Constants ─────────────────────────────────────────────────────

const RING_RADIUS = 40;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS; // ~251.33

// ─── Single Share Card ───────────────────────────────────────────

interface ShareCardProps {
	item: ShareItem;
}

const ShareCard: React.FC<ShareCardProps> = ({ item }) => {
	const { t } = useTranslation();
	const { resource, color, percentage, rows, storage } = item;
	const hasData = percentage !== undefined;

	// No data -> full offset leaves the progress ring invisible (only the track shows).
	const strokeDashoffset = useMemo(
		() => RING_CIRCUMFERENCE * (1 - (percentage ?? 0) / 100),
		[percentage],
	);

	return (
		<div
			className="share-card"
			style={{ "--share-color": color } as React.CSSProperties}
		>
			<div className="share-card__glow" />

			<h3 className="share-card__title">{t("database.dataShare", { resource })}</h3>

			<div className="share-card__body">
				{/* Circular Ring */}
				<div className="share-ring">
					<svg className="share-ring__svg" viewBox="0 0 100 100">
						<circle
							cx="50"
							cy="50"
							r={RING_RADIUS}
							className="share-ring__track"
						/>
						{hasData && (
							<circle
								cx="50"
								cy="50"
								r={RING_RADIUS}
								className="share-ring__progress"
								strokeDasharray={RING_CIRCUMFERENCE}
								strokeDashoffset={strokeDashoffset}
							/>
						)}
					</svg>
					<div className="share-ring__label">
						<div
							className={`share-ring__value${hasData ? "" : " nodata"}`}
						>
							{hasData ? `${percentage}%` : "—"}
						</div>
					</div>
				</div>

				{/* Stats */}
				<div className="share-stats">
					<div className="share-stat">
						<span className="share-stat__label">{t("database.rows")}</span>
						<span className="share-stat__value">{rows ?? "—"}</span>
					</div>
					<div className="share-stat">
						<span className="share-stat__label">{t("database.storage")}</span>
						<span className="share-stat__value">{storage ?? "—"}</span>
					</div>
				</div>
			</div>
		</div>
	);
};

// ─── Main Export ─────────────────────────────────────────────────

const DataShares: React.FC<DataSharesProps> = ({ shares }) => {
	return (
		<div className="shares-grid">
			{shares.map((item) => (
				<ShareCard key={item.resource} item={item} />
			))}
		</div>
	);
};

export default DataShares;
