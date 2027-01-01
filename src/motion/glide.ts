import { EASE_OUT, GLIDE_MS, canPlay, inWindow } from "./play"
import "./glide.css"

/**
 * A LIST THAT REARRANGES. Everything in it is already where it belongs; each
 * piece on screen then travels there from where it was.
 *
 *   const play = beforeGlide(rows())   // before the change
 *   flushSync(() => setOrder(next))    // or: the change, then a layout effect
 *   play(rows())                       // after it, before the browser paints
 *
 * The two lists are matched by key and not by element, so a row drawn anew for
 * the same banner still counts as the same one. Pressed again halfway, it sets
 * off from where things are.
 *
 * Framer Motion's `layout` does this too, by measuring every row on every
 * render. This looks twice, when asked, and at no more than `most` pieces.
 */

export interface GlideOptions {
	duration?: number
	/** Each piece this much after the one above it, up to `maxDelay`. */
	step?: number
	maxDelay?: number
	/** Past this many the rest are in place at once. */
	most?: number
	/**
	 * A piece that wasn't in the window comes straight up or down, from no
	 * further than this, in pixels. From where it was it would only streak past,
	 * and its new place would stand empty until it is there.
	 */
	reach?: number
	/** What a piece that wasn't there before does. Still, when left out. It never waits for `start`. */
	arrive?: Keyframe[]
	/** Instead of `arrive`: a new one comes up from this many pixels lower, and waits there for `start`. */
	lift?: number
	/** What else a travelling piece does on its way, at the same times: one with a fill of its own, which `rows` would paint over. Returns what ends it. */
	along?: (element: HTMLElement, timing: { duration: number; delay: number }) => () => void
	/**
	 * When to set off, if not at once: it is handed the start. Until then each
	 * piece waits where it was, by a plain `translate`. That looks the same as
	 * the first frame of the travel, but an animation gives every piece a layer
	 * of its own, and a dozen made in the frame that answers a press hold it up.
	 */
	start?: (run: () => void) => void
	/** Before the first piece sets off. */
	delay?: number
	/**
	 * Pieces that pass each other: the one with this key goes over the rest. They
	 * have to be items of a flex box or a grid, where `z-index` needs no `position`.
	 */
	over?: string
	/**
	 * Rows of one list, which pass over each other with nothing behind their words: each has the
	 * list's own colour behind it while it travels, and one going up passes over one going down.
	 */
	rows?: boolean
	/** With `over`: how much larger it gets halfway, and the ones under it smaller. */
	swell?: number
	/** For a piece that was another size where it came from: it grows or shrinks on its way. */
	sized?: boolean
	/** How far the box they all stand in is set back itself, on its own way. They go only the rest. */
	setBack?: { x: number; y: number }
}

/** The way of one of two that pass each other: `scale` is its size halfway, `bow` how far off the straight line it is there. */
export const passing = (x: number, y: number, scale: number, bow = 0): Keyframe[] => [
	{ transform: `translate(${x}px, ${y}px)` },
	{ transform: `translate(${x / 2}px, ${y / 2 + bow}px) scale(${scale})` },
	{ transform: "none" },
]

type Pieces = Iterable<readonly [key: string, element: HTMLElement]>

/** How to stop what each piece is doing, travelling or waiting to, until it is in its place. */
const stops = new WeakMap<HTMLElement, () => void>()

/** Hold a piece away from its place. `translate`, not `transform`: Framer Motion writes that one on the pieces it draws. */
function holdAt(element: HTMLElement, x: number, y: number, size: number): () => void {
	element.style.translate = `${x}px ${y}px`
	if (size !== 1) Object.assign(element.style, { scale: size, transformOrigin: "0 0" })
	return () => { element.style.translate = element.style.scale = element.style.transformOrigin = "" }
}

/** Whether any of the way to its place, from this far beside it, is in the window. */
const passesWindow = ({ top, bottom, left, right }: DOMRect, x: number, y: number): boolean =>
	Math.min(top, top + y) < window.innerHeight && Math.max(bottom, bottom + y) > 0 &&
	Math.min(left, left + x) < window.innerWidth && Math.max(right, right + x) > 0

/** Where a piece was, or which side of the window for one that wasn't measured. */
type Was = DOMRect | "above" | "below"

/** Which pieces have any part within `near` of the window, of ones in order down the page: from the first number up to the second. */
function nearWindow(pieces: ReadonlyArray<readonly [string, HTMLElement]>, near: number): [number, number] {
	const firstWhere = (is: (box: DOMRect) => boolean) => {
		let [low, high] = [0, pieces.length]
		while (low < high) {
			const middle = (low + high) >> 1
			if (is(pieces[middle][1].getBoundingClientRect())) high = middle
			else low = middle + 1
		}
		return low
	}
	return [firstWhere(({ bottom }) => bottom > -near), firstWhere(({ top }) => top > window.innerHeight + near)]
}

/**
 * `within`: what the pieces lie in, when the page itself may move before the play.
 * They are then remembered by their place in it and not in the window.
 *
 * `near` is for a long list, whose pieces are in order down the page: only those
 * within that many pixels of the window are measured, a few dozen of 250, and one
 * nobody would see travel is in place at once. It has to be at least the `reach`.
 * What it returns gives back how to end that play at once.
 */
