import { useCallback, useEffect, useRef, type RefObject } from "react"
import { useFullOnly } from "../../motion/play"

const loadMotion = () => import("../../motion/timeline")

/** The count's two numbers ("Showing 60 of 192"). */
const figuresIn = (controls: HTMLElement | null) => [...(controls?.querySelectorAll<HTMLElement>("[data-figure]") ?? [])]

/**
 * The Timeline's two animations (src/motion/timeline/), on Full alone: a
 * search that settles the list, and a staged banner that flies to the
 * Calculator. On None and Some, and until the code is here, every call does
 * nothing.
 *
 * The first looks at the list twice: a handler asks before it changes
 * anything, and `afterDraw` plays the rest once the new list is on the page.
 * The functions never change, so the rows that hold one are not drawn again
 * (TimelineRowView).
 */
export function useTimelineMotion(list: RefObject<HTMLElement | null>, controls: RefObject<HTMLElement | null>) {
	const motion = useFullOnly(loadMotion)
	const current = useRef(motion)
	const pending = useRef<(() => void) | null>(null)
	useEffect(() => {
		current.current = motion
		motion?.count(figuresIn(controls.current))
		return () => motion?.landFlights()
	}, [motion, controls])

	const beforeSettle = useCallback((held: string | null): void => {
		if (list.current) pending.current = current.current?.beforeSettle(list.current, held) ?? null
	}, [list])
	const staged = useCallback((button: HTMLElement): void => current.current?.flyToCalculator(button), [])
	/** In a layout effect of every draw, after whatever scrolls the list. */
	const afterDraw = useCallback((): void => {
		const play = pending.current
		pending.current = null
		play?.()
		current.current?.count(figuresIn(controls.current))
	}, [controls])

	return { isFull: motion !== null, beforeSettle, staged, afterDraw }
}
