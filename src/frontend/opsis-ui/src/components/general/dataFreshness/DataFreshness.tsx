import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import "./DataFreshness.css";

interface DataFreshnessProps {
	// True while a fetch is in flight - shown as an explicit "Updating…" state.
	refreshing: boolean;
	// Timestamp of the last successful fetch, or null before the first one lands.
	lastUpdated: Date | null;
}

// Explicit fetch-state indicator for pages that refresh periodically (not a live feed): it tells
// the user plainly when new data is being pulled and how fresh the current numbers are.
export default function DataFreshness({ refreshing, lastUpdated }: DataFreshnessProps) {
	const { t } = useTranslation();
	// Re-render on a timer so "Updated Ns ago" keeps counting up while nothing else changes.
	const [, tick] = useState(0);
	useEffect(() => {
		if (refreshing) return;
		const id = window.setInterval(() => tick((n) => n + 1), 10_000);
		return () => window.clearInterval(id);
	}, [refreshing, lastUpdated]);

	if (refreshing) {
		return (
			<span className="data-freshness updating" role="status">
				<span className="data-freshness-spinner" />
				{t("common.updating")}
			</span>
		);
	}

	if (!lastUpdated) return null;

	const seconds = Math.max(0, Math.round((Date.now() - lastUpdated.getTime()) / 1000));
	const label =
		seconds < 10 ? t("common.updatedJustNow")
		: seconds < 60 ? t("common.updatedSecondsAgo", { count: seconds })
		: t("common.updatedMinutesAgo", { count: Math.floor(seconds / 60) });

	return (
		<span className="data-freshness" role="status">
			<span className="data-freshness-dot" />
			{label}
		</span>
	);
}
