import { useCallback, useEffect, useRef, type ReactNode, type RefCallback, type RefObject } from "react"
import { useMaxCode } from "../motion/play"
import { pageLoaderUp } from "../services/pageWait"
import { OguriSpinner } from "./OguriSpinner"

/**
 * Something is loading: Oguri, in the middle of whatever it is, and the words a
 * screen reader hears. Every loading state on the site is one of these three.
 *
 *  - "page"  a page, or a whole tab of one. She is in the middle of the screen
 *            under the navbar, wherever on the page this is (index.css, "LOADING").
 *            Inside a `data-oguri-below` she is in the middle of what is empty
 *            under it instead (PvP, whose event card fills the middle of the screen).
 *  - "panel" a window, a panel or a section that has nothing else in it yet. She
 *            is in the middle of the box; give it the content's height where that
 *            is known, so nothing moves when it lands.
 *  - "row"   one line of a window or a column that is otherwise there. Small, with
 *            the words beside her.
 *
 * Not for an icon inside a button or a field: at 16px her face is a smudge.
 */

type OguriLoadingProps = {
	in: "page" | "panel" | "row"
	/** What is on its way. Read out always, and shown in a row. */
	children: ReactNode
	/** Shows a page's words too, under her. */
	said?: boolean
	/** A panel's height, a row's text, or a page's box with no navbar over it. */
	className?: string
	/** useOguriLeaves, for a page: she hops off when it is ready. */
	ref?: RefCallback<HTMLImageElement>
}

/** The turn of a page's loader that has just gone, for the one that takes its place in the same moment. */
let turn: { startTime: CSSNumberish; at: number } | null = null
const SAME_MOMENT_MS = 100

/**
 * A page often waits twice: for the app's data, then for its own. Each wait draws
 * a loader of its own, in the same spot, so the second goes on with the first
 * one's turn and the two look like one. It also makes her time on screen the
 * whole wait's, which is what the hop asks (motion/oguriLeaves.ts).
 */
function keepTurning(spinner: HTMLImageElement | null): () => void {
	// The test DOM has no animations, and with them on None neither has she.
	const spin = spinner?.getAnimations?.()[0]
	if (spin && turn && performance.now() - turn.at < SAME_MOMENT_MS) spin.startTime = turn.startTime
	turn = null
	return () => {
		const startTime = spinner?.getAnimations?.()[0]?.startTime
		turn = startTime == null ? null : { startTime, at: performance.now() }
	}
}

/**
 * Inside a `data-oguri-below` (PvP's part under the tabs): how far down her own box
 * she starts, so she is halfway between the bottom of what is right above that part
 * (the tabs) and the bottom of the window. From the tabs and not from her box: a
 * tab's code and its data each have a loader, and only one of the two has a row of
 * switches over it. On a phone the part starts under the screen's edge, and she waits
 * near its top. Scrolling is the stylesheet's (`[data-oguri-below]`, index.css).
 */
const LEAST_GAP = 24
function keepBelow(spinner: HTMLImageElement | null): () => void {
	const part = spinner?.closest<HTMLElement>("[data-oguri-below]")
	const her = spinner?.parentElement
	const box = her?.parentElement
	if (!part || !her || !box) return () => {}
	const place = () => {
		const tabs = part.previousElementSibling?.getBoundingClientRect().bottom ?? 0
		const top = (tabs + window.innerHeight - her.offsetHeight) / 2
		// Her box may start under the pinned tabs, on a page scrolled down.
		const from = Math.max(box.getBoundingClientRect().top, tabs)
		her.style.setProperty("--her-down", `${Math.max(top - from, LEAST_GAP)}px`)
	}
	place()
	// What is above can still grow (a guide's course map, the page's first words). The test DOM has no ResizeObserver.
	const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(place)
	if (part.parentElement) observer?.observe(part.parentElement)
	return () => observer?.disconnect()
}

const loadOguriEats = () => import("../motion/max/oguriEats")

/** On Max she stops turning after a few seconds and has a carrot (motion/max/oguriEats.ts). */
function useLongWait(where: OguriLoadingProps["in"], herRef: RefObject<HTMLImageElement | null>) {
	const eats = useMaxCode(loadOguriEats)
	useEffect(() => {
		if (!eats || where !== "page") return
		let clear = () => {}
		// A wait after another wait is one long one: she goes on with the turn of the last (keepTurning).
		const startTime = herRef.current?.getAnimations?.()[0]?.startTime
		const up = typeof startTime === "number" ? performance.now() - startTime : 0
		const timer = window.setTimeout(() => {
			if (herRef.current) clear = eats.oguriEats(herRef.current)
		}, Math.max(0, eats.LONG_WAIT_MS - up))
		return () => {
			window.clearTimeout(timer)
			clear()
		}
	}, [eats, where, herRef])
}

export function OguriLoading({ in: where, children, said = false, className, ref }: OguriLoadingProps) {
	const herRef = useRef<HTMLImageElement | null>(null)
	useLongWait(where, herRef)
	const attach = useCallback<RefCallback<HTMLImageElement>>((spinner) => {
		herRef.current = spinner
		const stopPlacing = keepBelow(spinner)
		const letGo = keepTurning(spinner)
		const gone = ref?.(spinner)
		const down = pageLoaderUp()
		return () => {
			gone?.()
			letGo()
			stopPlacing()
			down()
		}
	}, [ref])

	if (where === "row") {
		return (
			<div role="status" className={`flex items-center justify-center gap-2 ${className ?? "text-sm text-gray-400"}`}>
				<OguriSpinner size="sm" />
				<span>{children}</span>
			</div>
		)
	}
	if (where === "page") {
		return (
			<div role="status" aria-live="polite" data-oguri-page="" className={`oguri-page ${className ?? ""}`.trim()}>
				<div className="oguri-page__her">
					<OguriSpinner ref={attach} />
					{/* Out of the flow: what is in the middle of the screen is her. */}
					<span className={said ? "absolute left-1/2 top-full mt-3 w-max -translate-x-1/2 text-sm text-gray-400" : "sr-only"}>{children}</span>
				</div>
			</div>
		)
	}
	return (
		<div role="status" className={`flex items-center justify-center ${className ?? "min-h-40"}`}>
			<OguriSpinner />
			<span className="sr-only">{children}</span>
		</div>
	)
}
