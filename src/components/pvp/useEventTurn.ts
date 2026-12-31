import { useLayoutEffect, useRef, type RefObject } from "react"
import { useFullOnly } from "../../motion/play"
import type { Way } from "../../motion/pvp/eventTurn"

const loadEventTurn = () => import("../../motion/pvp/eventTurn")

/**
 * With Animations on Full, Previous and Next turn the event's header like a page
 * (motion/pvp/eventTurn.ts). Call what this returns just before the event changes,
 * and from nothing else that changes it: the picker and a link go anywhere, so
 * they have no way to turn.
 */
export function useEventTurn(header: RefObject<HTMLElement | null>, event: string | null): (way: Way) => void {
	const turnEvent = useFullOnly(loadEventTurn)?.turnEvent
	const going = useRef<Way | null>(null)
	useLayoutEffect(() => {
		const way = going.current
		going.current = null
		return way && turnEvent && header.current ? turnEvent(header.current, way) : undefined
		// The event is what turns, and the code for it was here before the press.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [event])
	return (way) => {
		going.current = way
	}
}
