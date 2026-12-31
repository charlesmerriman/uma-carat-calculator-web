import { flushSync } from "react-dom"
import { canPlay } from "./play"
import "./themeSpread.css"

/**
 * A NEW THEME SPREADS from the disc that was pressed, in a growing circle, by the
 * browser's own page transition. A browser without one changes at once. The
 * circle is a clip-path, the one thing here that isn't a transform: the page
 * under it stands still, so there is nothing else to draw.
 */

const SPREAD_MS = 520
/** While it is on <html>, nothing fades to its new colour by itself (themeSpread.css). */
const SPREADING = "data-theme-spreading"

let running: ViewTransition | null = null

/** `change` puts the new theme on. It runs once, whatever plays. */
export function spreadTheme(disc: Element, change: () => void): void {
	if (!canPlay() || typeof document.startViewTransition !== "function") {
		change()
		return
	}
	const box = disc.getBoundingClientRect()
	const [x, y] = [box.left + box.width / 2, box.top + box.height / 2]
	const far = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y))
	const page = document.documentElement
	const transition = document.startViewTransition(() => {
		page.setAttribute(SPREADING, "")
		// flushSync: the picture of the new page is taken as this returns, and the pressed row has to be in it.
		flushSync(change)
	})
	running = transition
	transition.ready.then(() => {
		page.animate(
			{ clipPath: [`circle(8px at ${x}px ${y}px)`, `circle(${far}px at ${x}px ${y}px)`] },
			{ duration: SPREAD_MS, easing: "cubic-bezier(0.45, 0, 0.2, 1)", pseudoElement: "::view-transition-new(root)" }
		)
	}, () => {}) // Another theme pressed meanwhile, or the tab hidden: the theme is on already.
	const over = () => {
		if (running === transition) page.removeAttribute(SPREADING)
	}
	transition.finished.then(over, over)
}
