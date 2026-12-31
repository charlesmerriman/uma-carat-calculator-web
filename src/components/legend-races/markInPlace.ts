import { flushSync } from "react-dom"

/**
 * Mark her and keep her tile where it is on the screen. The Marked chart above
 * the batches grows or shrinks with a mark, which would slide the next uma out
 * from under the finger. `flushSync` draws the new page at once, so how far the
 * button moved can be measured and scrolled back. The page turns the browser's
 * own version of this off (`overflow-anchor`, DailyLegendRaces): Safari may not
 * have it, no browser does it at the top of a page, and both would move twice.
 *
 * `motion` is told before the change and, by what it returns, once everything is in its place.
 */
export function markInPlace(button: HTMLElement, mark: () => void, motion?: (button: HTMLElement) => (() => void) | undefined): void {
	// Before `motion`, which writes to the page: measured after that, it would be laid out once more.
	const before = button.getBoundingClientRect().top
	const play = motion?.(button)
	flushSync(mark)
	scrollBack(button, before)
	play?.()
}

function scrollBack(button: HTMLElement, before: number): void {
	// Unmarked while only the marked ones are shown: her tile is gone.
	if (!button.isConnected) return
	const moved = button.getBoundingClientRect().top - before
	if (moved === 0) return
	// The shell's inner box scrolls on desktop and the window on a phone (hooks/useBackToTop.ts).
	let scroller = button.parentElement
	while (scroller && !(/auto|scroll/.test(getComputedStyle(scroller).overflowY) && scroller.scrollHeight > scroller.clientHeight)) {
		scroller = scroller.parentElement
	}
	;(scroller ?? window).scrollBy({ top: moved, behavior: "instant" })
}
