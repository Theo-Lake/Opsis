import { useEffect, useRef, useState } from "react";
import { dedupeQuery, getCachedQuery, setCachedQuery } from "../cache/queryCache";

interface CachedJsonOptions {
	refreshMs?: number;
	retryMs?: number;
}

export interface CachedJsonState<T> {
	data: T | null;
	refreshing: boolean;
	lastUpdated: Date | null;
}

function useCachedJsonInternal<T>(url: string, options: CachedJsonOptions, trackRefreshing: boolean): CachedJsonState<T> {
	const { refreshMs = 60_000, retryMs = 3_000 } = options;
	const [data, setData] = useState<T | null>(() => getCachedQuery<T>(url)?.value ?? null);
	const [refreshing, setRefreshing] = useState(trackRefreshing);
	const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
	const requestsInFlight = useRef(0);

	useEffect(() => {
		let stopped = false;
		let retryTimer: ReturnType<typeof setTimeout> | undefined;

		const load = (retry: boolean) => {
			requestsInFlight.current += 1;
			if (trackRefreshing) setRefreshing(true);
			return dedupeQuery<T>(url, async () => {
				const response = await fetch(url);
				if (!response.ok) throw new Error(`Request failed with ${response.status}`);
				return response.json() as Promise<T>;
			})
				.then((value) => {
					setCachedQuery(url, value);
					if (!stopped) {
						setData(value);
						setLastUpdated(new Date());
					}
				})
				.catch(() => {
					if (!stopped && retry)
						retryTimer = setTimeout(() => load(true), retryMs);
				})
				.finally(() => {
					requestsInFlight.current = Math.max(0, requestsInFlight.current - 1);
					if (trackRefreshing && !stopped && requestsInFlight.current === 0) setRefreshing(false);
				});
		};

		void load(true);
		const refreshTimer = setInterval(() => void load(false), refreshMs);
		return () => {
			stopped = true;
			if (retryTimer) clearTimeout(retryTimer);
			clearInterval(refreshTimer);
		};
	}, [refreshMs, retryMs, trackRefreshing, url]);

	return { data, refreshing, lastUpdated };
}

export function useCachedJsonState<T>(url: string, options: CachedJsonOptions = {}): CachedJsonState<T> {
	return useCachedJsonInternal<T>(url, options, true);
}

export function useCachedJson<T>(url: string, options: CachedJsonOptions = {}): T | null {
	return useCachedJsonInternal<T>(url, options, false).data;
}
