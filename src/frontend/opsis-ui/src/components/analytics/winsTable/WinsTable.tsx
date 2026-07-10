import "./WinsTable.css";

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
	const hasData = rows.length > 0;

	return (
		<div className="wins-card">
			<span className="wins-title">{title}</span>

			<div className="wins-table">
				<div className="wins-head">
					<span className="wins-col rank">#</span>
					<span className="wins-col app">App</span>
					<span className="wins-col num">Actions</span>
					<span className="wins-col num">RAM Freed</span>
				</div>

				{hasData ? (
					rows.map((row, i) => (
						<div className="wins-row" key={row.name}>
							<span className="wins-col rank">{i + 1}</span>
							<span className="wins-col app">{row.name}</span>
							<span className="wins-col num">{row.actions}</span>
							<span className="wins-col num">{row.ramFreed}</span>
						</div>
					))
				) : (
					<div className="wins-empty">No optimisations yet</div>
				)}
			</div>
		</div>
	);
}
