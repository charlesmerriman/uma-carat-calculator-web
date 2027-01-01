import { useEffect, useLayoutEffect, useRef } from "react"
import { useMotionCode } from "../../motion/play"
import { usePhoneOddsHidden } from "../../hooks/usePhoneOddsHidden"
import { loadPlanRipple } from "./plannerMotion"

/**
 * The planner's rows roll to their new figures (planRipple.ts). Nothing of it is
 * fetched or run under None.
 *
 * Hand it whatever the rows are drawn from: the roll starts in the same frame as
 * the change, before the browser paints, so a new number never flashes up first.
 */
export function usePlanRipple(resources: unknown, stagedBanners: unknown, ownedCopies: unknown): void {
	const module = useMotionCode(loadPlanRipple)
	const ripple = useRef<ReturnType<NonNullable<typeof module>["createPlanRipple"]> | null>(null)

	useEffect(() => {
		if (!module) return
		const playing = module.createPlanRipple()
		ripple.current = playing
		return () => {
			ripple.current = null
			playing.stop()
		}
	}, [module])

	// The phone's odds come and go by a press of their own, and the ripple has to have seen them.
	const { hidden } = usePhoneOddsHidden()
	useLayoutEffect(() => ripple.current?.changed(), [resources, stagedBanners, ownedCopies, hidden])
}
