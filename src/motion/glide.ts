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
	/** What a piece that wasn't there before does. Still, when left out. */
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

/** How to stop what each piece is doing: travelling, or waiting to. */
const stops = new WeakMap<HTMLElement, () => void>()

/** Hold a piece away from its place. `translate`, not `transform`: Framer Motion writes that one on the pieces it draws. */
function holdAt(element: HTMLElement, x: number, y: number): () => void {
	element.style.translate = `${x}px ${y}px`
	return () => { element.style.translate = "" }
}

export function beforeGlide(pieces: Pieces): (after: Pieces, options?: GlideOptions) => void {
	const from = new Map<string, DOMRect>()
	for (const [key, element] of pieces) from.set(key, element.getBoundingClientRect())

	return (after, { duration = 380, step = 0, maxDelay = 250, most = 24, reach = Infinity, arrive, start } = {}) => {
		if (!canPlay()) return
		const now = [...after]
		for (const [, element] of now) stops.get(element)?.()
		// Read everything, then start everything: a read after a start would lay the page out again each time.
		const to = now.map(([, element]) => element.getBoundingClientRect())
		const travels: Array<() => void> = []
		let started = 0
		now.forEach(([key, element], index) => {
			const was = from.get(key)
			const is = to[index]
			if (started >= most || !(inWindow(is) || (was && inWindow(was)))) return
			let keyframes = arrive
			let letGo = () => {}
			if (was) {
				// One that was in the window sets off from where it was seen, if it isn't off to somewhere far below.
				const isSeen = reach === Infinity || inWindow(was)
				const far = isSeen ? Math.max(reach, window.innerHeight) : reach
				const [x, y] = [isSeen ? was.left - is.left : 0, Math.max(-far, Math.min(far, was.top - is.top))]
				if (x === 0 && y === 0) return
				keyframes = [{ transform: `translate(${x}px, ${y}px)` }, { transform: "none" }]
				if (start) letGo = holdAt(element, x, y)
			}
			if (!keyframes) return
			const delay = Math.min(started * step, maxDelay)
			const travel = () => {
				letGo()
				const animation = element.animate(keyframes, { duration, delay, easing: EASE_OUT, fill: "backwards" })
				stops.set(element, () => animation.cancel())
			}
			started += 1
			if (!start) return travel()
			// Stopped before it set off (another press): it must not set off later.
			let stopped = false
			stops.set(element, () => { stopped = true; letGo() })
			travels.push(() => { if (!stopped) travel() })
		})
		start?.(() => { for (const travel of travels) travel() })
	}
}
