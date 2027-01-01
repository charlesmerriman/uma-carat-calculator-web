import { EASE_OUT } from "./play"

/**
 * A GREEN TICK IS DRAWN: its disc comes, and the line goes down on it the way a pen
 * would. `tick` is the disc with the tick's own icon in it. One drawing for the whole
 * site, whatever it is that is done.
 */
const DISC_MS = 150
const LINE_MS = 240
/** The line, after its disc. */
const LINE_AFTER_MS = 60

/** Returns how to end it at once. */
export function drawTick(tick: HTMLElement, delay = 0): () => void {
	const disc = tick.animate([{ transform: "scale(0.6)", opacity: 0 }, { transform: "none", opacity: 1 }], { duration: DISC_MS, delay, easing: EASE_OUT, fill: "backwards" })
	const lines = [...tick.querySelectorAll<SVGElement>("path, polyline")]
	const drawn = lines.map((line) => {
		// Its length counts as 1, whatever it is.
		line.setAttribute("pathLength", "1")
		line.style.strokeDasharray = "1"
		return line.animate([{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { duration: LINE_MS, delay: delay + LINE_AFTER_MS, easing: "ease-out", fill: "backwards" })
	})
	const whole = () => {
		for (const line of lines) {
			line.removeAttribute("pathLength")
			line.style.strokeDasharray = ""
		}
	}
	drawn.at(-1)?.finished.then(whole, whole)
	return () => {
		for (const one of [disc, ...drawn]) one.cancel()
	}
}
