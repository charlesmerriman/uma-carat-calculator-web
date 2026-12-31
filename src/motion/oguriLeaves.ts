import { canPlay } from "./play"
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
}

const TURN_MS = 380
const CROUCH_MS = 260
/** Into the crouch, she is off. */
const HOP_AFTER_MS = TURN_MS + 170
const HOP_MS = 640

/** Read while the loader is still on the page. */
export function lookAt(spinner: HTMLImageElement): LastSeen | null {
	// The middle of the box is the one point her turning doesn't move.
	const box = spinner.getBoundingClientRect()
	if (box.width === 0) return null
	const spin = spinner.getAnimations()[0]
	const turn = Number(spin?.effect?.getComputedTiming().duration)
	// By the clock, not the animation's own time, which stood still while the page was being drawn.
	const at = typeof spin?.startTime === "number" ? performance.now() - spin.startTime : 0
	return { x: box.left + box.width / 2, y: box.top + box.height / 2, angle: turn > 0 ? ((at % turn) / turn) * 360 : 0, src: spinner.src }
}

export function oguriLeaves({ x, y, angle, src }: LastSeen): void {
	const box = document.createElement("div")
	box.className = "oguri-leaves"
	box.inert = true
	box.setAttribute("aria-hidden", "true")
	const [shadow, body, face] = [document.createElement("i"), document.createElement("b"), document.createElement("img")]
	face.src = src
	face.alt = ""
	body.append(face)
	box.append(shadow, body)
	Object.assign(box.style, { left: `calc(${x}px - 2.5rem)`, top: `calc(${y}px - 2.5rem)` })
	document.body.append(box)

	face.animate(
		[{ transform: `rotate(${angle}deg)` }, { transform: "rotate(372deg)", offset: 0.75 }, { transform: "rotate(360deg)" }],
		{ duration: TURN_MS, easing: "ease-out" }
	)
	body.animate(
		[{ transform: "none" }, { transform: "scale(1.14, 0.8)", offset: 0.55 }, { transform: "scale(0.94, 1.1)", offset: 0.8 }, { transform: "none" }],
		{ duration: CROUCH_MS, delay: TURN_MS, easing: "ease-in-out" }
	)
	shadow.animate([{ transform: "scale(0.7)" }, { transform: "scale(1.1)", offset: 0.45 }, { transform: "scale(0)" }], { duration: 420, delay: TURN_MS })
	const hop = box.animate(
		[
			{ transform: "none", easing: "cubic-bezier(0.1, 0.7, 0.4, 1)" },
			{ transform: "translateY(-74px)", offset: 0.42, easing: "cubic-bezier(0.6, 0, 0.9, 0.6)" },
			{ transform: `translateY(${window.innerHeight - y + 60}px)` },
		],
		{ duration: HOP_MS, delay: HOP_AFTER_MS }
	)
	const gone = () => box.remove()
	hop.finished.then(gone, gone)
}

const SESSION_KEY = "oguri-left"
/** For a browser that refuses to keep it: once for this page's life. */
let left = false

/** Once a session, and never in a tab nobody is looking at. Asking uses it up. */
export function mayLeave(): boolean {
	if (!canPlay()) return false
	try {
		if (sessionStorage.getItem(SESSION_KEY)) return false
		sessionStorage.setItem(SESSION_KEY, "1")
		return true
	} catch {
		const first = !left
		left = true
		return first
	}
}
