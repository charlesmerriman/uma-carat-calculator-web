import { useLayoutEffect, useRef, type RefObject } from "react"
import { useMotionCode } from "../play"
import type { createMarks } from "./marksLand"

const loadMarks = () => import("./marksLand")

/**
 * The diamonds or stars added in a tile's small panel land on its picture, in
 * the Collection's grids. `open` is the tile whose panel it is, and
 * `level` how many marks that one has: only a change made there plays.
 */
export function useMarksLand(list: RefObject<HTMLElement | null>, open: number | null, level: number): void {
	const motion = useMotionCode(loadMarks)
	const marks = useRef<ReturnType<typeof createMarks> | null>(null)
	const last = useRef({ open, level })
	useLayoutEffect(() => {
		if (!motion || !list.current) return
		const made = (marks.current = motion.createMarks(list.current))
		return () => {
			made.stop()
			marks.current = null
		}
	}, [motion, list])
	useLayoutEffect(() => {
		const was = last.current
		last.current = { open, level }
		// Closing the panel doesn't cut it off.
		if (open !== null && open === was.open && level !== was.level) marks.current?.play(open, was.level, level)
	}, [open, level])
}
