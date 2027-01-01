import { beforeGlide } from "../glide"
import { EASE_OUT, canPlay, inWindow } from "../play"

/**
 * VETERANS COME AND GO (LandingVeterans.tsx): an import's new ones come into the
 * list one after another and the others make room; one deleted, they close the gap.
 */

const GLIDE_MS = 340
const COMES_MS = 240
const STEP_MS = 40
/** Past these the rest are simply there: a first import is all new. */
const MOST_NEW = 8
const MOST = 60

/** A tile is the one of the same veteran, whatever element it is drawn in. */
const tilesOf = (list: HTMLElement) =>
	([...list.children] as HTMLElement[]).map((tile) => [tile.firstElementChild?.id ?? "", tile] as const)

/** The new ones come in. Give it none that stood there before. */
export function comeIn(list: HTMLElement, wasThere: ReadonlySet<string> = new Set()): void {
	if (!canPlay()) return
	const fresh: HTMLElement[] = []
	for (const [name, tile] of tilesOf(list)) {
		if (fresh.length === MOST_NEW) break
		if (!wasThere.has(name) && inWindow(tile.getBoundingClientRect())) fresh.push(tile)
	}
	fresh.forEach((tile, at) => {
		tile.animate([{ opacity: 0, transform: "translateY(6px)" }, { opacity: 1, transform: "none" }], {
			duration: COMES_MS, delay: at * STEP_MS, easing: EASE_OUT, fill: "backwards",
		})
	})
}

/**
 * Before the list changes; call what it returns once the new one is drawn, before the browser
 * paints. That can be much later: an import's waits for its panel to close, and the page moves up
 * with it, so the tiles are remembered by their place in the list.
 */
export function beforeLanding(list: HTMLElement): () => void {
	const before = tilesOf(list)
	// A phone shows her card in the list's place.
	if (list.offsetWidth === 0) return () => {}
	const glide = beforeGlide(before, { within: list })
	const there = new Set(before.map(([name]) => name))
	return () => {
		if (!list.isConnected || list.offsetWidth === 0) return
		const stays = tilesOf(list).filter(([name]) => there.has(name))
		const reach = (stays[0]?.[1].offsetHeight ?? 0) / 4
		// Before the others set off: after that every look at the page lays it out again.
		comeIn(list, there)
		glide(stays, { duration: GLIDE_MS, most: MOST, reach })
	}
}
