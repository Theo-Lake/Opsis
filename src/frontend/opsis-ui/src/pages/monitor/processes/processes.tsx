import { useMemo, useState } from "react";
import { Search } from "lucide-react";
import { useTranslation } from "react-i18next";
import AppLayout from "../../../components/layout/appLayout/AppLayout";
import ProcessTable, { type Priority, type ProcessEntry } from "../../../components/general/processTable/ProcessTable";
import ProcessDetail from "../../../components/processes/processDetail/ProcessDetail";
import { useTelemetry } from "../../../context/TelemetryContext";
import "./processes.css";

const PRIORITY_MAP: Record<string, Priority> = {
	Idle: "Idle",
	BelowNormal: "Below Normal",
	Normal: "Normal",
	AboveNormal: "Above Normal",
	High: "High",
	RealTime: "Real Time",
	Unknown: "Normal",
};

function formatRam(mb: number): string {
	return mb >= 1024 ? `${(mb / 1024).toFixed(1)} GB` : `${Math.round(mb)} MB`;
}

function riskLevel(score: number): "Low" | "Med" | "High" {
	if (score >= 70) return "High";
	if (score >= 30) return "Med";
	return "Low";
}

export default function Processes() {
	const { t } = useTranslation();
	const { telemetry } = useTelemetry();
	const [query, setQuery] = useState("");
	const [selected, setSelected] = useState<ProcessEntry | null>(null);
	const raw: any[] = telemetry?.processes ?? [];

	// Page-level search composes with ProcessTable's built-in filters, sorting, and grouping.
	const searched = useMemo((): ProcessEntry[] => {
		const q = query.trim().toLowerCase();
		return raw.filter(p => !q || (
			p.name?.toLowerCase().includes(q) ||
			p.appName?.toLowerCase().includes(q) ||
			String(p.pid).includes(q) ||
			p.path?.toLowerCase().includes(q)
		)).map(p => ({
			pid: p.pid,
			name: p.name,
			cpu: Math.round(p.cpuUsage * 10) / 10,
			ram: formatRam(p.ramUsage),
			ramMb: p.ramUsage,
			priority: PRIORITY_MAP[p.priority] ?? "Normal",
			risk: { level: riskLevel(p.riskScore), score: Math.round(p.riskScore) },
			nameColor: p.isSuspicious ? "#ef4444" : undefined,
			path: p.path,
			isSuspicious: p.isSuspicious,
			isSigned: p.isSigned,
			isSuspended: p.isSuspended,
			parentName: p.parentName,
			parentPid: p.parentPid,
			appName: p.appName,
			appRootPid: p.appRootPid,
			gpuUsage: p.gpuUsage,
		}));
	}, [raw, query]);

	return (
		<AppLayout title="Processes">
			<div className="processes-page">
				<div className="process-search-wrap">
					<Search size={15} className="process-search-icon" />
					<input className="process-search-input" placeholder={t("monitor.processes.search")}
						value={query} onChange={event => setQuery(event.target.value)} />
				</div>

				<ProcessTable processes={searched} loading={!telemetry} selectedPid={selected?.pid}
					onSelect={setSelected} showFilters groupable />
			</div>

			{selected && <ProcessDetail process={selected} onClose={() => setSelected(null)} />}
		</AppLayout>
	);
}
