import "./ActivityFeed.css";

export interface ActivityItem {
	id:        string;
	icon?:     string;
	message:   string;
	tag?:      string;
	tagColor?: string;
	time:      string;
}

interface ActivityFeedProps {
	items?: ActivityItem[];
	onClear?: () => void;
}

export default function ActivityFeed({ items, onClear }: ActivityFeedProps) {
	const hasData = items && items.length > 0;

	return (
		<div className="activity-feed">
			<div className="activity-feed-header">
				<span className="activity-feed-title">Activity</span>
				{hasData && (
					<button className="activity-feed-clear" onClick={onClear}>
						clear
					</button>
				)}
			</div>

			{hasData ? (
				<div className="activity-list">
					{items.map(item => (
						<div key={item.id} className="activity-item">
							<div className="activity-message">{item.message}</div>
							{item.tag && (
								<span
									className="activity-tag"
									style={{ background: item.tagColor ?? "rgba(255,255,255,0.08)" }}
								>
									{item.tag}
								</span>
							)}
							<span className="activity-time">{item.time}</span>
						</div>
					))}
				</div>
			) : (
				<div className="activity-feed-nodata">no data</div>
			)}
		</div>
	);
}
