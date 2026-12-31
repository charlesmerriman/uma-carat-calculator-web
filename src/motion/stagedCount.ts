/**
 * How many staged banners the Calculator's icon counts (StagedCount.tsx): the
 * ones staged since the Calculator was last open, less those whose pictures
 * are still on their way to it.
 *
 * Which banners are staged is the calculator's own (`stagedBanners`), so the
 * count can't outlive them. This remembers the two things it doesn't know.
 */

let seen: ReadonlySet<number> = new Set()
let onTheWay = 0
/** One value for the hook to compare: it changes with either of the two. */
let state = { seen, onTheWay }
const listeners = new Set<() => void>()

function changed(): void {
	state = { seen, onTheWay }
	for (const listener of listeners) listener()
}

export const stagedCountState = () => state
export function subscribeToStagedCount(listener: () => void): () => void {
	listeners.add(listener)
	return () => listeners.delete(listener)
}

/** The Calculator is open with these staged (their temporary ids), or nothing is staged at all. */
export function sawStaged(ids: number[]): void {
	if (ids.length === seen.size && ids.every((id) => seen.has(id))) return
	seen = new Set(ids)
	changed()
}

/** A banner was staged, and is counted when its pictures land. */
export function holdCount(): void {
	onTheWay += 1
	changed()
}

export function landCount(): void {
	onTheWay = Math.max(0, onTheWay - 1)
	changed()
}
