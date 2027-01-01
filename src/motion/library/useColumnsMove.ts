import { useLayoutEffect, useRef, type RefObject } from "react"
import { useMotionCode } from "../play"

const loadColumnsMove = () => import("./columnsMove")

/**
 * Compare's columns slide to their new places (columnsMove.ts). Returns what to call as a column is
 * added or taken away, before the state that draws it, with the place each column has now: null for
 * the new one. `shown` is what the columns are drawn from: changed any other way, they are there at once.
 */
export function useColumnsMove(root: RefObject<HTMLElement | null>, shown: string): (from: ReadonlyArray<number | null>) => void {
	const motion = useMotionCode(loadColumnsMove)
	const waiting = useRef<(() => void) | null>(null)
	useLayoutEffect(() => {
		waiting.current?.()
		waiting.current = null
	}, [shown])
	return (from) => {
		const page = root.current?.closest<HTMLElement>(".enc-page")
		const play = page && motion?.beforeColumns(page)
		waiting.current = play ? () => play(from) : null
	}
}
