import { useCallback, useLayoutEffect, useRef, type RefCallback, type RefObject } from "react"
import { useFullOnly } from "../motion/play"
import type { LastSeen } from "../motion/oguriLeaves"

const loadOguriLeaves = () => import("../motion/oguriLeaves")

/**
 * With Animations on Full, the loader hops off once a session when the page it
 * stood in for is ready (motion/oguriLeaves.ts). `loader` goes on the loader's
 * OguriSpinner, and `next` on the one that takes its place while the page's code is
 * still on its way: she doesn't leave over that. `ready` is the page's data being
 * there: not an error, and not a page with a loader of its own.
 */
export function useOguriLeaves(ready: boolean): { loader: RefCallback<HTMLImageElement>; next: RefObject<HTMLImageElement | null> } {
	const oguri = useFullOnly(loadOguriLeaves)
	const seen = useRef<LastSeen | null>(null)
	const next = useRef<HTMLImageElement>(null)
	// React lets go of a ref while the element is still on the page, which is the last chance to look.
	const loader = useCallback<RefCallback<HTMLImageElement>>((spinner) => () => {
		seen.current = (spinner && oguri?.lookAt(spinner)) ?? null
	}, [oguri])
	// After every render, so what was seen counts for the change that took the loader
	// away and never for a later one (the reader left for another page meanwhile).
	useLayoutEffect(() => {
		const last = seen.current
		seen.current = null
		if (ready && last && !next.current && oguri?.mayLeave()) oguri.oguriLeaves(last)
	})
	return { loader, next }
}
