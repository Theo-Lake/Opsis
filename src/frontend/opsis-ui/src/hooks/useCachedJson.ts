import { useEffect, useState } from "react";
import { dedupeQuery, getCachedQuery, setCachedQuery } from "../cache/queryCache";

interface CachedJsonOptions {
	refreshMs?: number;
	retryMs?: number;
}

export function useCachedJson<T>(url: string, options: CachedJsonOptions = {}): T | null {
	const { refreshMs = 60_000, retryMs = 3_000 } = options;
	const [data, setData] = useState<T | null>(() => getCachedQuery<T>(url)?.value ?? null);

	useEffect(() => {
		let stopped = false;
		let retryTimer: ReturnType<typeof setTimeout> | undefined;

		const load = (retry: boolean) =>
			dedupeQuery<T>(url, async () => {
				const response = await fetch(url);
				if (!response.ok) throw new Error(`Request failed with ${response.status}`);
				return response.json() as Promise<T>;
			})
				.then((value) => {
					setCachedQuery(url, value);
					if (!stopped) setData(value);
				})
				.catch(() => {
					if (!stopped && retry)
						retryTimer = setTimeout(() => load(true), retryMs);
				});

		void load(true);
		const refreshTimer = setInterval(() => void load(false), refreshMs);
		return () => {
			stopped = true;
			if (retryTimer) clearTimeout(retryTimer);
			clearInterval(refreshTimer);
		};
	}, [refreshMs, retryMs, url]);

	return data;
}
