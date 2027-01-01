import { useCallback, useLayoutEffect, useRef, type RefCallback } from "react"
import { useMotionCode } from "../motion/play"
import type { LastSeen } from "../motion/oguriLeaves"

const loadOguriLeaves = () => import("../motion/oguriLeaves")

/**
 * Unless Animations are on None, a page's loader hops off when what it stood in for is
 * ready: once a session for each `place`, and only if she was up long enough to be
 * seen (motion/oguriLeaves.ts). What it gives back goes on the page's OguriLoading.
 * `ready` is the content being there: not an error. Call it in the component that
 * draws the loader, so leaving the page takes both away and she doesn't hop.
 * Never for a loader inside a window or a panel.
 */
export function useOguriLeaves(place: string, ready: boolean): RefCallback<HTMLImageElement> {
	const oguri = useMotionCode(loadOguriLeaves)
	const seen = useRef<LastSeen | null>(null)
	// React lets go of a ref while the element is still on the page, which is the last chance to look.
	const loader = useCallback<RefCallback<HTMLImageElement>>((spinner) => () => {
		seen.current = (spinner && oguri?.lookAt(spinner)) ?? null
	}, [oguri])
	// After every render, so what was seen counts for the change that took the loader
	// away and never for a later one (the reader left for another page meanwhile).
	useLayoutEffect(() => {
		const last = seen.current
		seen.current = null
		if (!ready || !last || !oguri) return
		// The page's code, or its own data, is still on its way, and another of her is up for that.
		if (document.querySelector("[data-oguri-page]")) return
		if (oguri.mayLeave(place)) oguri.oguriLeaves(last)
	})
	return loader
}
