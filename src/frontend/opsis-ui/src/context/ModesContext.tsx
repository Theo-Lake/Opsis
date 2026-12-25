import {
	createContext,
	useContext,
	useEffect,
	useMemo,
	useRef,
	useState,
	type ReactNode,
} from "react";
import { connection } from "../hooks/useTelemetry";
import type { ProcessOption } from "../components/priorities/processList/pList";
import type { Mode } from "../components/priorities/modes/modes";

// The Priorities-section config (modes, priority list, exclusions) lives here - not in the page -
// so the sidebar can switch modes from ANY route. The provider is always mounted, so it owns the
// backend sync: the backend keeps this state in memory only, so it's pushed on change, retried
// until the connection is up, and re-pushed after every reconnect (backend restart wipes it).

const MODES_KEY = "opsis-modes";        // saved modes
const ACTIVE_KEY = "opsis-active-mode"; // id of the currently active mode (null when Off)
const MANUAL_KEY = "opsis-priorities";  // hand-picked list used when no mode is active
const EXCL_KEY = "opsis-exclusions";    // never-optimize list
const MAX_PRIORITIES = 3;

type ModesCtx = {
	modes: Mode[];
	setModes: (list: Mode[]) => void;                 // create/edit/delete - persists locally
	activeMode: Mode | null;
	activate: (mode: Mode | null) => void;            // switch mode (or Off); pushes to backend
	priorities: ProcessOption[];                      // effective list (mode-driven or manual)
	setManualPriorities: (list: ProcessOption[]) => void; // edit the manual list (Off only)
	globalExclusions: ProcessOption[];
	setGlobalExclusions: (list: ProcessOption[]) => void;
	activeModeExclusions: ProcessOption[];
	effectiveExclusions: ProcessOption[];
};

const ModesContext = createContext<ModesCtx>({
	modes: [],
	setModes: () => {},
	activeMode: null,
	activate: () => {},
	priorities: [],
	setManualPriorities: () => {},
	globalExclusions: [],
	setGlobalExclusions: () => {},
	activeModeExclusions: [],
	effectiveExclusions: [],
});

// Invoke a hub method, retrying until the connection is up - on app start (or a backend restart)
// the socket may not be connected yet, and a swallowed failure would leave the backend without
// the user's config. Returns a cancel function so a newer list supersedes an in-flight loop.
type PolicyTargetPayload = { name: string; kind: "app" | "process" };

function pushUntilSent(method: string, targets: PolicyTargetPayload[]) {
	let cancelled = false;
	(async () => {
		while (!cancelled) {
			try {
				await connection.invoke(method, targets);
				return;
			} catch {
				await new Promise((r) => setTimeout(r, 2000));
			}
		}
	})();
	return () => {
		cancelled = true;
	};
}

function load<T>(key: string, fallback: T): T {
	try {
		const raw = localStorage.getItem(key);
		return raw ? (JSON.parse(raw) as T) : fallback;
	} catch {
		return fallback;
	}
}

function normalizeOption(value: any): ProcessOption | null {
	if (!value || typeof value.name !== "string" || !value.name.trim()) return null;
	return {
		...value,
		pid: typeof value.pid === "number" ? value.pid : 0,
		name: value.name,
		kind: value.kind === "app" ? "app" : "process",
	};
}

function normalizeOptions(value: unknown): ProcessOption[] {
	if (!Array.isArray(value)) return [];
	return value.map(normalizeOption).filter((option): option is ProcessOption => option !== null);
}

function normalizeModes(value: unknown): Mode[] {
	if (!Array.isArray(value)) return [];
	return value.flatMap((mode: any) => mode && typeof mode.id === "string"
		? [{ ...mode, apps: normalizeOptions(mode.apps), exclusions: normalizeOptions(mode.exclusions) } as Mode]
		: []);
}

