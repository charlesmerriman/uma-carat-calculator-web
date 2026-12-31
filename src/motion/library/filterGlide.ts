import { beforeGlide } from "../glide"

/**
 * A FILTER OR A SORT SLIDES THE TILES TOGETHER: the ones that stay travel to
 * their new places and a new one comes up in its own (GlidingList.tsx).
 */

const GLIDE_MS = 340
/** A 1440 window holds about 45 tiles; as many again may be on their way out of it. */
const MOST = 100
const ARRIVE: Keyframe[] = [{ transform: "scale(0.85)" }, { transform: "none" }]

/** A tile keeps its element through any filter (encyclopedia/groups.tsx), so its element is its name. */
const names = new WeakMap<Element, string>()
let named = 0
const nameOf = (piece: Element): string => {
	const name = names.get(piece) ?? String(named++)
	names.set(piece, name)
	return name
}

const piecesOf = (list: HTMLElement) => ([...list.children] as HTMLElement[]).map((piece) => [nameOf(piece), piece] as const)

/** Before the list changes; call what it returns once the new one is drawn. */
export function beforeFilter(list: HTMLElement): () => void {
	const before = piecesOf(list)
	const play = beforeGlide(before)
	const there = new Set(before.map(([name]) => name))
	return () => {
		// A heading is as wide as the list: a new one is in place at once, for it would only shrink sideways.
		const after = piecesOf(list).filter(([name, piece]) => there.has(name) || piece.getAttribute("role") !== "presentation")
		// One from far down the list sets off from a window away, not from there.
		play(after, { duration: GLIDE_MS, most: MOST, reach: window.innerHeight, arrive: ARRIVE })
	}
}
