import type { MouseEvent } from "react"

/**
 * "Skip to content", the first thing Tab reaches on every page with the
 * navbar: it takes the keyboard past the bar (13 to 15 presses of Tab on the
 * planner's pages) to the page's <main id="content">. Out of sight until it
 * has the focus.
 *
 * It moves the focus itself instead of following its #content: a changed hash
 * is a navigation to the router, which would add a step to Back and count as
 * a new page for the scroll reset. In the navbar's own box, fixed to the
 * window, so no page's layout has it (nor the ad network's, which finds its
 * places by the children of <main>).
 */
function toContent(event: MouseEvent<HTMLAnchorElement>): void {
	const main = document.getElementById("content")
	if (!main) return
	event.preventDefault()
	// It starts right under the pinned bar already; its own top must not be pulled to the window's.
	main.focus({ preventScroll: true })
}

export const SkipLink = () => (
	<a
		href="#content"
		onClick={toContent}
		className="btn btn-main sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-10 focus:px-4 focus:py-2"
	>
		Skip to content
	</a>
)
