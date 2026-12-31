import { useEffect, useLayoutEffect, useRef, type RefObject } from "react"
import { useFullOnly } from "../play"

const loadLimitBreak = () => import("./limitBreak")

/**
 * Another limit break rolls the numbers and slides the switch, on Full.
 * Returns what to call as one is picked, before the state that draws it.
 *
 * Only a press plays. Numbers that change by themselves (the Collection loading),
 * under a dragged slider, or because Compare's columns moved up are there at once.
 *
 * `within` names what holds all the parts, round `root` or `root` itself;
 * `shown` is whatever the numbers are drawn from.
 */
export function useLimitBreak(root: RefObject<HTMLElement | null>, within: string, shown: string | number): () => void {
	const motion = useFullOnly(loadLimitBreak)
	const isPicked = useRef(false)

	useLayoutEffect(() => {
		const parts = root.current?.closest<HTMLElement>(within)
		if (motion && parts) (isPicked.current ? motion.playLimitBreak : motion.landLimitBreak)(parts)
		isPicked.current = false
	}, [motion, root, within, shown])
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
