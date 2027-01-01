import { useLayoutEffect, useRef, type RefObject } from "react"
import { useMotionCode } from "../play"
import type { createCounts } from "./countsLand"

const loadCountsLand = () => import("./countsLand")

/** The Collection's counts roll as they change (countsLand.ts). `isImporting` while the import panel is open. */
export function useCountsLand(root: RefObject<HTMLElement | null>, drawnFrom: string, isImporting: boolean): void {
	const motion = useMotionCode(loadCountsLand)
	const counts = useRef<ReturnType<typeof createCounts> | null>(null)
	useLayoutEffect(() => {
		if (!motion || !root.current) return
		const made = (counts.current = motion.createCounts(root.current))
		return () => {
			made.stop()
			counts.current = null
		}
	}, [motion, root])
	useLayoutEffect(() => counts.current?.follow(isImporting), [motion, drawnFrom, isImporting])
}
