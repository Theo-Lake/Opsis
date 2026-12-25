const TUTORIAL_STATE_KEY = "opsis-tutorial-state";
const CURRENT_TUTORIAL_VERSION = 1;

export type TutorialStatus = "completed" | "skipped";

type StoredTutorialState = {
	version: number;
	status: TutorialStatus;
};

function readTutorialState(): StoredTutorialState | null {
	try {
		const raw = localStorage.getItem(TUTORIAL_STATE_KEY);
		if (!raw) return null;
		const state = JSON.parse(raw) as Partial<StoredTutorialState>;
		if (
			state.version !== CURRENT_TUTORIAL_VERSION ||
			(state.status !== "completed" && state.status !== "skipped")
		) return null;
		return state as StoredTutorialState;
	} catch {
		return null;
	}
}

// The global tutorial overlay checks this after Splash has navigated away from "/". Completing
// OR skipping the current version makes it false on later launches. Raising the version shows a
// revised tutorial once without needing a new storage key.
export function shouldShowTutorial(): boolean {
	return readTutorialState() === null;
}

function saveTutorialStatus(status: TutorialStatus): void {
	try {
		localStorage.setItem(TUTORIAL_STATE_KEY, JSON.stringify({
			version: CURRENT_TUTORIAL_VERSION,
			status,
		} satisfies StoredTutorialState));
	} catch {}
}

export function markTutorialCompleted(): void {
	saveTutorialStatus("completed");
}

export function markTutorialSkipped(): void {
	saveTutorialStatus("skipped");
}

export function resetTutorial(): void {
	try {
		localStorage.removeItem(TUTORIAL_STATE_KEY);
	} catch {}
}
