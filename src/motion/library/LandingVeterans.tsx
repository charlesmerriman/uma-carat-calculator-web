import { useLayoutEffect, useRef, type ReactNode, type RefObject } from "react"
import { BeforeChange } from "../BeforeChange"
import { useVeteransLand } from "./useVeteransLand"

/**
 * Round the veterans' list: what joins it comes in, what leaves it leaves a gap that closes
 * (veteransLand.ts). `veterans` is who it is drawn from, before any search or filter.
 *
 * While the import panel stands over the list nothing plays: it does as the panel closes, from the
 * list as it was before the import. `wasEmptyRef` says there was no list before this one.
 */
export function LandingVeterans({ veterans, list, isImporting, wasEmptyRef, children }: {
	veterans: unknown
	list: RefObject<HTMLElement | null>
	isImporting: boolean
	wasEmptyRef: RefObject<boolean>
	children: ReactNode
}) {
	const motion = useVeteransLand()
	const waiting = useRef<(() => void) | null>(null)
	const look = motion && (() => {
		const play = waiting.current ?? (list.current ? motion.beforeLanding(list.current) : null)
		return () => {
			waiting.current = isImporting ? play : null
			if (!isImporting) play?.()
		}
	})
	useLayoutEffect(() => {
		if (!wasEmptyRef.current) return
		wasEmptyRef.current = false
		waiting.current = () => list.current && motion?.comeIn(list.current)
		// As the list comes up, and never again for it.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [])
	useLayoutEffect(() => {
		if (isImporting) return
		waiting.current?.()
		waiting.current = null
	}, [isImporting])
	return <BeforeChange on={veterans} look={look}>{children}</BeforeChange>
}
