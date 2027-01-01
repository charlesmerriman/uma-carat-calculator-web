import { EASE_OUT, onceShown } from "./play"

/**
 * A GREEN TICK IS DRAWN: its disc comes, and the line goes down on it the way a pen
 * would. `tick` is the disc with the tick's own icon in it. One drawing for the whole
 * site, whatever it is that is done.
 */
const DISC_MS = 150
const LINE_MS = 240
/** The line, after its disc. */
const LINE_AFTER_MS = 60

/** The line alone, for a disc that comes some other way. Returns how to end it at once. */
export function drawLine(tick: Element, delay = 0): () => void {
	const lines = [...tick.querySelectorAll<SVGElement>("path, polyline")]
	const drawn = lines.map((line) => {
		// Its length counts as 1, whatever it is.
		line.setAttribute("pathLength", "1")
		line.style.strokeDasharray = "1"
		return line.animate([{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { duration: LINE_MS, delay, easing: "ease-out", fill: "backwards" })
	})
	const whole = () => {
		for (const line of lines) {
			line.removeAttribute("pathLength")
			line.style.strokeDasharray = ""
		}
	}
	drawn.at(-1)?.finished.then(whole, whole)
	return () => {
		for (const one of drawn) one.cancel()
	}
}

/** Returns how to end it at once. */
export function drawTick(tick: HTMLElement | SVGElement, delay = 0): () => void {
	const disc = tick.animate([{ transform: "scale(0.6)", opacity: 0 }, { transform: "none", opacity: 1 }], { duration: DISC_MS, delay, easing: EASE_OUT, fill: "backwards" })
	const endLine = drawLine(tick, delay + LINE_AFTER_MS)
	return () => {
		disc.cancel()
		endLine()
	}
}

/** The same for one that comes with what answers a press: out of sight until the answer is on the screen. Call it before the first frame. */
export function drawTickOnceShown(tick: HTMLElement | SVGElement, delay: number): () => void {
	let end = () => {}
	tick.style.opacity = "0"
	const show = () => { tick.style.opacity = "" }
	const callOff = onceShown(() => {
		show()
		end = drawTick(tick, delay)
	})
	return () => {
		callOff()
		show()
		end()
	}
}
