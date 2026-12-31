import { copyOf } from "./copy"
import { EASE_OUT, canPlay } from "./play"

/**
 * A THING THAT TRAVELS from one place on the page to another. What flies is a
 * picture of it, over the page: a copy nobody can press, focus or hear. The real
 * one is already where it belongs, so cutting the flight short leaves nothing to
 * put right.
 *
 * A copy with pictures in it is on the page once they can be shown (copy.ts), a
 * frame or so after the call. If they take too long nothing flies.
 *
 * Boxes are the screen's (getBoundingClientRect), read by the caller: `from`
 * before the change that moves the thing, `to` after it.
 */

export interface FlyOptions {
	duration?: number
	/** How high the path bows over the straight line, in pixels. */
	lift?: number
	/** How long after the call it sets off. The copy is there meanwhile, once it can be shown. */
	delay?: number
	/** A path of its own from `from` to `to`, in even steps, in place of the straight or bowed one. */
	path?: Keyframe[]
	/** Where the copy hangs: inside whatever gives the original its look. The page's body when left out. */
	host?: HTMLElement
}

export interface Flight {
	/** Over, whether it landed or was stopped. */
	done: Promise<void>
	stop: () => void
}

export function fly(original: HTMLElement, from: DOMRect, to: DOMRect, { duration = 480, lift = 0, delay = 0, path, host = document.body }: FlyOptions = {}): Flight | null {
	if (!canPlay() || from.width === 0 || to.width === 0) return null
	const { copy, ready } = copyOf(original)
	Object.assign(copy.style, {
		position: "fixed",
		zIndex: "60",
		top: `${from.top}px`,
		left: `${from.left}px`,
		width: `${from.width}px`,
		height: `${from.height}px`,
		margin: "0",
		pointerEvents: "none",
		transformOrigin: "0 0",
	})
	const [x, y, scale] = [to.left - from.left, to.top - from.top, to.width / from.width]
	const between = { transform: `translate(${x / 2}px, ${y / 2 - lift}px) scale(${(1 + scale) / 2})` }
	const asked = performance.now()
	let flight: Animation | null = null
	let isOver = false
	let over = () => {}
	const done = new Promise<void>((resolve) => { over = resolve })
	const end = () => {
		isOver = true
		copy.remove()
		over()
	}
	const setOff = () => {
		host.append(copy)
		flight = copy.animate(
			path ?? [{ transform: "none" }, ...(lift ? [between] : []), { transform: `translate(${x}px, ${y}px) scale(${scale})` }],
			// The wait for its pictures comes off the delay, so several still leave one after another.
			{ duration, delay: Math.max(0, delay - (performance.now() - asked)), easing: path ? "linear" : EASE_OUT, fill: "both" }
		)
		flight.finished.then(end, end)
	}
	if (ready) void ready.then((isReady) => {
		if (isOver) return
		if (isReady) setOff()
		else end()
	})
	else setOff()
	return { done, stop: () => (flight ? flight.cancel() : end()) }
}
