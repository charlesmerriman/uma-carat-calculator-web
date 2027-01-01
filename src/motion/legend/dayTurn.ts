import "../roll.css"
import "./orderUmas.css"

/**
 * A DATE THAT TURNS OVER like a flip calendar: each part that changed, the year,
 * the month or the day, turns once as a whole, and the rest stands still. Up to a
 * later day, down to an earlier one. (The number roller turns digit by digit,
 * through every digit between, which is right for an amount and wrong for a day.)
 *
 * The overlay is the roller's, over text that stays in place: roll.ts says why.
 */

const TURN_MS = 380
const DELAY_MS = 200
/** Each part this much after the one before it. */
const STEP_MS = 70
const TURN_EASE = "cubic-bezier(0.3, 0.9, 0.3, 1)"
/** One line on the strip, in roll.css too. */
const LINE_EM = 1.25

export interface DayTurn {
	/** Builds the parts and turns the ones that changed; none, and the old day just goes. `digit` is `digitWidth`. */
	start: (isDay: string, digit: number) => Animation[]
	end: () => void
}

/** Whether "2027/4/1" comes after "2027/2/22". */
const isLater = (is: string[], was: string[]) => {
	const at = is.findIndex((part, index) => part !== was[index])
	return Number(is[at]) > Number(was[at])
}

/** How wide one of its digits is: they all are as wide. A read, so before anything is written. */
export function digitWidth(figure: HTMLElement): number {
	const digit = document.createRange()
	digit.setStart(figure.firstChild!, 0)
	digit.setEnd(figure.firstChild!, 1)
	return digit.getBoundingClientRect().width
}

/**
 * The date as it was, standing over whatever the page writes there until `start`. `figure` is `data-figure`,
 * drawn `{date}{null}`. Until then it is one piece of text and no parts, for the frame that answers the press.
 */
export function holdDay(figure: HTMLElement, wasDay: string): DayTurn {
	const overlay = document.createElement("span")
	overlay.className = "roll day-turn"
	overlay.setAttribute("aria-hidden", "true")
	overlay.textContent = wasDay
	figure.append(overlay)
	figure.dataset.rolls = figure.dataset.rolling = ""
	const end = () => {
		overlay.remove()
		delete figure.dataset.rolls
		delete figure.dataset.rolling
	}
	return {
		end,
		start: (isDay, digit) => {
			if (isDay === wasDay) {
				end()
				return []
			}
			const { cells, moves } = partsOf(wasDay.split("/"), isDay.split("/"), digit)
			overlay.replaceChildren(...cells)
			return moves.map(({ element, from, to, turn }) =>
				element.animate([{ transform: from }, { transform: to }], { duration: TURN_MS, delay: DELAY_MS + turn * STEP_MS, easing: TURN_EASE, fill: "both" }))
		},
	}
}

/** A cell for each part of the date, and what has to move in them. */
function partsOf(was: string[], is: string[], digit: number) {
	const later = isLater(is, was)
	const moves: Array<{ element: HTMLElement; from: string; to: string; turn: number }> = []
	let turn = 0
	/** How much wider everything before this part was, in digits. */
	let wider = 0
	const cells = is.map((part, index) => {
		const cell = document.createElement("i")
		if (wider !== 0) moves.push({ element: cell, from: `translateX(${wider * digit}px)`, to: "none", turn: turn - 1 })
		if (index > 0) cell.append("/")
		if (part === was[index]) {
			cell.append(part)
			return cell
		}
		const window = cell.appendChild(document.createElement("i"))
		window.style.width = `${part.length * digit}px`
		const strip = window.appendChild(document.createElement("b"))
		strip.textContent = later ? `${was[index]}\n${part}` : `${part}\n${was[index]}`
		const [first, second] = ["none", `translateY(${-LINE_EM}em)`]
		moves.push({ element: strip, from: later ? first : second, to: later ? second : first, turn })
		turn += 1
		wider += was[index].length - part.length
		return cell
	})
	return { cells, moves }
}
