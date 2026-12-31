import { useEffect, useLayoutEffect } from "react"
import { motionMode, useFullMotion } from "../services/motionStore"

/**
 * The animations' code once it is here. An arrival is one moment: a hook that
 * fetched it on the way in would start one after its page was seen without it. So
 * a list fetches it, and a page that opens before it is here opens as it always has.
 */
let here: typeof import("../motion/library/pages") | null = null
const loadPages = () => import("../motion/library/pages").then((loaded) => (here = loaded))
const motion = () => (motionMode() === "full" ? here : null)

/**
 * With Animations on Full, a tile's picture flies into its page's header, and home
 * again (motion/library/tileFlight.ts). Not useFullOnly: that one keeps the code as
 * state, and a whole page would be drawn a second time as it opens, for something
 * its drawing doesn't use.
 */
function useTileFlight(): void {
	const full = useFullMotion()
	useEffect(() => {
		if (!full) return
		let left = false
		let stop: (() => void) | undefined
		loadPages().then((loaded) => {
			if (!left) stop = loaded.watch()
		}, () => {})
		return () => {
			left = true
			stop?.()
		}
	}, [full])
	useLayoutEffect(() => () => motion()?.liftOff(), [])
}

/** On a list's grid, which is drawn a moment after its page when the catalogue is asked for again. */
export function useTilesDrawn(): void {
	useTileFlight()
	useLayoutEffect(() => motion()?.landOnList(), [])
}

/** On a detail page, as its header is drawn. */
export function useHeroArrival(id: number): void {
	useTileFlight()
	useLayoutEffect(() => {
		motion()?.landOnPage()
	}, [id])
}
