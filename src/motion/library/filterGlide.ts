import { beforeGlide } from "../glide"
import { GLIDE_MS } from "../play"

/**
 * A FILTER OR A SORT SLIDES THE TILES TOGETHER: the ones that stay travel to
 * their new places and a new one comes up in its own (GlidingList.tsx).
 */

/** A 1440 window holds about 45 tiles; as many again may be on their way out of it. */
const MOST = 100
/** More than the quarter of a tile that one from out of the window comes by. */
const NEAR = 150
const ARRIVE: Keyframe[] = [{ transform: "scale(0.85)" }, { transform: "none" }]
/** A card comes from this much lower, and a row from a quarter of itself: never clear, for what they stand for is words. */
const CARD_LIFT = 24

/** A tile keeps its element through any filter (encyclopedia/groups.tsx), so its element is its name. */
const names = new WeakMap<Element, string>()
let named = 0
const nameOf = (piece: Element): string => {
	const name = names.get(piece) ?? String(named++)
	names.set(piece, name)
	return name
}

const isTile = (piece: Element) => piece.getAttribute("role") !== "presentation" && piece.tagName !== "H2"
/** Whether what is drawn now is what was there before in another order. Headings may come and go. */
const isSort = (before: Element[], after: Element[], wasThere: (piece: Element) => boolean) =>
	before.filter(isTile).length === after.filter(isTile).length && after.every((piece) => !isTile(piece) || wasThere(piece))

/** The last sort's play, until the frame that answers it. */
let waiting: (() => void) | null = null

/** What a list is made of, if not tiles: rows with no colour of their own, or cards as wide as a phone. */
export type ListOf = "rows" | "cards"

/** Before the list changes; call what it returns once the new one is drawn, before the browser paints. */
export function beforeFilter(list: HTMLElement, { of, pieces }: { of?: ListOf; pieces?: string } = {}): () => void {
	const elements = () => [...(pieces ? list.querySelectorAll<HTMLElement>(pieces) : (list.children as HTMLCollectionOf<HTMLElement>))]
	const piecesOf = () => elements().map((piece) => [nameOf(piece), piece] as const)
	// Two changes before one frame: the second sets off from where the first would have shown them.
	waiting?.()
	const before = piecesOf()
	const play = beforeGlide(before, { near: NEAR })
	const there = new Set(before.map(([name]) => name))
	const settle = (start?: (setOff: () => void) => void) => {
		// A heading is as wide as the list: a new one is in place at once, for it would only shrink sideways.
		const after = piecesOf().filter(([name, piece]) => there.has(name) || isTile(piece))
		// One from further down the list comes up by a quarter of a tile. A phone with its filters open
		// shows half a row, and from any further that would stand empty while it comes.
		const tile = after.find(([, piece]) => isTile(piece))?.[1]
		const quarter = tile && tile.offsetHeight / 4
		const lift = of && (of === "cards" ? CARD_LIFT : quarter)
		play(after, { duration: GLIDE_MS, most: MOST, reach: quarter, arrive: lift === undefined && !pieces ? ARRIVE : undefined, lift, rows: of === "rows", start })
	}
	return () => {
		// A filter lays the page out now: at normal speed there is time to spare before the frame, and
		// inside it the same work makes the answer 2 to 4 ms later.
		if (!of && !pieces && !isSort(before.map(([, piece]) => piece), elements(), (piece) => there.has(nameOf(piece)))) {
			return settle()
		}
		// A sort sets the most tiles moving, and does it inside the frame: once a page is laid out ahead of
		// its frame, the browser also looks up what lies under the mouse. Measured, a slow device answers
		// about 40 ms sooner this way, and at normal speed it makes no difference. Every layer made in that
		// frame holds it up, so the tiles set off in the one after it. Rows and
		// cards do so whatever changed them: a phone answers 25 ms later with a layer to make for each
		// (Rankings, slowed 6x). So does a list of several grids, where a new
		// tile is simply there: each one's layer would be made in the answer's own frame (the Pulls tab, 20 ms).
		const inTheFrame = () => {
			cancelAnimationFrame(frame)
			waiting = null
			if (list.isConnected) settle(requestAnimationFrame)
		}
		const frame = requestAnimationFrame(inTheFrame)
		waiting = inTheFrame
	}
}
