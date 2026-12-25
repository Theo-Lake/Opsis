import { useEffect, useMemo, useState } from "react";
import type { ProcessOption } from "../components/priorities/processList/pList";

const CATALOG_URL = "http://localhost:5000/api/process/catalog";
const CACHE_KEY = "opsis-process-catalog";

let cachedNames: string[] = (() => {
	try {
		const value = JSON.parse(localStorage.getItem(CACHE_KEY) ?? "[]");
		return Array.isArray(value)
			? value.filter((name): name is string => typeof name === "string")
			: [];
	} catch {
		return [];
	}
})();
let catalogRequest: Promise<string[]> | null = null;

function fetchCatalog(): Promise<string[]> {
	if (catalogRequest) return catalogRequest;
	catalogRequest = fetch(CATALOG_URL)
		.then((response) => {
			if (!response.ok) throw new Error(`Process catalog returned HTTP ${response.status}`);
			return response.json() as Promise<Array<{ name: string }>>;
		})
		.then((rows) => {
			cachedNames = [...new Set(rows.map((row) => row.name).filter(Boolean))]
				.sort((a, b) => a.localeCompare(b));
			localStorage.setItem(CACHE_KEY, JSON.stringify(cachedNames));
			return cachedNames;
		})
		.finally(() => {
			catalogRequest = null;
		});
	return catalogRequest;
}

// Live entries win so their current PID is shown. Historical entries deliberately use pid 0:
// a PID stored in telemetry is stale, while policy matching correctly uses the process name.
export function useProcessCatalog(activeProcesses: ProcessOption[]) {
	const [historicalNames, setHistoricalNames] = useState(cachedNames);
	const [loadingHistory, setLoadingHistory] = useState(true);

	useEffect(() => {
		let cancelled = false;
		setLoadingHistory(true);
		void fetchCatalog()
			.then((names) => {
				if (!cancelled) setHistoricalNames(names);
			})
			.catch(console.error)
			.finally(() => {
				if (!cancelled) setLoadingHistory(false);
			});
		return () => {
			cancelled = true;
		};
	}, []);

	const processes = useMemo(() => {
		const byName = new Map<string, ProcessOption>();
		for (const name of historicalNames)
			byName.set(`process:${name.toLowerCase()}`, { pid: 0, name, kind: "process", active: false });
		for (const process of activeProcesses)
			byName.set(`process:${process.name.toLowerCase()}`, {
				pid: process.pid,
				name: process.name,
				kind: "process",
				active: true,
				appName: process.appName,
				appRootPid: process.appRootPid,
			});

		const apps = new Map<string, ProcessOption>();
		for (const process of activeProcesses) {
			if (!process.appName) continue;
			const key = process.appName.toLowerCase();
			const existing = apps.get(key);
			if (existing) existing.processCount = (existing.processCount ?? 1) + 1;
			else apps.set(key, {
				pid: process.appRootPid ?? process.pid,
				name: process.appName,
				kind: "app",
				active: true,
				processCount: 1,
			});
		}
		for (const [key, app] of apps) byName.set(`app:${key}`, app);
		return [...byName.values()];
	}, [activeProcesses, historicalNames]);

	return { processes, loadingHistory };
}
