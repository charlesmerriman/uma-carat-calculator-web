import { useLayoutEffect, useMemo, useRef, type RefObject } from "react"
import { useMotionCode } from "./play"

export const loadRoll = () => import("./roll")

/**
 * One number that rolls whenever it changes. How to draw it: motion/roll.ts.
 * It rolls off screen too: for a single number that costs less than measuring
 * where it is in the frame that answers a press.
 *
 * `on`: it only rolls for a change that comes with another one of these, and is there
 * at once for any other. What a list was asked for, the typed search left out.
 */
export function useRollingFigure(figure: RefObject<HTMLElement | null>, value: number, { on, duration }: { on?: string; duration?: number } = {}): void {
	const roll = useMotionCode(loadRoll)
	const roller = useMemo(() => roll?.createRoller(), [roll])
	const lastOn = useRef(on)
	useLayoutEffect(() => {
		const plays = on === undefined || on !== lastOn.current
		lastOn.current = on
		if (!figure.current) return
		if (plays) roller?.play([{ figures: [figure.current], delay: 0, duration }])
		else roller?.learn([figure.current])
	}, [roller, figure, value, on, duration])
	useLayoutEffect(() => () => roller?.stop(), [roller])
}
