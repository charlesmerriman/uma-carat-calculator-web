import { useEffect, useRef, type RefObject } from "react"
import { afterAnswer, canPlay } from "../play"

/**
 * A CARD THAT COMES UP BY ITSELF over the page (FinalsWin, StarPiecesReady). It is
 * never in the way of what someone came to do:
 *
 *   - it is there once its pictures are, and not at all when they take too long
 *   - a press anywhere, a key or a scroll ends it, and the press still does what it
 *     would have done: the page under it is never covered, locked or told to wait
 *   - a press on the card itself goes no further, so nobody hits what they can't see
 *   - it takes no focus, and leaves by itself
 */

/** Pictures later than this are late: the page goes on without the card. */
const LATE_MS = 1_500
/** Nobody aims at a card that is only just there. A press in this time was meant for the page. */
const SETTLE_MS = 450
const LEAVE_MS = 140

interface CardOptions {
	/** How long it stays, in ms. Longer under a mouse that rests on it. */
	stay: number
	/** It is on the page from now on. Returns how to stop what plays. */
	start: (card: HTMLElement) => () => void
	/** For a card nobody asked for: whoever has begun to press or type before it is there doesn't get it this time. */
	yields?: boolean
	gone: () => void
}

export function useCard(box: RefObject<HTMLElement | null>, options: CardOptions): { leave: () => void } {
	// What the last draw asked for, for listeners that are set once.
	const asked = useRef(options)
	useEffect(() => { asked.current = options })
	const leaving = useRef(() => {})

	useEffect(() => {
		const card = box.current
		if (!card) return
		if (!canPlay()) return asked.current.gone()
		let isOver = false
		let timer: ReturnType<typeof setTimeout> | undefined
		let callOff = () => {}
		let stop = () => {}
		const leave = () => {
			if (isOver) return
			isOver = true
			clearTimeout(timer)
			card.style.pointerEvents = "none"
			const out = card.animate([{ opacity: 1 }, { opacity: 0 }], { duration: LEAVE_MS, fill: "forwards" })
			const gone = () => asked.current.gone()
			out.finished.then(gone, gone)
		}
		leaving.current = leave
		const pressed = (event: Event) => {
			if (!(event.target instanceof Node && card.contains(event.target))) leave()
		}
		const stayOn = () => { timer = setTimeout(leave, asked.current.stay) }
		const rested = (event: PointerEvent) => { if (event.pointerType === "mouse") clearTimeout(timer) }
		const left = (event: PointerEvent) => { if (event.pointerType === "mouse" && !isOver) { clearTimeout(timer); stayOn() } }

		const listening = new AbortController()
		const listen = (pressed: (event: Event) => void) => {
			for (const type of ["pointerdown", "keydown", "wheel"]) window.addEventListener(type, pressed, { capture: true, passive: true, signal: listening.signal })
		}
		if (asked.current.yields) listen(() => {
			if (isOver || "here" in card.dataset) return
			isOver = true
			asked.current.gone()
		})
		const begin = () => {
			if (isOver) return
			if (document.hidden) return asked.current.gone()
			card.dataset.here = ""
			stop = asked.current.start(card)
			stayOn()
			// A frame on: the press that brought it is not one that ends it.
			callOff = afterAnswer(() => listen(pressed))
			card.addEventListener("pointerenter", rested, { signal: listening.signal })
			card.addEventListener("pointerleave", left, { signal: listening.signal })
			card.style.pointerEvents = "none"
			setTimeout(() => { if (!isOver) card.style.pointerEvents = "" }, SETTLE_MS)
		}
		// The test DOM can't decode.
		const pictures = [...card.querySelectorAll("img")].map((picture) => {
			picture.loading = "eager"
			return picture.decode?.()
		})
		const late = new Promise<"late">((resolve) => setTimeout(resolve, LATE_MS, "late"))
		// A picture that is missing altogether is no reason to leave the card out.
		void Promise.race([Promise.allSettled(pictures), late]).then((how) => {
			if (how === "late" && !isOver) asked.current.gone()
			else begin()
		})
		return () => {
			isOver = true
			clearTimeout(timer)
			callOff()
			listening.abort()
			stop()
		}
	}, [box])

	return { leave: () => leaving.current() }
}
