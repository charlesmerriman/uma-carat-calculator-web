import "./ring.css"

const CLOSE_MS = 560
/** How far into it the ring is shut. */
export const SHUT = 0.55

/**
 * A RING CLOSING IN round what was just answered: a count on pity, the box a
 * simulated run ended in. Moved and faded and nothing else: a line that draws
 * itself is painted again by the page in every frame of it, and on a slow phone
 * those are the frames that go missing.
 *
 * `style` says where in `place` it lies, its corners and its colour. It fades once shut.
 */
export function closeRing(place: HTMLElement, style: Partial<CSSStyleDeclaration>, from: number): Animation {
	const ring = document.createElement("span")
	ring.className = "close-ring"
	ring.setAttribute("aria-hidden", "true")
	Object.assign(ring.style, style)
	place.append(ring)
	const closing = shut(ring, { from })
	const gone = () => ring.remove()
	closing.finished.then(gone, gone)
	return closing
}

/** The same for a ring that is on the page already. It `stays` until the end, if the real thing takes over from it there. */
export const shut = (ring: HTMLElement, { from, stays = false }: { from: number; stays?: boolean }): Animation =>
	ring.animate(
		[
			{ transform: `scale(${from})`, opacity: 0 },
			{ transform: "none", opacity: 1, offset: SHUT },
			{ transform: "none", opacity: stays ? 1 : 0 },
		],
		{ duration: CLOSE_MS, easing: "ease-out", fill: "both" }
	)
