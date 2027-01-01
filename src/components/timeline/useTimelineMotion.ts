import { useCallback, useEffect, useRef, type RefObject } from "react"
import { useMaxCode, useMotionCode } from "../../motion/play"

const loadMotion = () => import("../../motion/timeline")
const loadRowOpens = () => import("../../motion/max/rowOpens")

/** The count's two numbers ("Showing 60 of 192"). */
const figuresIn = (controls: HTMLElement | null) => [...(controls?.querySelectorAll<HTMLElement>("[data-figure]") ?? [])]

/**
 * The Timeline's animations: a search that settles the list and a staged
 * banner that flies to the Calculator (src/motion/timeline/), and on Max a
 * compact row that grows into its card (src/motion/max/rowOpens.ts). On None,
 * and until the code is here, every call does nothing.
 *
 * The search and the row look at the list twice: a handler asks before it
 * changes anything, and `afterDraw` plays the rest once the new list is on the page.
 * The functions never change, so the rows that hold one are not drawn again
 * (TimelineRowView).
 */
export function useTimelineMotion(list: RefObject<HTMLElement | null>, controls: RefObject<HTMLElement | null>) {
	const motion = useMotionCode(loadMotion)
	const rowOpens = useMaxCode(loadRowOpens)
	const current = useRef(motion)
	const opens = useRef(rowOpens)
	const pending = useRef<(() => void) | null>(null)
	useEffect(() => {
		current.current = motion
		motion?.count(figuresIn(controls.current))
		return () => motion?.landFlights()
	}, [motion, controls])

	useEffect(() => { opens.current = rowOpens }, [rowOpens])

	const beforeSettle = useCallback((held: string | null): void => {
		if (list.current) pending.current = current.current?.beforeSettle(list.current, held) ?? null
	}, [list])
	const beforeRowOpens = useCallback((rowKey: string): void => {
		if (list.current) pending.current = opens.current?.beforeRowOpens(list.current, rowKey) ?? null
	}, [list])
	const staged = useCallback((button: HTMLElement): void => current.current?.flyToCalculator(button), [])
	/** In a layout effect of every draw, after whatever scrolls the list. */
	const afterDraw = useCallback((): void => {
		const play = pending.current
		pending.current = null
		play?.()
		current.current?.count(figuresIn(controls.current))
	}, [controls])

	return { rolls: motion !== null, beforeSettle, beforeRowOpens, staged, afterDraw }
}
