import { inWindow } from "../play"

/**
 * RACES THAT COME IN BY THEMSELVES, from the folder watch or another device: each
 * one's square turns over from its number to who won it, in the order they were
 * run, a beat apart. Several that came in while the tab was hidden turn when the
 * player is back.
 */
export interface Arrived {
	/** Its ticket on the page. */
	row: HTMLElement
	race: number
}

const TURN_MS = 340
/** How much of the turn is behind it when the square stands on its edge, and the other face shows. */
const EDGE = 0.45
const APART_MS = 130
/** A new ticket starts a beat later, so the eye can drop a line. */
const NEXT_ROW_MS = 90
/** Twenty at once don't take longer than this to have set off. */
const MOST_MS = 1100
const FAR = "perspective(160px)"

/** A square with only its number, kept from before: the page has the winner in it by the time this is asked. */
let blank: Element | null = null

/** After every draw of the page. */
export function squaresDrawn(page: HTMLElement): void {
	blank = page.querySelector("[data-pips] > [data-blank]")?.cloneNode(true) as Element | undefined ?? blank
}

const squareOf = ({ row, race }: Arrived) => row.querySelector("[data-pips]")?.children[race - 1] as HTMLElement | undefined

/** When each ticket's last square shows its new face, for the figures that follow, and how to put it all in place. */
export function turnOver(arrived: readonly Arrived[], setOff: (run: () => void) => () => void): { shownAt: Map<HTMLElement, number>; stop: () => void } {
	const shownAt = new Map<HTMLElement, number>()
	const seen = arrived.flatMap((one) => {
		const square = squareOf(one)
		return square && inWindow(square.getBoundingClientRect()) ? [{ ...one, square }] : []
	})
	const apart = Math.min(APART_MS, MOST_MS / seen.length)
	let delay = 0
	// Everything read first.
	const turns = seen.map(({ row, race, square }, index) => {
		if (index > 0) delay += apart + (row === seen[index - 1].row ? 0 : NEXT_ROW_MS)
		shownAt.set(row, delay + TURN_MS * EDGE)
		const [is, all] = [square.getBoundingClientRect(), square.parentElement!.getBoundingClientRect()]
		return { square, race, delay, place: { left: `${is.x - all.x}px`, top: `${is.y - all.y}px` } }
	})
	const numbers = turns.map(({ square, race, place }) => {
		square.style.opacity = "0"
		const number = blank?.cloneNode() as HTMLElement | undefined
		if (!number) return null
		number.textContent = `${race}`
		number.setAttribute("aria-hidden", "true")
		number.classList.add("race-was")
		Object.assign(number.style, place)
		square.parentElement!.append(number)
		return number
	})
	const playing: Animation[] = []
	const letGo = () => {
		for (const { square } of turns) square.style.opacity = ""
		for (const number of numbers) number?.remove()
	}
	const callOff = setOff(() => {
		turns.forEach(({ square, delay }, index) => {
			const how = { duration: TURN_MS, delay, fill: "both" } as const
			const edge = `${FAR} translateY(-4px) scale(1.16)`
			square.style.opacity = ""
			playing.push(square.animate([
				{ transform: `${edge} rotateX(90deg)`, opacity: 0 },
				{ transform: `${edge} rotateX(90deg)`, opacity: 0, offset: EDGE },
				{ transform: `${edge} rotateX(90deg)`, opacity: 1, offset: EDGE + 0.001, easing: "cubic-bezier(0.2, 0.7, 0.3, 1)" },
				{ transform: `${FAR} scale(1.06, 0.94) rotateX(-14deg)`, opacity: 1, offset: 0.8, easing: "ease-in-out" },
				{ transform: `${FAR} rotateX(0deg)`, opacity: 1 },
			], how))
			const number = numbers[index]
			if (number) playing.push(number.animate([
				{ transform: `${FAR} rotateX(0deg)`, opacity: 1, easing: "cubic-bezier(0.5, 0, 0.9, 0.5)" },
				{ transform: `${edge} rotateX(-90deg)`, opacity: 1, offset: EDGE },
				{ transform: `${edge} rotateX(-90deg)`, opacity: 0, offset: EDGE + 0.001 },
				{ transform: `${edge} rotateX(-90deg)`, opacity: 0 },
			], how))
		})
		Promise.all(playing.map(({ finished }) => finished)).then(stop, () => {})
	})
	const stop = () => {
		callOff()
		for (const one of playing) one.cancel()
		letGo()
	}
	return { shownAt, stop }
}
