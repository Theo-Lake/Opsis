import { useTranslation } from "react-i18next";
import "./LoadingWheel.css";

interface LoadingWheelProps {
	compact?: boolean;
}

export default function LoadingWheel({ compact = false }: LoadingWheelProps) {
	const { t } = useTranslation();
	return (
		<div className={`loading-wheel-wrap${compact ? " compact" : ""}`} role="status">
			<span className="loading-wheel" aria-hidden="true" />
			<span className="loading-wheel-label">{t("common.loading")}</span>
		</div>
	);
}
