import { useEffect, useLayoutEffect, useRef } from "react"
import { useLocation, useNavigationType } from "react-router-dom"
import { TIMELINE_FOCUS_PARAM } from "../utils/timelineFocus"
import { SELECTORS_CAMPAIGN_PARAM } from "../utils/selectorsFocus"
import { COMMENT_PARAM } from "../utils/commentLink"

/**
 * One scroll position per page, instead of one shared by the whole site.
 *
 * A router navigation is a `history.pushState`, and the browser deliberately
 * does NOT reset scroll for those — it only manages scroll for real document
 * loads and for back/forward. Nothing here used to reset it either, so the
 * offset you were at when you clicked a nav link was still the offset you
 * landed on. On desktop that was worse than a coincidence: at the `app-shell`
 * breakpoint the calculator, timeline and selectors are the same
 * `overflow-y-auto` div (it belongs to the LAYOUT route in
 * views/ApplicationViews.tsx, which never remounts when the outlet swaps), so
 * the three pages shared one scrollport object and one `scrollTop`.
 *
 * The rule: back and forward return you to where that history entry was left,
 * and a page you've already been on keeps your place when you come back to it
 * by a link (the team, 2026-10-30: keep the scroll position on every page). A link that
 * names something else on the page (another event, a deep link) starts fresh, at
 * the top or its target, and so does a page you haven't seen. A reload forgets
 * it all, which is the quick way back to the top.
 *
 * TWO SCROLLERS, AND WHICH IS LIVE DEPENDS ON THE VIEWPORT. Below the
 * `app-shell` breakpoint (>=64rem wide AND >=32rem tall) every page scrolls the
 * document; at or above it, /app is a fixed-height frame and the div inside it
 * scrolls instead. `window.scrollTo` is therefore a no-op on desktop /app — the
 * same trap hooks/useBackToTop.ts documents. Rather than work out which one is
 * live on every navigation, both are read and both are written: the dormant one
 * is always at 0, so touching it costs nothing and cannot be wrong.
 */

/** Matches the `data-app-scroller` attribute set in views/ApplicationViews.tsx. */
export const APP_SCROLLER_SELECTOR = "[data-app-scroller]"

/**
 * The history entry whose scroll a page has taken over, if any.
 *
 * A page that animates its own layout change can't have the scroller jumped
 * under it mid-animation, which is what the Back restore below would do. The
 * PvP gallery is the one user: opening or closing a post reshapes the whole
 * feed, and it scrolls in step with that (GalleryView, `KeepRowInPlace`).
 * Keyed by the entry, so a claim that somehow outlives its navigation can
 * never swallow the next one.
 */
let claimedKey: string | null = null

/**
 * Leave this navigation's scroll alone: the page is moving it itself. Call it
 * from a layout effect (or componentDidUpdate) of the same commit, which runs
 * before this hook's, since React runs a child's layout effects before its
 * parents'.
 */
export function claimScrollRestore(key: string): void {
	claimedKey = key
}

type Offsets = {
	/** The document scroller — every page below the `app-shell` breakpoint. */
	doc: number
	/** The app shell's internal scroller — /app at or above that breakpoint. */
	app: number
}

const TOP: Offsets = { doc: 0, app: 0 }

/**
 * Where each history entry was left.
 *
 * Keyed by `location.key` (the history ENTRY) rather than by pathname: reaching
 * /app/timeline twice from two different places is two entries a reader can sit
 * at two different depths in, and back is expected to restore the one they came
 * from. Module scope so it survives route remounts; bounded by the number of
 * entries in one session's history, at two numbers each.
 */
const positions = new Map<string, Offsets>()

/**
 * Where each PAGE was left, for coming back by a link, and the query string it
 * had then. A link back with none (the navbar) or the same one means "that
 * page". One with another means "something else on it".
 */
const pages = new Map<string, { offsets: Offsets; search: string }>()

/**
 * Query params that mean "a deep link chose where this page opens".
 *
 * Both are stripped from the URL once their target is on screen (see
 * Timeline.tsx), which is a same-pathname REPLACE — handled by the
 * same-pathname guard below, not by this.
 */
const FOCUS_PARAMS = [TIMELINE_FOCUS_PARAM, SELECTORS_CAMPAIGN_PARAM]

function readOffsets(): Offsets {
	const app = document.querySelector<HTMLElement>(APP_SCROLLER_SELECTOR)
	return { doc: window.scrollY, app: app ? app.scrollTop : 0 }
}

function applyOffsets(offsets: Offsets): void {
	window.scrollTo(0, offsets.doc)
	const app = document.querySelector<HTMLElement>(APP_SCROLLER_SELECTOR)
	if (app) app.scrollTop = offsets.app
}

// About a second and a half of frames: long enough for a page to fetch and lay
// out what the saved offset sits in.
const SETTLE_FRAMES = 90

const READER_INPUT = ["wheel", "touchstart", "pointerdown", "keydown"] as const

const reached = (now: number, goal: number): boolean => Math.abs(now - goal) <= 1

