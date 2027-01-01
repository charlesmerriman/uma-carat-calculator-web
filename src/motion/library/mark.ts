import "./mark.css"

/**
 * What marks a card or an uma as the player's own, landing on her picture: a
 * limit break's diamond, a star, the count of spare copies. One look for it
 * whether an import brings it (colourIn.ts) or a press does (marksLand.ts).
 */

export const MARK_MS = 260
export const MARK_LANDS: Keyframe[] = [
	{ transform: "scale(0.6)", opacity: 0 },
	{ transform: "scale(1.08)", opacity: 1, offset: 0.7 },
	{ transform: "none", opacity: 1 },
]

const LIGHT_MS = 420
/** One pass of light over a picture. Put `box` on it; `play` starts it. */
export function passOfLight(delay: number): { box: HTMLElement; play: () => Animation } {
	const [box, streak] = [document.createElement("span"), document.createElement("span")]
	box.className = "colour-light"
	box.setAttribute("aria-hidden", "true")
	box.append(streak)
	// Over as it leaves the picture: further on, it would play where nobody sees it.
	return { box, play: () => streak.animate([{ transform: "none" }, { transform: "translateX(310%)" }], { duration: LIGHT_MS, delay }) }
}
