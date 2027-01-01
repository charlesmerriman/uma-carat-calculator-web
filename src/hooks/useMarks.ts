import { useEffect } from "react"
import { useMotionCode } from "../motion/play"

const loadMarks = () => import("../motion/marks")

/** Once, for the whole site: unless Animations are on None, the mark of the open tab slides to the one pressed (motion/marks.ts). */
export function useMarks(): void {
	const marks = useMotionCode(loadMarks)
	useEffect(() => marks?.watchMarks(), [marks])
}
