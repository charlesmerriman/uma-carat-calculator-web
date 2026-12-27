/**
 * The Pulls tab's switch between tiles and rows, animated: every box stretches
 * from the shape it had to the one it gets, and what is in it slides along.
 *
 * Measured by hand and not Framer Motion's `layout`, for two reasons. That one
 * scales a box and scales its children back, which thickens the border and
 * bends the corners halfway; here the box is a layer of its own
 * (.pull-tile__box) whose edges move, words only slide, and a picture grows by
 * the same factor both ways. And it would track every part of 300 banners on
 * every render, where this looks once, when the switch is pressed, and only
 * near the screen.
 *
 * All positions are the screen's, not the page's: the banner at the top of the
 * screen is put back where it was before anything is animated.
 *
 * Parts are marked with `data-stretch`:
 *   "box"      edges move
 *   "slide"    moves
 *   "picture"  moves, and grows or shrinks as a whole
 */

const MOVE: KeyframeAnimationOptions = { duration: 340, easing: "cubic-bezier(0.3, 0, 0.1, 1)" }
/** A part only one of the two shapes has. */
const APPEAR: KeyframeAnimationOptions = { duration: 200, delay: 140, easing: "ease-out", fill: "backwards" }

/**
 * How many list items around the top of the screen get measured. The tiles are
 * the denser shape, and a tall screen holds about 50 of them.
 */
const BEFORE = 12
const AFTER = 70

const parts = (item: Element): Element[] => (item.matches("[data-stretch]") ? [item] : [...item.querySelectorAll("[data-stretch]")])
const onScreen = (box: DOMRect) => box.width > 0 && box.bottom > -80 && box.top < window.innerHeight + 80

/**
 * Call before the shape changes, with the list's wrapper. Returns what to call
 * right after: it keeps the player's place, then plays the change (`animate`
 * false for reduced motion: only the place).
 *
 * `top` is where the page starts under the pinned navbar.
 */
export function beforeStretch(root: HTMLElement, top: number): (animate: boolean) => void {
	const items = [...root.querySelectorAll("[data-stretch-item]")]
	const at = items.findIndex((item) => item.getBoundingClientRect().bottom > top)
	const anchor = items[at]
	if (!anchor) return () => {}
	const anchorTop = anchor.getBoundingClientRect().top
	const near = items.slice(Math.max(0, at - BEFORE), at + AFTER).flatMap(parts)
	const from = near.map((part) => part.getBoundingClientRect())
	const height = root.getBoundingClientRect().height

	return (animate) => {
		// Pressed again halfway: `from` is where things were on screen, and the new ends are measured without the old run.
		const canAnimate = animate && typeof root.animate === "function"
		if (canAnimate) for (const part of [root, ...near]) part.getAnimations().forEach((running) => running.cancel())
		const moved = anchor.getBoundingClientRect().top - anchorTop
		if (Math.abs(moved) >= 1) window.scrollBy({ top: moved, behavior: "instant" })
		if (!canAnimate) return

		// Read everything, then start everything: a read after a start would lay the page out again each time.
		const to = near.map((part) => part.getBoundingClientRect())
		const list = root.getBoundingClientRect()
		near.forEach((part, index) => {
			const [a, b] = [from[index], to[index]]
			if (b.width === 0 || !(onScreen(a) || onScreen(b))) return
			if (a.width === 0) {
				part.animate([{ opacity: 0 }, { opacity: 1 }], APPEAR)
				return
			}
			const [x, y] = [a.left - b.left, a.top - b.top]
			if (part.getAttribute("data-stretch") === "box") {
				part.animate([{ inset: `${y}px ${b.right - a.right}px ${b.bottom - a.bottom}px ${x}px` }, { inset: "0px" }], MOVE)
				return
			}
			const scale = part.getAttribute("data-stretch") === "picture" ? a.width / b.width : 1
			if (x === 0 && y === 0 && scale === 1) return
			part.animate([{ transformOrigin: "0 0", transform: `translate(${x}px, ${y}px) scale(${scale})` }, { transformOrigin: "0 0", transform: "none" }], MOVE)
		})
		// A short list's end is on screen: what is under it (the page's footer) moves with it.
		if (Math.abs(moved) < 1 && Math.min(list.top + height, list.bottom) < window.innerHeight) {
			root.animate([{ height: `${height}px` }, { height: `${list.height}px` }], MOVE)
		}
	}
}
