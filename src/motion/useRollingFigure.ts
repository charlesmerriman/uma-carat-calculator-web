import { useLayoutEffect, useMemo, type RefObject } from "react"
import { useFullOnly } from "./play"

export const loadRoll = () => import("./roll")

/**
 * One number that rolls whenever it changes, on Full. How to draw it: motion/roll.ts.
 * It rolls off screen too: for a single number that costs less than measuring
 * where it is in the frame that answers a press.
 */
export function useRollingFigure(figure: RefObject<HTMLElement | null>, value: number): void {
	const roll = useFullOnly(loadRoll)
	const roller = useMemo(() => roll?.createRoller(), [roll])
	useLayoutEffect(() => {
		if (figure.current) roller?.play([{ figures: [figure.current], delay: 0 }])
	}, [roller, figure, value])
	useLayoutEffect(() => () => roller?.stop(), [roller])
}
