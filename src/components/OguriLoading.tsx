import { useCallback, type ReactNode, type RefCallback } from "react"
import { OguriSpinner } from "./OguriSpinner"

/**
 * Something is loading: Oguri, in the middle of whatever it is, and the words a
 * screen reader hears. Every loading state on the site is one of these three.
 *
 *  - "page"  a page, or a whole tab of one. She is in the middle of the screen
 *            under the navbar, wherever on the page this is (index.css, "LOADING").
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

export function OguriLoading({ in: where, children, said = false, className, ref }: OguriLoadingProps) {
	const attach = useCallback<RefCallback<HTMLImageElement>>((spinner) => {
		const letGo = keepTurning(spinner)
		const gone = ref?.(spinner)
		return () => {
			gone?.()
			letGo()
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
