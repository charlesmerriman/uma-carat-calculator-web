import { canPlay } from "./play"
import { createRoller } from "./roll"

/**
 * THE FIGURES OF ONE PANEL OR PAGE, rolled by one roller whenever they change.
 * Which those are the markup says (`data-figure`, see roll.ts), and they may come
 * and go. Only the ones in the window roll, without the page ever being measured.
 *
 * Under someone's typing they change at once, as the planner's rows do: a number
 * typed by hand is a new number at each digit.
 */
export function createRollingFigures(root: HTMLElement) {
	// A panel inside this one may have a roller of its own, and a figure answers to one.
	root.dataset.figures = ""
	const roller = createRoller()
	const watched = new Set<HTMLElement>()
	const onScreen = new Set<HTMLElement>()
	let isTyped = false

	const observer = new IntersectionObserver((entries) => {
		for (const { target, isIntersecting } of entries) {
			const figure = target as HTMLElement
			if (isIntersecting) {
				if (!onScreen.has(figure)) roller.learn([figure])
				onScreen.add(figure)
			} else {
				onScreen.delete(figure)
				roller.forget([figure])
			}
		}
	})

	const watch = () => {
		for (const figure of watched) {
			if (root.contains(figure)) continue
			observer.unobserve(figure)
			watched.delete(figure)
			onScreen.delete(figure)
			roller.forget([figure])
		}
		for (const figure of root.querySelectorAll<HTMLElement>("[data-figure]")) {
			if (watched.has(figure) || figure.closest("[data-figures]") !== root) continue
			watched.add(figure)
			observer.observe(figure)
		}
	}

	// A switch and a pick list send `input` too, without a kind. A paste is one change, like a press.
	const note = (event: Event) => {
		const kind = (event as InputEvent).inputType
		isTyped = !!kind && kind !== "insertFromPaste"
	}
	const forget = () => {
		isTyped = false
	}
	document.addEventListener("input", note, true)
	document.addEventListener("keydown", forget, true)
	document.addEventListener("pointerdown", forget, true)
	watch()

	return {
		/** Call in a layout effect, once the figures say something new. */
		changed(): void {
			watch()
			if (isTyped || !canPlay()) roller.learn(onScreen)
			else roller.play([{ figures: onScreen, delay: 0 }])
			isTyped = false
		},

		stop(): void {
			document.removeEventListener("input", note, true)
			document.removeEventListener("keydown", forget, true)
			document.removeEventListener("pointerdown", forget, true)
			observer.disconnect()
			roller.stop()
			delete root.dataset.figures
		},
	}
}
