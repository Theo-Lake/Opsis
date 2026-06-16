import "./PageFileCard.css";

interface PageFileCardProps {
	usedGb?: number;
	totalGb?: number;
	pct?: number;
	isActive?: boolean;
}

export default function PageFileCard({ usedGb, totalGb, pct, isActive }: PageFileCardProps) {
	const hasData = usedGb != null && totalGb != null && pct != null;
	const safePct = Math.min(100, Math.max(0, pct ?? 0));

	return (
		<div className="page-file-card">
			<div className="page-file-header">
				<span className="page-file-title">Page File</span>
				{hasData && (
					<span className={`page-file-badge${isActive ? " active" : ""}`}>
						{isActive ? "Active" : "Inactive"}
					</span>
				)}
			</div>

			{hasData ? (
				<>
					<hr className="page-file-divider" />
					<div className="page-file-bar-track">
						<div
							className="page-file-bar-fill"
							style={{ width: `${safePct}%` }}
						/>
					</div>
					<div className="page-file-labels">
						<span>{usedGb!.toFixed(1)} / {totalGb!.toFixed(1)} GB</span>
						<span className="page-file-pct">{safePct.toFixed(0)}%</span>
					</div>
				</>
			) : (
				<span className="page-file-nodata">no data</span>
			)}
		</div>
	);
}
