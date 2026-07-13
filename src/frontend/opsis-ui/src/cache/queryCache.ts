interface CacheEntry<T> {
	value: T;
	updatedAt: number;
}

const entries = new Map<string, CacheEntry<unknown>>();
const pending = new Map<string, Promise<unknown>>();

export function getCachedQuery<T>(key: string): CacheEntry<T> | undefined {
	return entries.get(key) as CacheEntry<T> | undefined;
}

export function setCachedQuery<T>(key: string, value: T): void {
	entries.set(key, { value, updatedAt: Date.now() });
}

export function invalidateCachedQuery(key: string): void {
	entries.delete(key);
}

export function clearQueryCache(): void {
	entries.clear();
	pending.clear();
}

// Reuses an in-flight request when multiple components ask for the same endpoint together.
export function dedupeQuery<T>(key: string, request: () => Promise<T>): Promise<T> {
	const existing = pending.get(key) as Promise<T> | undefined;
	if (existing) return existing;

	const next = request().finally(() => pending.delete(key));
	pending.set(key, next);
	return next;
}
