import { EASE_OUT } from "../play"
import "./oddsShift.css"

/**
 * A COPY IN HAND MOVES THE ODDS ALONG. One more copy is a step the player
 * doesn't have to pull, so the same row of chances stands one box further
 * along, and what reaches the last box is added to what was there. A copy
 * fewer, and they move back.
 *
 * Read off the chances themselves (`oddsShift`), not off what was pressed: it
 * plays only when it is true. More pulls change every number, and there the
 * digits turn.
 */

const GLIDE_MS = 340
/** An outcome the copies rule out (MLBChanceDisplay). */
const NONE = "–"

const valueOf = (text: string) => Number.parseFloat(text) || 0

/** Whether `to` is `from`, `by` boxes along, with what fell off the end added to the last. */
function isAlong(from: string[], to: string[], by: number): boolean {
	const last = from.length - 1
	const isMoved = to.slice(0, last).every((text, box) => text === (box < by ? NONE : from[box - by]))
	const sum = from.slice(last - by).reduce((total, text) => total + valueOf(text), 0)
	// Each of them was rounded to a tenth.
	return isMoved && Math.abs(sum - valueOf(to[last])) < 0.06 * (by + 2)
}

/** How many boxes the chances moved along, below 0 for back, or 0 when they changed some other way. */
export function oddsShift(was: string[], now: string[]): number {
	if (was.length !== now.length || was.every((text, box) => text === now[box])) return 0
	for (let by = 1; by < was.length; by++) {
		if (isAlong(was, now, by)) return by
		if (isAlong(now, was, by)) return -by
	}
	return 0
}

interface Shift {
	/** How far from its box the figure set off. */
	x: number
	animation: Animation
	/** What takes it away again, for one that is only there on its way. */
	leave?: () => void
}

const shifts = new WeakMap<Element, Shift>()

/** How far from its box a figure is now, so that a second press takes over from there. */
function offsetOf(figure: Element): number {
	const shift = shifts.get(figure)
	if (!shift) return 0
	return shift.x * (1 - (shift.animation.effect?.getComputedTiming().progress ?? 0))
}

function land(figure: Element): void {
	const shift = shifts.get(figure)
	if (!shift) return
	shifts.delete(figure)
	shift.animation.cancel()
	shift.leave?.()
}

const hostOf = (figures: HTMLElement[]) => figures.at(-1)?.querySelector<HTMLElement>("[data-odds-joins]")

/** Every figure of the strip is in its box. */
export function landOdds(figures: HTMLElement[]): void {
	for (const figure of [...figures, ...(hostOf(figures)?.children ?? [])]) land(figure)
}

/**
 * Sends every chance to the box it now stands in, from the one it stood in. In the
 * frame after the answer, which still shows the strip as it was (planRipple.ts):
 * written there, it made that frame late. The last box's own number is the roller's.
 */
export function slideOdds(figures: HTMLElement[], was: string[], by: number, delay: number): void {
	const last = figures.length - 1
	const [first, second] = figures.map((figure) => figure.parentElement?.getBoundingClientRect().left ?? 0)
	const width = second - first
	const offsets = figures.map(offsetOf)
	landOdds(figures)
	const move = (figure: HTMLElement, x: number, keyframes: Keyframe[], leave?: () => void) => {
		const animation = figure.animate(keyframes, { duration: GLIDE_MS, delay, easing: EASE_OUT, fill: "both" })
		shifts.set(figure, { x, animation, leave })
		const isOver = () => {
			if (shifts.get(figure)?.animation === animation) land(figure)
		}
		animation.finished.then(isOver, () => {})
	}

	figures.forEach((figure, box) => {
		if (box === last) return
		if (figure.firstChild?.nodeValue === NONE) {
			// The dash of a box that is now ruled out waits until its chance has left.
			if (was[box] !== NONE) move(figure, 0, [{ opacity: 0 }, { opacity: 0, offset: 0.5 }, { opacity: 1 }])
			return
		}
		const from = box - by
		const x = (offsets[from] ?? 0) - by * width
		const path: Keyframe[] = [{ transform: `translateX(${x}px)` }, { transform: "none" }]
		// Going back, the ones at the end come out of the last box.
		if (from >= last) Object.assign(path[0], { opacity: 0 })
		move(figure, x, from >= last ? [path[0], { opacity: 0, offset: 0.3 }, { opacity: 1, offset: 0.6 }, { ...path[1], opacity: 1 }] : path)
	})
	const host = hostOf(figures)
	for (let box = Math.max(0, last - by); host && box < last; box++) {
		if (was[box] === NONE) continue
		const joins = document.createElement("span")
		joins.textContent = was[box]
		host.append(joins)
		host.dataset.oddsJoins = "here"
		figures[last].style.position = "relative"
		const x = (box - last) * width + offsets[box]
		move(joins, x, [{ transform: `translateX(${x}px)`, opacity: 1 }, { opacity: 1, offset: 0.35 }, { opacity: 0, offset: 0.8 }, { transform: "none", opacity: 0 }], () => {
			joins.remove()
			if (host.childElementCount > 0) return
			host.dataset.oddsJoins = figures[last].style.position = ""
		})
	}
}
