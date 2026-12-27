/**
 * Bring an element into view and keep it there while the page finishes
 * loading, for an element deep in a page that is still filling in: a comment
 * under a guide's pictures and course map.
 *
 * WHY NOT `scrollIntoView` (as hooks/useFocusScroll.ts does for the Timeline).
 * It scrolls every scroller around the element by however far the element is
 * from where it was asked to be, and here the element often sits in a STICKY
 * box: the gallery's open post, the guide's side column. Scrolling the page
 * doesn't move a stuck box, so each try asks for the same distance again and
 * the page behind runs away. So this measures, and scrolls a scroller only
 * when the element is outside the part of it a reader can see. The innermost
 * scroller goes first, which is the open post's own comment column.
 *
 * What the pinned rows cover is the element's `scroll-margin-top` (App.css,
 * .comment-item), and the page's scroll padding for the navbar and the screen
 * bars, so no height is written down here.
 */

/** Air kept between the element and the edge it would otherwise touch. */
const AIR_PX = 12

/** How long every frame is checked: the page's own opening animations end well inside it. */
const PLACING_MS = 1200

/**
 * How long a late image, lazy chunk or course map may still push the element
 * out of view and have it brought back. A slow phone on a cold load needs
 * several seconds; anything the reader does ends it at once.
 */
const HOLD_MS = 10_000

const READER_INPUT = ["wheel", "touchstart", "pointerdown", "keydown"] as const

/** Every box around `node` that scrolls up and down, the innermost first, the document last. */
export function scrollersOf(node: Element): Element[] {
	const found: Element[] = []
	const page = document.scrollingElement ?? document.documentElement
	for (let box = node.parentElement; box && box !== page; box = box.parentElement) {
		// The app's frame is `clip` on a phone and `auto` on a computer, so the
		// computed style decides, never which element it is.
		if (/auto|scroll/.test(getComputedStyle(box).overflowY) && box.scrollHeight > box.clientHeight) found.push(box)
	}
	found.push(page)
	return found
}

const px = (value: string): number => Number.parseFloat(value) || 0

/**
 * Scroll whatever hides `node`, or do nothing when all of it can be seen.
 * Centred, so it reads as one of a conversation; from its top when it is
 * taller than the space.
 */
export function revealElement(node: HTMLElement, scrollers = scrollersOf(node)): void {
	const page = scrollers[scrollers.length - 1]
	for (const scroller of scrollers) {
		const isPage = scroller === page
		const box = scroller.getBoundingClientRect()
		// The pinned rows lie over the page's own scroller: the frame's on a
		// computer, the document otherwise. A scroller inside a page (the open
		// post's column) has nothing over it.
		const holdsPage = isPage || scroller.hasAttribute("data-app-scroller")
		const covered = holdsPage
			? Math.max(px(getComputedStyle(node).scrollMarginTop), px(getComputedStyle(scroller).scrollPaddingTop))
			: 0
		const top = (isPage ? 0 : box.top) + covered + AIR_PX
		const bottom = (isPage ? window.innerHeight : Math.min(box.bottom, window.innerHeight)) - AIR_PX
		// Read again for each scroller: the one inside it may have just moved it.
		const at = node.getBoundingClientRect()
		const room = bottom - top
		const tall = at.height > room
		// A tall one counts as seen from anywhere in the upper half: asking for
		// the very top would be the runaway above, in a stuck box that starts lower.
		if (at.top >= top - 1 && (tall ? at.top <= top + room / 2 : at.bottom <= bottom)) continue
		scroller.scrollTop += tall ? at.top - top : at.top - (top + (room - at.height) / 2)
	}
}

/** How far everything around the element is scrolled, as one number to compare. */
const scrolledBy = (scrollers: Element[]): number => scrollers.reduce((sum, scroller) => sum + scroller.scrollTop, 0)

/**
 * Reveal `node` now and keep it in view while the page settles. `onPlaced`
 * runs once, on the next frame. Returns stop.
 *
 * For the first moment every frame is checked, whatever moved it: the gallery
 * scrolls itself while a post slides in. After that it is brought back only
 * when it moved and nothing scrolled, which is content arriving above it. So
 * a reader who scrolls by a way that sends no input event (a screen reader)
 * is left alone too.
 */
export function holdInView(node: HTMLElement, onPlaced?: () => void): () => void {
	let frame = 0
	let placed = false
	let readerMoved = false
	const started = performance.now()

	const release = (): void => {
		readerMoved = true
		READER_INPUT.forEach((type) => window.removeEventListener(type, release, { capture: true }))
	}
	READER_INPUT.forEach((type) => window.addEventListener(type, release, { capture: true, passive: true }))

	let scrollers = scrollersOf(node)
	revealElement(node, scrollers)
	let top = node.getBoundingClientRect().top
	let scrolled = scrolledBy(scrollers)

	const check = (): void => {
		if (!placed) {
			placed = true
			onPlaced?.()
		}
		const age = performance.now() - started
		if (readerMoved || age > HOLD_MS || !node.isConnected) return release()
		const pushed = scrolledBy(scrollers) === scrolled && Math.abs(node.getBoundingClientRect().top - top) > 1
		if (age < PLACING_MS || pushed) {
			// Which boxes scroll can change with the layout. Only asked again here,
			// so a settled page costs a few reads a frame.
			scrollers = scrollersOf(node)
			revealElement(node, scrollers)
		}
		top = node.getBoundingClientRect().top
		scrolled = scrolledBy(scrollers)
		frame = requestAnimationFrame(check)
	}
	frame = requestAnimationFrame(check)

	return () => {
		cancelAnimationFrame(frame)
		release()
	}
}
