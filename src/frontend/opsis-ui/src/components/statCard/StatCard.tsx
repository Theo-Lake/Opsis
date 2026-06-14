import "./StatCard.css";

interface StatCardProps {
	title:     string;
	value?:    string;
	subtitle?: string;
	color?:    string;
}

export default function StatCard({ title, value, subtitle, color }: StatCardProps) {
	return (
		<div className="stat-card">
			<span className="stat-card-title">{title}</span>
			<hr className="stat-card-divider" />
			{value ? (
				<>
					<span className="stat-card-value" style={{ color: color ?? "#ffffff" }}>
						{value}
					</span>
					{subtitle && (
						<span className="stat-card-subtitle">{subtitle}</span>
					)}
				</>
			) : (
				<span className="stat-card-nodata">no data</span>
			)}
		</div>
	);
}
