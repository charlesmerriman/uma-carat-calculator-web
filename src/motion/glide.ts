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
	/** No piece comes from further away than this, in pixels: one from far down a long list would only streak past. */
	reach?: number
	/** What a piece that wasn't there before does. Still, when left out. */
	arrive?: Keyframe[]
}

type Pieces = Iterable<readonly [key: string, element: HTMLElement]>

const running = new WeakMap<HTMLElement, Animation>()

export function beforeGlide(pieces: Pieces): (after: Pieces, options?: GlideOptions) => void {
	const from = new Map<string, DOMRect>()
	for (const [key, element] of pieces) from.set(key, element.getBoundingClientRect())

	return (after, { duration = 380, step = 0, maxDelay = 250, most = 24, reach = Infinity, arrive } = {}) => {
		if (!canPlay()) return
		const now = [...after]
		for (const [, element] of now) running.get(element)?.cancel()
		// Read everything, then start everything: a read after a start would lay the page out again each time.
		const to = now.map(([, element]) => element.getBoundingClientRect())
		let started = 0
		now.forEach(([key, element], index) => {
			const was = from.get(key)
			const is = to[index]
			if (started >= most || !(inWindow(is) || (was && inWindow(was)))) return
			let keyframes = arrive
			if (was) {
				const [x, y] = [was.left - is.left, was.top - is.top].map((far) => Math.max(-reach, Math.min(reach, far)))
				if (x === 0 && y === 0) return
				keyframes = [{ transform: `translate(${x}px, ${y}px)` }, { transform: "none" }]
			}
			if (!keyframes) return
			const delay = Math.min(started * step, maxDelay)
			running.set(element, element.animate(keyframes, { duration, delay, easing: EASE_OUT, fill: "backwards" }))
			started += 1
		})
	}
}
