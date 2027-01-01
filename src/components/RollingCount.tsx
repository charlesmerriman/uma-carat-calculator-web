import { useRef } from "react"
import { useRollingFigure } from "../motion/useRollingFigure"

/** One count that rolls when it changes, for a page with a few of them. Why the null: motion/roll.ts. */
export function RollingCount({ value, className }: { value: number; className?: string }) {
	const ref = useRef<HTMLSpanElement>(null)
	useRollingFigure(ref, value)
	return <span ref={ref} data-figure="" className={className}>{value.toLocaleString("en-US")}{null}</span>
}
