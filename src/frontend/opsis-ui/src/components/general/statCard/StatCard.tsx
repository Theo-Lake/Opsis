import "./StatCard.css";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import LoadingWheel from "../loadingWheel/LoadingWheel";

interface StatCardProps {
	title:     string;
	value?:    string;
	subtitle?: string;
	color?:    string;
	loading?:  boolean;
}

// A refresh that resolves near-instantly (cached data revalidating) would otherwise blink the
// indicator on and off in a few milliseconds - four cards doing that in one frame reads as a blue
// streak zipping across the row. Show it immediately, but hold it visible for a readable minimum
// so it lands as one gentle pulse instead of a flicker.
const LOADING_MIN_VISIBLE_MS = 800;

export default function StatCard({ title, value, subtitle, color, loading = false }: StatCardProps) {
	const { t } = useTranslation();
	const hasValue = value !== undefined && value !== null;

	const [showLoading, setShowLoading] = useState(false);
	const shownAt = useRef(0);
	useEffect(() => {
		if (loading) {
			shownAt.current = Date.now();
			setShowLoading(true);
			return;
		}
		const remaining = LOADING_MIN_VISIBLE_MS - (Date.now() - shownAt.current);
		if (remaining <= 0) {
			setShowLoading(false);
			return;
		}
		const id = window.setTimeout(() => setShowLoading(false), remaining);
		return () => window.clearTimeout(id);
	}, [loading]);

	return (
		<div className="stat-card">
			<span className="stat-card-title">{title}</span>
			<hr className="stat-card-divider" />
			{/* Body fills the remaining height and centers the value, so cards of different
			    heights in a row (e.g. next to the taller gauge) keep their big numbers aligned. */}
			<div className="stat-card-body">
				{hasValue ? (
					<>
						<span className="stat-card-value" style={{ color: color ?? "#ffffff" }}>
							{value}
						</span>
						{subtitle && (
							<span className="stat-card-subtitle">{subtitle}</span>
						)}
					</>
				) : showLoading ? <LoadingWheel compact /> : loading ? null : (
					<span className="stat-card-nodata">{t("common.noData")}</span>
				)}
			</div>
		</div>
	);
}