export function beforeGlide(pieces: Pieces, { near, within }: { near?: number; within?: Element } = {}): (after: Pieces, options?: GlideOptions) => () => void {
	const from = new Map<string, Was>()
	const base = within?.getBoundingClientRect()
	const before = [...pieces]
	// One still on its way is not where its order says.
	const [first, last] = near !== undefined && !before.some(([, element]) => stops.has(element)) ? nearWindow(before, near) : [0, before.length]
	before.forEach(([key, element], index) => from.set(key, index < first ? "above" : index >= last ? "below" : element.getBoundingClientRect()))

	return (after, { duration = GLIDE_MS, step = 0, maxDelay = 250, most = 24, reach = Infinity, arrive, lift, along, start, delay: wait = 0, over, rows = false, swell = 0, sized = false, setBack = { x: 0, y: 0 } } = {}) => {
		if (!canPlay()) return () => {}
		const now = [...after]
		const moved = base && within?.getBoundingClientRect()
		if (moved && (moved.left !== base.left || moved.top !== base.top)) {
			for (const [key, was] of from) {
				if (typeof was === "object") from.set(key, new DOMRect(was.x + moved.left - base.left, was.y + moved.top - base.top, was.width, was.height))
			}
		}
		for (const [, element] of now) {
			stops.get(element)?.()
			stops.delete(element)
		}
		const isSeen = (was: Was | undefined): was is DOMRect => typeof was === "object" && inWindow(was)
		// Read everything, then start everything: a read after a start would lay the page out again each time.
		const [nearest, furthest] = near === undefined ? [0, now.length] : nearWindow(now, near)
		const to = now.map(([key, element], index) => ((index >= nearest && index < furthest) || isSeen(from.get(key)) ? element.getBoundingClientRect() : null))
		// All that writes to the page waits until every piece is looked at: after a write even `innerHeight` lays it out again.
		const writes: Array<() => void> = []
		const travels: Array<() => void> = []
		let started = 0
		now.forEach(([key, element], index) => {
			const was = from.get(key)
			const is = to[index]
			if (!is || started >= most || !(inWindow(is) || isSeen(was))) return
			let keyframes = lift === undefined ? arrive : [{ transform: `translateY(${lift}px)` }, { transform: "none" }]
			let letGo = () => {}
			if (was) {
				// One that was in the window sets off from where it was seen, if it isn't off to somewhere far below.
				const isFrom = typeof was === "object" && (reach === Infinity || inWindow(was)) ? was : null
				const limit = isFrom ? Math.max(reach, window.innerHeight) : reach
				const top = typeof was === "object" ? was.top : was === "above" ? -Infinity : Infinity
				const [x, y] = [isFrom ? isFrom.left - is.left - setBack.x : 0, Math.max(-limit, Math.min(limit, top - is.top - setBack.y))]
				const size = sized && isFrom && is.width > 0 ? isFrom.width / is.width : 1
				if (x === 0 && y === 0 && size === 1) return
				// From the window to far down the list: nobody sees any of it, and a sort sends half of them there.
				// It still counts, or the ones after it would set off sooner.
				if (near !== undefined && !passesWindow(is, x, y)) { started += 1; return }
				keyframes = size !== 1
					? [{ transform: `translate(${x}px, ${y}px) scale(${size})`, transformOrigin: "0 0" }, { transform: "none", transformOrigin: "0 0" }]
					: over !== undefined
						? passing(x, y, key === over ? 1 + swell : 1 - swell)
						: [{ transform: `translate(${x}px, ${y}px)` }, { transform: "none" }]
				if (start) writes.push(() => { letGo = holdAt(element, x, y, size) })
				if (over !== undefined) writes.push(() => { element.style.zIndex = key === over ? "2" : "1" })
				if (rows) writes.push(() => { element.dataset.passes = y > 0 ? "over" : "under" })
			}
			if (!keyframes) return
			if (start && !was && lift !== undefined) writes.push(() => { letGo = holdAt(element, 0, lift, 1) })
			const delay = wait + Math.min(started * step, maxDelay)
			const land = () => {
				if (over !== undefined) element.style.zIndex = ""
				delete element.dataset.passes
			}
			const travel = () => {
				letGo()
				const animation = element.animate(keyframes, { duration, delay, easing: EASE_OUT, fill: "backwards" })
				const endAlong = was ? along?.(element, { duration, delay }) : undefined
				const settle = () => {
					land()
					endAlong?.()
				}
				const stop = () => {
					animation.cancel()
					settle()
				}
				stops.set(element, stop)
				const isOver = () => {
					if (stops.get(element) !== stop) return
					stops.delete(element)
					settle()
				}
				animation.finished.then(isOver, isOver)
			}
			started += 1
			// A new tile sets off at once: held small, its picture would be drawn at that size and then again.
			if (!start || (!was && lift === undefined)) return void writes.push(travel)
			// Stopped before it set off (another press): it must not set off later.
			let stopped = false
			stops.set(element, () => { stopped = true; letGo(); land() })
			travels.push(() => { if (!stopped) travel() })
		})
		for (const write of writes) write()
		start?.(() => { for (const travel of travels) travel() })
		return () => {
			for (const [, element] of now) {
				stops.get(element)?.()
				stops.delete(element)
			}
		}
	}
}
