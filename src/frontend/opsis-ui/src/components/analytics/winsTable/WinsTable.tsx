import "./WinsTable.css";
import i18n from "../../../i18n";

export interface WinRow {
	name: string; // process/app name
	actions: number; // times Argus acted on it
	ramFreed: string; // formatted, e.g. "1.8 GB"
}

interface WinsTableProps {
	title?: string;
	rows?: WinRow[];
}

// "Biggest wins" - the processes Argus tamed most, historically. TODO(logic): aggregate the
// action ledger by process name (count + summed ramFreed), sorted desc.
export default function WinsTable({
	title = "Biggest Wins",
	rows = [],
}: WinsTableProps) {
	const visibleRows = rows.slice(0, 5);
	const hasData = visibleRows.length > 0;

	return (
		<div className="wins-card">
			<span className="wins-title">{title}</span>

			<div className="wins-table">
				<div className="wins-head">
					<span className="wins-col rank">#</span>
					<span className="wins-col app">{i18n.t("analytics.app")}</span>
					<span className="wins-col num">{i18n.t("common.actions")}</span>
					<span className="wins-col num">{i18n.t("analytics.ramFreed")}</span>
				</div>

				{hasData ? (
					visibleRows.map((row, i) => (
						<div className="wins-row" key={row.name}>
							<span className="wins-col rank">
								<span className={`wins-rank-badge${i < 3 ? ` podium podium-${i + 1}` : ""}`}>
									{i + 1}
								</span>
							</span>
							<span className="wins-col app">{row.name}</span>
							<span className="wins-col num">{row.actions}</span>
							<span className="wins-col num">{row.ramFreed}</span>
						</div>
					))
				) : (
					<div className="wins-empty">{i18n.t("analytics.noOptimisations")}</div>
				)}
			</div>
		</div>
	);
}
