import { EASE_OUT, canPlay, inWindow } from "./play"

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
	/**
	 * When to set off, if not at once: it is handed the start. Until then each
	 * piece waits where it was, by a plain `translate`. That looks the same as
	 * the first frame of the travel, but an animation gives every piece a layer
	 * of its own, and a dozen made in the frame that answers a press hold it up.
	 */
	start?: (run: () => void) => void
}

type Pieces = Iterable<readonly [key: string, element: HTMLElement]>

/** How to stop what each piece is doing, travelling or waiting to, until it is in its place. */
const stops = new WeakMap<HTMLElement, () => void>()

/** Hold a piece away from its place. `translate`, not `transform`: Framer Motion writes that one on the pieces it draws. */
function holdAt(element: HTMLElement, x: number, y: number): () => void {
	element.style.translate = `${x}px ${y}px`
	return () => { element.style.translate = "" }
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
 * `near` is for a long list, whose pieces are in order down the page: only those
 * within that many pixels of the window are measured, a few dozen of 250, and one
 * nobody would see travel is in place at once. It has to be at least the `reach`.
 */
export function beforeGlide(pieces: Pieces, { near }: { near?: number } = {}): (after: Pieces, options?: GlideOptions) => void {
	const from = new Map<string, Was>()
	const before = [...pieces]
	// One still on its way is not where its order says.
	const [first, last] = near !== undefined && !before.some(([, element]) => stops.has(element)) ? nearWindow(before, near) : [0, before.length]
	before.forEach(([key, element], index) => from.set(key, index < first ? "above" : index >= last ? "below" : element.getBoundingClientRect()))

	return (after, { duration = 380, step = 0, maxDelay = 250, most = 24, reach = Infinity, arrive, start } = {}) => {
		if (!canPlay()) return
		const now = [...after]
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
			let keyframes = arrive
			let letGo = () => {}
			if (was) {
				// One that was in the window sets off from where it was seen, if it isn't off to somewhere far below.
				const isFrom = typeof was === "object" && (reach === Infinity || inWindow(was)) ? was : null
				const limit = isFrom ? Math.max(reach, window.innerHeight) : reach
				const top = typeof was === "object" ? was.top : was === "above" ? -Infinity : Infinity
				const [x, y] = [isFrom ? isFrom.left - is.left : 0, Math.max(-limit, Math.min(limit, top - is.top))]
				if (x === 0 && y === 0) return
				// From the window to far down the list: nobody sees any of it, and a sort sends half of them there.
				// It still counts, or the ones after it would set off sooner.
				if (near !== undefined && !passesWindow(is, x, y)) { started += 1; return }
				keyframes = [{ transform: `translate(${x}px, ${y}px)` }, { transform: "none" }]
				if (start) writes.push(() => { letGo = holdAt(element, x, y) })
			}
			if (!keyframes) return
			const delay = Math.min(started * step, maxDelay)
			const travel = () => {
				letGo()
				const animation = element.animate(keyframes, { duration, delay, easing: EASE_OUT, fill: "backwards" })
				const stop = () => animation.cancel()
				stops.set(element, stop)
				const isOver = () => { if (stops.get(element) === stop) stops.delete(element) }
				animation.finished.then(isOver, isOver)
			}
			started += 1
			// One that is new sets off at once: held small, its picture would be drawn at that size and then again.
			if (!start || !was) return void writes.push(travel)
			// Stopped before it set off (another press): it must not set off later.
			let stopped = false
			stops.set(element, () => { stopped = true; letGo() })
			travels.push(() => { if (!stopped) travel() })
		})
		for (const write of writes) write()
		start?.(() => { for (const travel of travels) travel() })
	}
}
