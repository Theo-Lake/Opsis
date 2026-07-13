import "./StatCard.css";
import { useTranslation } from "react-i18next";
import LoadingWheel from "../loadingWheel/LoadingWheel";

interface StatCardProps {
	title:     string;
	value?:    string;
	subtitle?: string;
	color?:    string;
	loading?:  boolean;
}

export default function StatCard({ title, value, subtitle, color, loading = false }: StatCardProps) {
	const { t } = useTranslation();
	return (
		<div className="stat-card">
			<span className="stat-card-title">{title}</span>
			<hr className="stat-card-divider" />
			{/* Body fills the remaining height and centers the value, so cards of different
			    heights in a row (e.g. next to the taller gauge) keep their big numbers aligned. */}
			<div className="stat-card-body">
				{loading ? <LoadingWheel compact /> : value ? (
					<>
						<span className="stat-card-value" style={{ color: color ?? "#ffffff" }}>
							{value}
						</span>
						{subtitle && (
							<span className="stat-card-subtitle">{subtitle}</span>
						)}
					</>
				) : (
					<span className="stat-card-nodata">{t("common.noData")}</span>
				)}
			</div>
		</div>
	);
}
