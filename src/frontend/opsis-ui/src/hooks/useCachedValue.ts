import { useEffect, useRef } from "react";
import { getCachedQuery, setCachedQuery } from "../cache/queryCache";

// Keeps the latest defined live value across component unmounts without turning it into a fetch.
// Empty arrays and zero are valid snapshots; only undefined means the source is unavailable.
export function useCachedValue<T>(key: string, value: T | undefined): T | undefined {
	const latest = useRef<T | undefined>(getCachedQuery<T>(key)?.value);

	useEffect(() => {
		if (value === undefined) return;
		latest.current = value;
		setCachedQuery(key, value);
	}, [key, value]);

	return value ?? latest.current;
}
