import { useSyncExternalStore } from "react"

/** The Pulls tab's two shapes: a grid of tiles, or one full-width row per banner. */
export type PullsView = "tiles" | "rows"

/**
 * localStorage: "rows" once a player picks them. Absent means tiles, the
 * default, so only the other choice needs remembering.
 */
const STORAGE_KEY = "uma-pulls-view"

/**
 * Below this the tiles that gave cards are already one under the other
 * (.pull-tiles--large in pulls.css: two of 22rem, their gap and the page's
 * margins), so there is nothing to switch and a stored "rows" waits for a
 * wider screen.
 */
const ONE_COLUMN = "(max-width: 46.6rem)"

const listeners = new Set<() => void>()

// Kept here as well as in storage, so the switch works for the visit where storage is blocked.
let chosen: PullsView | null = null

function readChosen(): PullsView {
	if (chosen === null) {
		try {
			chosen = localStorage.getItem(STORAGE_KEY) === "rows" ? "rows" : "tiles"
		} catch {
			chosen = "tiles"
		}
	}
	return chosen
}

function choose(view: PullsView): void {
	chosen = view
	try {
		if (view === "tiles") localStorage.removeItem(STORAGE_KEY)
		else localStorage.setItem(STORAGE_KEY, view)
	} catch {
		// Not remembered past this visit; the switch itself still happens.
	}
	listeners.forEach((listener) => listener())
}

const oneColumn = () => window.matchMedia(ONE_COLUMN).matches

function subscribe(listener: () => void): () => void {
	const query = window.matchMedia(ONE_COLUMN)
	listeners.add(listener)
	query.addEventListener("change", listener)
	return () => {
		listeners.delete(listener)
		query.removeEventListener("change", listener)
	}
}

/** The view to draw, and whether this screen has two to choose from. Remembered per device. */
export function usePullsView() {
	const view = useSyncExternalStore<PullsView>(subscribe, () => (oneColumn() ? "tiles" : readChosen()), () => "tiles")
	const canSwitch = useSyncExternalStore(subscribe, () => !oneColumn(), () => false)
	return { view, canSwitch, choose }
}
