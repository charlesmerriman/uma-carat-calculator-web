import { useLayoutEffect, useRef, type RefObject } from "react"
import { useMotionCode } from "./play"

const loadRollingFigures = () => import("./rollingFigures")

/**
 * Every `data-figure` inside `root` rolls when it changes (rollingFigures.ts). Call it
 * where the figures are drawn: it looks at them after each drawing, which is also
 * what lets `root` come later than the component.
 */
export function useRollingFigures(root: RefObject<HTMLElement | null>): void {
	const module = useMotionCode(loadRollingFigures)
	const figures = useRef<ReturnType<NonNullable<typeof module>["createRollingFigures"]> | null>(null)

	useLayoutEffect(() => {
		if (!module || !root.current) return
		figures.current ??= module.createRollingFigures(root.current)
		figures.current.changed()
	})
	// A layout effect too: a passive one would clean up after the next has been made.
	useLayoutEffect(() => () => {
		figures.current?.stop()
		figures.current = null
	}, [module])
}
