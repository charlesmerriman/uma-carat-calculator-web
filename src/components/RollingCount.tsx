import { useRef } from "react"
import { useRollingFigure } from "../motion/useRollingFigure"

/** One count that rolls when it changes, for a page with a few of them. Why the null: motion/roll.ts. */
export function RollingCount({ value, on, duration, className }: { value: number; on?: string; duration?: number; className?: string }) {
	const ref = useRef<HTMLSpanElement>(null)
	useRollingFigure(ref, value, { on, duration })
	return <span ref={ref} data-figure="" className={className}>{value.toLocaleString("en-US")}{null}</span>
}
