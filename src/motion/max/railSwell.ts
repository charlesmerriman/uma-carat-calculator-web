import { canPlay } from "../play"

/**
 * THE LETTERS DOWN THE SIDE of the Encyclopedia's lists swell under the pointer and push
 * each other aside like a dock (library/useRail.ts). Only the glyphs move: what a press
 * hits is where it always was.
 */

/** The letter under the pointer is this much bigger again, and the ones within REACH pixels of it less and less. */
const GROW = 1.1
const REACH = 21
/** How much of the way up or down the swell goes in a 60th of a second. */
const RATE = 0.24
const FRAME_MS = 1000 / 60
/** As good as all the way up. */
const RESTS = 0.996
/** The swell's own area on one side of the pointer, and a good likeness of the error function: how far aside a letter is pushed. */
const AREA = 0.886
const erf = (x: number) => Math.tanh(1.2 * x + 0.12 * x ** 3)

/** Returns how to take it off again. */
export function swellUnderPointer(nav: HTMLElement): () => void {
	let letters: Array<{ button: HTMLElement; glyph: HTMLElement; middle: number }> = []
	let pointer = 0
	let isOver = false
	let strength = 0
	let frame = 0
	let before = 0

	const draw = (now: number) => {
		// By the clock: on a fast screen it would else be over in half the time.
		const share = 1 - (1 - RATE) ** Math.min(4, (now - before) / FRAME_MS)
		before = now
		strength += ((isOver ? 1 : 0) - strength) * share
		if (!isOver && strength < 0.004) strength = 0
		for (const { button, glyph, middle } of letters) {
			const way = (middle - pointer) / REACH
			const aside = GROW * strength * REACH * AREA * erf(way) * 0.8
			glyph.style.transform = strength ? `translateY(${aside}px) scale(${1 + GROW * strength * Math.exp(-(way ** 2))})` : ""
			// The tint stays round its own letter, wherever that is pushed.
			if (strength && button.hasAttribute("aria-current")) button.style.setProperty("--aside", `${aside}px`)
			else button.style.removeProperty("--aside")
		}
		// Still under a pointer that rests: nothing to draw until it moves on.
		frame = strength && (!isOver || strength < RESTS) ? requestAnimationFrame(draw) : 0
	}
	const wake = () => {
		if (frame) return
		before = performance.now()
		frame = requestAnimationFrame(draw)
	}
	const onMove = (event: PointerEvent) => {
		if (event.pointerType !== "mouse" || !canPlay()) return
		if (!isOver) {
			letters = [...nav.querySelectorAll("button")].flatMap((button) => {
				const glyph = button.firstElementChild
				return glyph instanceof HTMLElement ? [{ button, glyph, middle: button.offsetTop + button.offsetHeight / 2 }] : []
			})
			isOver = true
		}
		const at = event.clientY - nav.getBoundingClientRect().top
		// A press tells of a move as well: a hand at rest has nothing to draw in the frame that answers it.
		if (at === pointer && strength >= RESTS) return
		pointer = at
		wake()
	}
	const onLeave = () => {
		isOver = false
		if (strength) wake()
	}
	nav.addEventListener("pointermove", onMove)
	nav.addEventListener("pointerleave", onLeave)
	return () => {
		cancelAnimationFrame(frame)
		nav.removeEventListener("pointermove", onMove)
		nav.removeEventListener("pointerleave", onLeave)
		for (const { button, glyph } of letters) {
			glyph.style.transform = ""
			button.style.removeProperty("--aside")
		}
	}
}
