import { EASE_OUT, afterAnswer, canPlay } from "../play"

/**
 * EVERY SIMULATED RUN LEAVES ITS LINE. At "Run again" the line that just ended
 * turns from the run's colour to the grey of the ones before it, and when the new
 * run needs more room, the whole chart glides from the old scale to the new one.
 *
 * The chart is drawn on its new scale and stretched back to the old one, so it is
 * drawn once and one layer does it all, the new run's start with it.
 */

const GLIDE_MS = 340
const SETTLE_MS = 240

/** In the layout effect of the new run's first drawing. Returns what ends it. */
export function settle(chart: HTMLElement, { shift, grow }: { shift: number; grow: number }): () => void {
	const past = chart.querySelector<SVGSVGElement>("[data-run-past]")
	const last = past?.lastElementChild
	if (!past || !last || !canPlay()) return () => {}

	const old = `translateY(${shift}px) scaleY(${grow})`
	const isGliding = Math.abs(shift) > 0.5 || Math.abs(grow - 1) > 0.005
	// As it was while it ran, over its grey self.
	const bright = past.cloneNode(false) as SVGSVGElement
	bright.removeAttribute("data-run-past")
	bright.classList.replace("text-gray-400", "text-brand")
	bright.append(last.cloneNode(true))
	const [line, dot] = bright.querySelectorAll("path")
	line.setAttribute("stroke-width", "2.5")
	dot.setAttribute("stroke-width", "10")
	past.after(bright)
	if (isGliding) Object.assign(chart.style, { transformOrigin: "0 0", transform: old })

	const animations: Animation[] = []
	const callOff = afterAnswer(() => {
		chart.style.transform = ""
		if (isGliding) animations.push(chart.animate([{ transform: old }, { transform: "none" }], { duration: GLIDE_MS, easing: EASE_OUT }))
		const fade = bright.animate([{ opacity: 1 }, { opacity: 0 }], { duration: SETTLE_MS, easing: "ease-out", fill: "forwards" })
		animations.push(fade)
		fade.finished.then(() => bright.remove(), () => {})
	})
	return () => {
		callOff()
		for (const one of animations) one.cancel()
		chart.style.transform = ""
		bright.remove()
	}
}
