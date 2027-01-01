import { pageLoaderUp } from "../services/pageWait"
import { onceASession } from "./onceASession"
import { canPlay, inWindow } from "./play"
import "./oguriLeaves.css"

/**
 * THE LOADER LEAVES. The page is there and usable; a copy of the spinning Oguri
 * finishes the turn she was in, crouches, hops and drops off the bottom of the
 * screen. The whole run is handed to the browser at once, so a page still busy
 * with its first moments doesn't hold her up, and she is `inert`: nobody waits.
 */

/** Where she was as the loader went away. */
export interface LastSeen {
	x: number
	y: number
	/** How far round she was, in degrees. */
	angle: number
	src: string
	/** On Max, after a long wait: her at her carrot, upright (motion/max/oguriEats.ts). */
	eating?: HTMLElement
}

const TURN_MS = 380
const CROUCH_MS = 260
/** This far into the crouch, she is off. */
const HOP_AFTER_MS = 170
const HOP_MS = 640

/** Up for less than this and she was hardly seen: no hop, and the place's turn is kept for later. */
const SEEN_MS = 400

/** Read while the loader is still on the page. Null when she wasn't there to be seen. */
export function lookAt(spinner: HTMLImageElement): LastSeen | null {
	// The middle of the box is the one point her turning doesn't move.
	const box = spinner.getBoundingClientRect()
	// Under a phone's screen, on PvP: nobody saw her, so she keeps the place's hop too.
	if (!inWindow(box)) return null
	const spin = spinner.getAnimations()[0]
	const turn = Number(spin?.effect?.getComputedTiming().duration)
	// By the clock, not the animation's own time, which stood still while the page was being drawn.
	const at = typeof spin?.startTime === "number" ? performance.now() - spin.startTime : 0
	if (at < SEEN_MS) return null
	const middle = { x: box.left + box.width / 2, y: box.top + box.height / 2, src: spinner.src }
	const eating = spinner.parentElement?.querySelector<HTMLElement>(".oguri-eats")
	if (eating) return { ...middle, angle: 360, eating }
	return { ...middle, angle: turn > 0 ? ((at % turn) / turn) * 360 : 0 }
}

export function oguriLeaves({ x, y, angle, src, eating }: LastSeen): void {
	const box = document.createElement("div")
	box.className = "oguri-leaves"
	box.inert = true
	box.setAttribute("aria-hidden", "true")
	const [shadow, body, face] = [document.createElement("i"), document.createElement("b"), document.createElement("img")]
	face.src = src
	face.alt = ""
	body.append(eating ?? face)
	box.append(shadow, body)
	Object.assign(box.style, { left: `calc(${x}px - 2.5rem)`, top: `calc(${y}px - 2.5rem)` })
	document.body.append(box)

	// Upright already at her carrot, so there is no turn to finish.
	const turnMs = eating ? 0 : TURN_MS
	if (!eating) {
		face.animate(
			[{ transform: `rotate(${angle}deg)` }, { transform: "rotate(372deg)", offset: 0.75 }, { transform: "rotate(360deg)" }],
			{ duration: turnMs, easing: "ease-out" }
		)
	}
	body.animate(
		[{ transform: "none" }, { transform: "scale(1.14, 0.8)", offset: 0.55 }, { transform: "scale(0.94, 1.1)", offset: 0.8 }, { transform: "none" }],
		{ duration: CROUCH_MS, delay: turnMs, easing: "ease-in-out" }
	)
	shadow.animate([{ transform: "scale(0.7)" }, { transform: "scale(1.1)", offset: 0.45 }, { transform: "scale(0)" }], { duration: 420, delay: turnMs })
	const hop = box.animate(
		[
			{ transform: "none", easing: "cubic-bezier(0.1, 0.7, 0.4, 1)" },
			{ transform: "translateY(-74px)", offset: 0.42, easing: "cubic-bezier(0.6, 0, 0.9, 0.6)" },
			{ transform: `translateY(${window.innerHeight - y + 60}px)` },
		],
		{ duration: HOP_MS, delay: turnMs + HOP_AFTER_MS }
	)
	const down = pageLoaderUp()
	const gone = () => {
		box.remove()
		down()
	}
	hop.finished.then(gone, gone)
}

/** Once a session for each place, and never in a tab nobody is looking at. Asking uses it up. */
export const mayLeave = (place: string): boolean => canPlay() && onceASession(`oguri-left:${place}`)
