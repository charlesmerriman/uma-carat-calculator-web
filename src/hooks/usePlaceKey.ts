import { useLayoutEffect, useRef, type RefObject } from "react"
import { useFullOnly } from "../motion/play"
import type { Places } from "../motion/placeKey"

const loadPlaceKey = () => import("../motion/placeKey")

/** With Animations on Full, the navbar's key slides to the place that was opened (motion/placeKey.ts). `open` is its id. */
export function usePlaceKey(bar: RefObject<HTMLElement | null>, open: string | undefined): void {
	const placeKey = useFullOnly(loadPlaceKey)
	const last = useRef<{ place: string; places: Places | null } | null>(null)
	useLayoutEffect(() => {
		const before = last.current
		last.current = null
		if (placeKey && before?.places && open && before.place !== open) placeKey.slidePlaceKey(before.places, before.place, open)
		const element = bar.current
		// React runs this as the next place opens, before it touches the page below the bar.
		return () => {
			last.current = open && placeKey && element ? { place: open, places: placeKey.readPlaces(element) } : null
		}
	}, [bar, open, placeKey])
}
