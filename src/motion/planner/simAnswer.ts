import { afterAnswer, canPlay } from "../play"
import { shut } from "../ring"
import "./simAnswer.css"

/**
 * THE BOX A SIMULATED RUN ENDED IN. The ring that closes round a count on pity
 * closes round this one and stays, and the line of the row's own card lights once.
 * Both are on the page already, unseen (PullSimulator.tsx): only moved and faded here.
 * Call it in the layout effect that drew the box; what it returns ends it at once.
 */
export function ringAnswer(root: HTMLElement): (() => void) | undefined {
	const box = root.querySelector<HTMLElement>("[data-landed]")
	const layer = root.querySelector<HTMLElement>("[data-answer-ring]")
	const ring = layer?.firstElementChild as HTMLElement | null | undefined
	const scroller = root.parentElement
	if (!box || !layer || !ring || !scroller || !canPlay()) return
	box.dataset.ringWaits = ""
	const running: Animation[] = []
	/** The box has its own ring from here on. */
	const end = () => { delete box.dataset.ringWaits }
	const callOff = afterAnswer(() => {
		const [at, frame, view] = [box, layer, scroller].map((one) => one.getBoundingClientRect())
		// Scrolled out of sight on a phone: nobody would see where it lands.
		if (at.top < view.top || at.bottom > view.bottom) return end()
		Object.assign(ring.style, {
			left: `${at.left - frame.left}px`,
			top: `${at.top - frame.top}px`,
			width: `${at.width}px`,
			height: `${at.height}px`,
			borderWidth: "2px",
			borderRadius: getComputedStyle(box).borderRadius,
			background: "color-mix(in oklab, currentColor 15%, transparent)",
		})
		const closing = shut(ring, { from: 2.1, stays: true })
		const over = () => {
			closing.cancel()
			end()
		}
		closing.finished.then(over, () => {})
		running.push(closing)
		for (const light of root.querySelectorAll("[data-own-light]")) {
			running.push(light.animate([{ opacity: 0 }, { opacity: 1, offset: 0.3 }, { opacity: 0 }], { duration: 520, delay: 200, easing: "ease-out" }))
		}
	})
	return () => {
		callOff()
		for (const one of running) one.cancel()
		end()
	}
}
