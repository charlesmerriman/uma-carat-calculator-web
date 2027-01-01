/**
 * Where the PvP page's pinned rows stick, measured.
 *
 * The page pins rows as it scrolls (the team, 2026-10-22): the event band
 * (Previous, the event, Next), the View tabs under it, and under those the
 * running-style tabs, the guide's side column, the gallery's open post and the
 * team builder's docked panels. Each sticks under the row above it, and those
 * rows change height with the breakpoint, the editors' fourth tab and a
 * phone's wrapping labels, so the offsets are measured here rather than
 * written down as rem values that drift out of step.
 *
 * THE EVENT BAND PINS FROM `md` UP (the team asked, the owner chose desktop
 * only, 2026-11-25). It scrolled away everywhere from 2026-11-24 (web #473)
 * because it held 52px of the screen for the whole read. On a phone it still
 * scrolls away: there it stacks two rows under the navbar, the View tabs and
 * the style tabs. Its computed `position` says which: sticky counts its
 * height into the line, static counts nothing. The page tabs that show at its
 * right end once the header has scrolled away (components/pvp/pvpTabs.ts) add
 * nothing to that height, so nothing below it moves when they do.
 *
 * Two scrolling set-ups (index.css, "app-shell"):
 *   desktop shell  the page scrolls an inner div that the navbar sits
 *                  outside of, so the band sticks at that div's top.
 *   otherwise      the document scrolls under the site's sticky navbar, so
 *                  the band (from md) sticks under the navbar, and on a phone
 *                  the View tabs do.
 * A sticky `top` counts from the scroller's top edge in both: the inner div's
 * in the shell, the viewport's in the document.
 *
 * The course map's stuck strip (CourseSection, "Stick to top") docks under
 * the band (or the navbar, on a phone), so while it is there the View tabs and everything under them stick
 * lower by its height: it is found by `data-course-stuck` and measured on the
 * `pvp-sticky-change` event its block sends when it docks or leaves.
 *
 * Sets on `root`, for everything inside it:
 *   --pvp-band-top    where the event band sticks (from md)
 *   --pvp-stick-line  the pinned band's bottom edge, or the top on a phone: where
 *                     the course strip docks
 *   --pvp-tabs-top    where the View tabs stick
 *   --pvp-below-tabs  the View tabs' bottom edge: where the rows under them stick
 *   --pvp-viewport-h  the scroller's visible height, so a pinned column can be
 *                     kept to what fits on screen
 * Read them with a fallback (`var(--pvp-below-tabs, 3.5rem)`): the first paint
 * comes before this effect.
 */

import { useEffect, type RefObject } from "react"
import { APP_SCROLLER_SELECTOR } from "./useScrollReset"
import { NAVBAR_REVEAL_EVENT, keepRowJumping, navbarRevealPx } from "./useNavbarReveal"

/** Sent on `window` by the course block when its strip docks, leaves or changes height. */
export const STICKY_CHANGE = "pvp-sticky-change"

/**
 * The shell's scroller (views/ApplicationViews.tsx) when it is the one
 * scrolling, else null: the document scrolls. The div is in the page at every
 * width but scrolls only in the desktop shell (its app-shell:overflow-auto,
 * from 64rem wide AND 32rem tall), so its computed overflow is the test, never
 * its presence. The course strip's dock measured from it whenever it existed,
 * so below the shell (a tablet, a short desktop window) its line scrolled away
 * with the page and Stick to top never docked (the team, 2026-12-07).
 */
export function shellScrollerOf(element: Element): HTMLElement | null {
	const scroller = element.closest<HTMLElement>(APP_SCROLLER_SELECTOR)
	return scroller !== null && /auto|scroll/.test(getComputedStyle(scroller).overflowY) ? scroller : null
}

export function usePvpStickyOffsets(
	root: RefObject<HTMLElement | null>,
	band: RefObject<HTMLElement | null>,
	tabs: RefObject<HTMLElement | null>,
	// The tabs render only once there is an event: re-run when they appear.
	hasTabs: boolean,
) {
	useEffect(() => {
		const rootElement = root.current
		const bandElement = band.current
		const tabsElement = tabs.current
		if (!rootElement || !bandElement || !tabsElement) return
		// Navbar.tsx marks its sticky wrapper; the PvP page doesn't own it.
		const navbar = document.querySelector<HTMLElement>("[data-sticky-navbar]")

		const update = () => {
			// Which set-up is live: the shell's inner scroller, or the document.
			const shellScroller = shellScrollerOf(rootElement)
			const shell = shellScroller !== null
			// In the shell the navbar is outside the scroller, so the top is its top.
			// Outside it the top is the navbar's pinned part, plus the phone's
			// wordmark row while scrolling up has brought it back (useNavbarReveal).
			const top = shell ? 0 : (navbar?.offsetHeight ?? 0) + navbarRevealPx()
			// The band pins from md only (its md:sticky); on a phone it scrolls away.
			const bandPinned = getComputedStyle(bandElement).position === "sticky"
			const line = top + (bandPinned ? bandElement.offsetHeight : 0)
			const stuck = document.querySelector<HTMLElement>("[data-course-stuck]")?.offsetHeight ?? 0
			const tabsTop = line + stuck
			const scroller = shell ? shellScroller : null
			rootElement.style.setProperty("--pvp-band-top", `${top}px`)
			rootElement.style.setProperty("--pvp-stick-line", `${line}px`)
			rootElement.style.setProperty("--pvp-tabs-top", `${tabsTop}px`)
			rootElement.style.setProperty("--pvp-below-tabs", `${tabsTop + tabsElement.offsetHeight}px`)
			rootElement.style.setProperty("--pvp-viewport-h", `${scroller?.clientHeight ?? window.innerHeight}px`)
		}

		update()
		const letRowFollow = keepRowJumping()
		// A size change of any of the three moves the offsets; a window resize
		// can also cross the shell breakpoint without resizing them.
		// No ResizeObserver (jsdom in the tests): the resize listener alone.
		const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(update)
		for (const element of [bandElement, tabsElement, navbar]) if (element) observer?.observe(element)
		window.addEventListener("resize", update)
		window.addEventListener(STICKY_CHANGE, update)
		window.addEventListener(NAVBAR_REVEAL_EVENT, update)
		return () => {
			letRowFollow()
			observer?.disconnect()
			window.removeEventListener("resize", update)
			window.removeEventListener(STICKY_CHANGE, update)
			window.removeEventListener(NAVBAR_REVEAL_EVENT, update)
		}
	}, [root, band, tabs, hasTabs])
}
