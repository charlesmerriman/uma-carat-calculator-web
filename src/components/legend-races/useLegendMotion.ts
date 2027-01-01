import { useCallback, useEffect, useLayoutEffect, useRef } from "react"
import { useFullOnly, whenIdle } from "../../motion/play"

const loadMarkUma = () => import("../../motion/legend/markUma")
const loadOrderUmas = () => import("../../motion/legend/orderUmas")

/** Called just before a change to the page, with what was pressed. What it gives back is called once the page has changed. */
export type BeforeMark = (button: HTMLElement, uma: number) => (() => void) | undefined

/**
 * With Animations on Full, a marked uma's picture flies to her place at the top
 * (motion/legend/markUma.ts). Always the same function, since every tile on the
 * page is handed it and none is drawn again for it.
 */
export function useMarkMotion(): BeforeMark {
	const motion = useFullOnly(loadMarkUma)
	const latest = useRef(motion)
	useLayoutEffect(() => { latest.current = motion }, [motion])
	useEffect(() => () => motion?.cutOff(), [motion])
	// After every draw, for whoever was marked since. A new card's picture must not be fetched inside the press itself.
	useEffect(() => { if (motion) whenIdle(motion.fetchPictures) })
	return useCallback((button, uma) => latest.current?.beforeMark(button, uma), [])
}

/** With Animations on Full, two marked umas slide past each other and their days turn over (motion/legend/orderUmas.ts). */
export function useOrderMotion(): (arrow: HTMLElement) => (() => void) | undefined {
	const motion = useFullOnly(loadOrderUmas)
	return (arrow) => motion?.beforeOrder(arrow)
}