/**
 * Apply `offsets` now and keep trying until they stick: a page lays out late
 * (the Timeline grows window by window, the PvP page waits on a fetch), so the
 * first try gets clamped against a page still shorter than it's about to be.
 * Anything the reader does ends it: it must never pull them back. Returns stop.
 */
function settle(offsets: Offsets): () => void {
	let frame = 0
	let frames = 0
	const stop = (): void => {
		cancelAnimationFrame(frame)
		READER_INPUT.forEach((type) => window.removeEventListener(type, stop, { capture: true }))
	}
	const attempt = (): void => {
		applyOffsets(offsets)
		const now = readOffsets()
		frames += 1
		if (frames >= SETTLE_FRAMES || (reached(now.doc, offsets.doc) && reached(now.app, offsets.app))) stop()
		else frame = requestAnimationFrame(attempt)
	}
	READER_INPUT.forEach((type) => window.addEventListener(type, stop, { capture: true, passive: true }))
	attempt()
	return stop
}

function hasFocusTarget(search: string): boolean {
	const params = new URLSearchParams(search)
	return FOCUS_PARAMS.some((name) => params.has(name))
}

// The build-time render (entry-server.ts) runs this component tree through
// renderToString, where React warns that useLayoutEffect does nothing. Neither
// effect runs on the server, so swapping the import is the whole fix.
const useIsomorphicLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect

/**
 * Call once, from a component inside the router that never unmounts (App).
 */
export function useScrollReset(): void {
	const { key, pathname, search, hash } = useLocation()
	const navigationType = useNavigationType()

	// Where the reader currently is, sampled as they scroll...
	const latest = useRef<Offsets>(TOP)
	// ...and which entry that sample belongs to, so it can be filed under the
	// page being LEFT rather than the one arriving.
	const liveKey = useRef(key)
	const livePathname = useRef(pathname)
	const liveSearch = useRef(search)
	// A restore still settling. In a ref, not the effect's cleanup: a page
	// rewriting its own URL mid-restore re-runs the effect, and must not end it.
	const stopSettling = useRef<(() => void) | null>(null)

	useEffect(() => {
		// Writes a ref, never state, so there is nothing to throttle: this costs a
		// property assignment per scroll event and re-renders nothing.
		const sample = (): void => {
			latest.current = readOffsets()
		}

		// `capture: true` is load-bearing, for the reason spelled out in
		// useBackToTop: scroll events do not bubble, so a plain window listener
		// would hear the document and go permanently silent on desktop, where an
		// inner div is what moves. The capture phase still runs window -> target
		// for a non-bubbling event.
		window.addEventListener("scroll", sample, { passive: true, capture: true })
		return () => window.removeEventListener("scroll", sample, { capture: true })
	}, [])

	useIsomorphicLayoutEffect(() => {
		// File the outgoing entry's position before this one takes over. Taken from
		// the live sample rather than measured now: by the time this runs the new
		// route has already rendered, and a shorter page will have clamped the
		// number we wanted to save.
		if (liveKey.current !== key) {
			positions.set(liveKey.current, latest.current)
		}
		const previousPathname = livePathname.current
		if (previousPathname !== pathname) {
			pages.set(previousPathname, { offsets: latest.current, search: liveSearch.current })
			stopSettling.current?.()
		}
		liveKey.current = key
		livePathname.current = pathname
		liveSearch.current = search

		// The page has this one (see claimScrollRestore). The outgoing entry is
		// still filed above, so Forward and Back elsewhere keep working.
		const claimed = claimedKey === key
		claimedKey = null
		if (claimed) return

		// Back/forward: return to where this entry was left. Nothing saved means
		// the first entry of the session, which the browser has already placed.
		if (navigationType === "POP") {
			const saved = positions.get(key)
			if (!saved) return
			latest.current = saved
			stopSettling.current = settle(saved)
			return
		}

		// A deep link owns its own landing — #hash anchors on /faq,
		// ?focus= / ?campaign= on the timeline and selectors. Yanking those to the
		// top is exactly the regression this hook must not introduce.
		if (hash !== "" || hasFocusTarget(search)) return

		// Same page, different query string: a page rewriting its own URL (the
		// focus-param strip) is not a navigation the reader made. This is also
		// what makes the first render a no-op, since there is no previous page.
		if (pathname === previousPathname) return

		// Back on a page by a link that doesn't name anything else on it. One to a
		// comment (utils/commentLink.ts) does, and it starts at the top like any new
		// page: its thread is a few requests away, so it isn't in FOCUS_PARAMS,
		// which would leave the reader at the last page's offset until it lands.
		const page = new URLSearchParams(search).has(COMMENT_PARAM) ? undefined : pages.get(pathname)
		if (page && (search === "" || search === page.search)) {
			latest.current = page.offsets
			stopSettling.current = settle(page.offsets)
			return
		}

		// Kept in step with the DOM so the next stash records the top rather than
		// the offset of whatever page was open before this one.
		latest.current = TOP
		applyOffsets(TOP)
	}, [key, navigationType, pathname, search, hash])
}