export function ModesProvider({ children }: { children: ReactNode }) {
	const [modes, setModesState] = useState<Mode[]>(() => normalizeModes(load(MODES_KEY, [])));
	const [manualPriorities, setManualState] = useState<ProcessOption[]>(() => normalizeOptions(load(MANUAL_KEY, [])));
	const [activeId, setActiveId] = useState<string | null>(() => load(ACTIVE_KEY, null));
	const [globalExclusions, setGlobalExclusionsState] = useState<ProcessOption[]>(() => normalizeOptions(load(EXCL_KEY, [])));

	// Derived, not stored: a mode is deleted/edited by id, so resolving it each render keeps the
	// active mode in sync automatically (an edit to the active mode re-pushes below).
	const activeMode = useMemo(
		() => modes.find((m) => m.id === activeId) ?? null,
		[modes, activeId],
	);

	// An active mode locks the list to its top 3; otherwise the user's manual picks.
	const priorities = useMemo(
		() => (activeMode ? activeMode.apps.slice(0, MAX_PRIORITIES) : manualPriorities),
		[activeMode, manualPriorities],
	);
	const activeModeExclusions = useMemo(
		() => activeMode?.exclusions ?? [],
		[activeMode],
	);
	const effectiveExclusions = useMemo(() => {
		const merged = new Map<string, ProcessOption>();
		for (const target of globalExclusions)
			merged.set(`${target.kind}:${target.name.toLowerCase()}`, target);
		for (const target of activeModeExclusions) {
			const key = `${target.kind}:${target.name.toLowerCase()}`;
			if (!merged.has(key)) merged.set(key, target);
		}
		return [...merged.values()];
	}, [globalExclusions, activeModeExclusions]);

	// Single backend push point. Fires on every effective-list change - manual edit, mode switch,
	// or an edit to the active mode. The engine matches by name (PIDs churn) and boosts by rank
	// (order matters: index 0 = rank 1). Effect cleanup cancels a superseded retry loop.
	useEffect(
		() => pushUntilSent("SetPriorities", priorities.map(({ name, kind }) => ({ name, kind }))),
		[priorities],
	);
	useEffect(
		() => pushUntilSent("SetExclusions", effectiveExclusions.map(({ name, kind }) => ({ name, kind }))),
		[effectiveExclusions],
	);

	// A reconnect means the backend may have restarted and lost its in-memory config - re-push
	// both lists. Registered once; refs carry the latest values into the callback.
	const prioritiesRef = useRef(priorities);
	const exclusionsRef = useRef(effectiveExclusions);
	prioritiesRef.current = priorities;
	exclusionsRef.current = effectiveExclusions;
	useEffect(() => {
		connection.onreconnected(() => {
			pushUntilSent("SetPriorities", prioritiesRef.current.map(({ name, kind }) => ({ name, kind })));
			pushUntilSent("SetExclusions", exclusionsRef.current.map(({ name, kind }) => ({ name, kind })));
		});
	}, []);

	const setModes = (list: Mode[]) => {
		setModesState(list);
		try {
			localStorage.setItem(MODES_KEY, JSON.stringify(list));
		} catch {}
	};

	const setManualPriorities = (list: ProcessOption[]) => {
		setManualState(list);
		try {
			localStorage.setItem(MANUAL_KEY, JSON.stringify(list));
		} catch {}
	};

	const setGlobalExclusions = (list: ProcessOption[]) => {
		setGlobalExclusionsState(list);
		try {
			localStorage.setItem(EXCL_KEY, JSON.stringify(list));
		} catch {}
	};

	const activate = (mode: Mode | null) => {
		setActiveId(mode?.id ?? null);
		try {
			if (mode) localStorage.setItem(ACTIVE_KEY, JSON.stringify(mode.id));
			else localStorage.removeItem(ACTIVE_KEY);
		} catch {}
	};

	return (
		<ModesContext.Provider
			value={{
				modes,
				setModes,
				activeMode,
				activate,
				priorities,
				setManualPriorities,
				globalExclusions,
				setGlobalExclusions,
				activeModeExclusions,
				effectiveExclusions,
			}}
		>
			{children}
		</ModesContext.Provider>
	);
}

export function useModes() {
	return useContext(ModesContext);
}
