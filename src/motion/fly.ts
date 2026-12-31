import { EASE_OUT, canPlay } from "./play"

/**
 * A THING THAT TRAVELS from one place on the page to another. What flies is a
 * picture of it, over the page: a copy nobody can press, focus or hear. The real
 * one is already where it belongs, so cutting the flight short leaves nothing to
 * put right.
 *
 * Boxes are the screen's (getBoundingClientRect), read by the caller: `from`
 * before the change that moves the thing, `to` after it.
 */

export interface FlyOptions {
	duration?: number
	/** How high the path bows over the straight line, in pixels. */
	lift?: number
	/** How long after the call it sets off. The copy is there meanwhile. */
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
	const copy = original.cloneNode(true) as HTMLElement
	copy.inert = true
	copy.setAttribute("aria-hidden", "true")
	// Two of one id would send a label or a link to the copy.
	for (const element of [copy, ...copy.querySelectorAll("[id]")]) element.removeAttribute("id")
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
	host.append(copy)
	const [x, y, scale] = [to.left - from.left, to.top - from.top, to.width / from.width]
	const between = { transform: `translate(${x / 2}px, ${y / 2 - lift}px) scale(${(1 + scale) / 2})` }
	const flight = copy.animate(
		path ?? [{ transform: "none" }, ...(lift ? [between] : []), { transform: `translate(${x}px, ${y}px) scale(${scale})` }],
		{ duration, delay, easing: path ? "linear" : EASE_OUT, fill: "both" }
	)
	const done = flight.finished.then(() => {}, () => {}).then(() => copy.remove())
	return { done, stop: () => flight.cancel() }
}
