import { useLayoutEffect, useRef, type RefObject } from "react"
import { motionMode } from "../../services/motionStore"

/** How many new ones the bell has rung for on this device, or has shown since. The number and nothing else. */
const RUNG_KEY = "uma-planner-bell-rung"

function rungFor(): number {
	try {
		return Number(localStorage.getItem(RUNG_KEY)) || 0
	} catch {
		// Nothing can be kept here, so every page would ring for the same ones: none does.
		return Infinity
	}
}

/** The clapper, the bell's first line, is the last of it to come to rest. */
function atRest({ target, currentTarget }: Event): void {
	if (!(target instanceof Element && target.matches("path:first-child"))) return
	const bell = currentTarget as HTMLElement
	delete bell.dataset.rings
	bell.removeEventListener("animationend", atRest)
}

/** `before`: what this bell showed until now. */
function ring(bell: HTMLElement, unread: number, before: number): void {
	const rung = rungFor()
	if (unread < rung) delete bell.dataset.rings
	if (unread > rung && motionMode() !== "none") {
		// The number that is already there grows; one that wasn't arrives.
		bell.dataset.rings = before > 0 ? "again" : "first"
		bell.addEventListener("animationend", atRest)
	}
	if (unread === rung) return
	try {
		localStorage.setItem(RUNG_KEY, String(unread))
	} catch {
		// rungFor() says what happens then.
	}
}

/**
 * THE BELL RINGS ONCE FOR WHAT IS NEW (pieces.css): when the count is higher than
 * the last one seen here, whether it grew while the page was open or while they
 * were away. The next page, and the tab beside it, find it rung already.
 *
 * The bar holds one bell for a computer and one for a phone. The one that is out
 * of sight neither rings nor says that it has.
 */
export function useRing(button: RefObject<HTMLButtonElement | null>, unread: number): void {
	const shown = useRef(0)
	useLayoutEffect(() => {
		const bell = button.current
		if (!bell || bell.getClientRects().length === 0) return
		ring(bell, unread, shown.current)
		shown.current = unread
	}, [button, unread])
}
