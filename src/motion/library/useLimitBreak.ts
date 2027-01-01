import { useEffect, useLayoutEffect, useRef, type RefObject } from "react"
import { useMotionCode } from "../play"

const loadLimitBreak = () => import("./limitBreak")

/**
 * Another limit break rolls the numbers and slides the switch, and so does whatever else
 * turns a table of numbers into another: an uma's star level, Compare's scenario, level and mood.
 * Returns what to call as one is picked, before the state that draws it.
 *
 * Only a press plays. Numbers that change by themselves (the Collection loading),
 * under a dragged slider, or because Compare's columns moved up are there at once.
 *
 * `within` names what holds all the parts, round `root` or `root` itself;
 * `shown` is whatever the numbers are drawn from. `unlocks`: a number that wasn't there
 * before has just been earned, and lands with a bounce. Without it, it is simply there.
 */
export function useLimitBreak(root: RefObject<HTMLElement | null>, within: string, shown: string | number | null, unlocks = true): () => void {
	const motion = useMotionCode(loadLimitBreak)
	const isPicked = useRef(false)

	useLayoutEffect(() => {
		const parts = root.current?.closest<HTMLElement>(within)
		if (motion && parts) {
			if (isPicked.current) motion.playLimitBreak(parts, unlocks)
			else motion.landLimitBreak(parts)
		}
		isPicked.current = false
	}, [motion, root, within, shown, unlocks])
	useEffect(() => {
		const parts = root.current?.closest<HTMLElement>(within)
		return () => {
			if (motion && parts) motion.landLimitBreak(parts)
		}
	}, [motion, root, within])

	return () => {
		const parts = root.current?.closest<HTMLElement>(within)
		if (!motion || !parts) return
		motion.noticeLimitBreak(parts)
		isPicked.current = true
	}
}
