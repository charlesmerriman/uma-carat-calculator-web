import { useCallback, useEffect, useLayoutEffect, useRef } from "react"
import { useMotionCode, whenIdle } from "../../motion/play"

const loadMarkUma = () => import("../../motion/legend/markUma")
const loadOrderUmas = () => import("../../motion/legend/orderUmas")

/** Called just before a change to the page, with what was pressed. What it gives back is called once the page has changed. */
export type BeforeMark = (button: HTMLElement, uma: number) => (() => void) | undefined

/**
 * A marked uma's picture flies to her place at the top
 * (motion/legend/markUma.ts). Always the same function, since every tile on the
 * page is handed it and none is drawn again for it.
 */
export function useMarkMotion(): BeforeMark {
	const motion = useMotionCode(loadMarkUma)
	const latest = useRef(motion)
	useLayoutEffect(() => { latest.current = motion }, [motion])
	useEffect(() => () => motion?.cutOff(), [motion])
	// After every draw, for whoever was marked since. A new card's picture must not be fetched inside the press itself.
	useEffect(() => motion ? whenIdle(motion.fetchPictures) : undefined)
	return useCallback((button, uma) => latest.current?.beforeMark(button, uma), [])
}

type BeforeDays = (pressed: HTMLElement) => (() => void) | undefined

/** Two marked umas slide past each other and their days turn over (motion/legend/orderUmas.ts). */
export function useOrderMotion(): BeforeDays {
	const motion = useMotionCode(loadOrderUmas)
	return (arrow) => motion?.beforeOrder(arrow)
}

/** Another goal picked for a marked uma: her bar, and everyone's behind it. */
export function useGoalMotion(): BeforeDays {
	const motion = useMotionCode(loadOrderUmas)
	return (field) => motion?.beforeGoal(field)
}
