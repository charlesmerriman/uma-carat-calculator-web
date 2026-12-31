import { EASE_OUT, canPlay } from "./play"
import { rollPlan, type Turn } from "./rollPlan"
import "./roll.css"

/**
 * THE NUMBER ROLLER. One for a whole page, never one per figure: number-flow in
 * every planner row was 300 components measuring themselves on each key press,
 * and players felt it (web #156, taken out in #171).
 *
 * A figure is an ordinary element with plain text, marked `data-figure`:
 *
 *   <span data-figure="">{value}{null}</span>
 *
 * React draws the new number as it always did, and a layout effect hands the
 * figures here before the browser paints. The roll is an overlay beside that
 * text: a strip of digits for each digit that changed, moved with `transform`.
 * While the overlay is there the text is see-through (roll.css); it is never
 * removed or replaced, so a screen reader, a copy and a roll cut off halfway
 * all have the right number.
 *
 * WHY `{null}`. An element whose only child is text gets that text by a write to
 * the ELEMENT, which wipes whatever else is in it, the overlay included. With a
 * second child React keeps hold of the text node and writes to that alone.
 *
 * What a figure showed last is remembered per element, so nothing plays the
 * first time a figure is seen: call `learn` when it comes on screen, `forget`
 * when it leaves. Never hand `play` figures that are off screen.
 */

export interface RollOptions {
	/** How long each digit turns. */
	duration?: number
}

/** Figures that start together, and how long after the change they do. */
export interface RollGroup {
	figures: Iterable<HTMLElement>
	delay: number
}

interface Strip {
	turn: Turn
	animation: Animation
}

interface Roll {
	overlay: HTMLElement
	strips: Strip[]
}

const ROLL_MS = 520
/** One digit's height on the strip, in roll.css too. */
const LINE_EM = 1.25
/** Past this many the rest change at once. */
const MOST_FIGURES = 60

/** The figure as React wrote it: its first child, and never the overlay's digits. */
const textOf = (figure: HTMLElement) => figure.firstChild?.nodeValue ?? ""

/** Where the digit is now, between the two ends of its turn. */
function placeOf({ turn, animation }: Strip): number {
	// The timing's own progress, already eased. Asking the page for the transform would lay it out.
	const progress = animation.effect?.getComputedTiming().progress ?? 0
	return turn.from + (turn.to - turn.from) * progress
}

function stripOf(turn: Turn): { cell: HTMLElement; strip: HTMLElement; keyframes: Keyframe[] } {
	const first = Math.floor(Math.min(turn.from, turn.to))
	const last = Math.ceil(Math.max(turn.from, turn.to))
	const cell = document.createElement("i")
	const strip = document.createElement("b")
	// One text of several lines, not an element per digit.
	let lines = ""
	for (let place = first; place <= last; place++) lines += `${place === first ? "" : "\n"}${((place % 10) + 10) % 10}`
	strip.textContent = lines
	cell.append(strip)
	const at = (place: number): Keyframe => ({ transform: `translateY(${(first - place) * LINE_EM}em)` })
	return { cell, strip, keyframes: [at(turn.from), at(turn.to)] }
}

export function createRoller() {
	const shown = new WeakMap<HTMLElement, string>()
	const rolling = new Map<HTMLElement, Roll>()

	const settle = (figure: HTMLElement, roll: Roll | undefined = rolling.get(figure)) => {
		// A later roll of the same figure is not this one's to end.
		if (!roll || rolling.get(figure) !== roll) return
		rolling.delete(figure)
		for (const { animation } of roll.strips) animation.cancel()
		roll.overlay.remove()
	}

	const start = (figure: HTMLElement, was: string, now: string, timing: KeyframeAnimationOptions): Roll | null => {
		const running = rolling.get(figure)
		const showing = running && new Map(running.strips.map((strip) => [strip.turn.key, placeOf(strip)]))
		settle(figure)
		const plan = rollPlan(was, now, showing)
		if (!plan) return null
		const overlay = document.createElement("span")
		overlay.className = "roll"
		overlay.setAttribute("aria-hidden", "true")
		const built = plan.map((piece) => (typeof piece === "string" ? piece : { turn: piece, ...stripOf(piece) }))
		overlay.append(...built.map((piece) => (typeof piece === "string" ? piece : piece.cell)))
		figure.append(overlay)
		const strips = built.flatMap((piece) =>
			typeof piece === "string" ? [] : [{ turn: piece.turn, animation: piece.strip.animate(piece.keyframes, timing) }]
		)
		const roll = { overlay, strips }
		rolling.set(figure, roll)
		return roll
	}

	return {
		/** Take in what these figures say now, with nothing moving. */
		learn(figures: Iterable<HTMLElement>): void {
			for (const figure of figures) shown.set(figure, textOf(figure))
		},

		forget(figures: Iterable<HTMLElement>): void {
			for (const figure of figures) {
				shown.delete(figure)
				settle(figure)
			}
		},

		/**
		 * Roll every figure whose text is not what it was. In a layout effect, so
		 * the new number is never painted before its roll.
		 */
		play(groups: Iterable<RollGroup>, { duration = ROLL_MS }: RollOptions = {}): void {
			const started: Array<[HTMLElement, Roll]> = []
			const plays = canPlay()
			for (const { figures, delay } of groups) {
				for (const figure of figures) {
					const now = textOf(figure)
					const was = shown.get(figure)
					if (now === was) continue
					shown.set(figure, now)
					if (was === undefined || !plays || started.length >= MOST_FIGURES) {
						settle(figure)
						continue
					}
					const roll = start(figure, was, now, { duration, delay, easing: EASE_OUT, fill: "both" })
					if (roll) started.push([figure, roll])
				}
			}
			// The whole play is cleared away in one go, once its last digit has stopped. One
			// strip speaks for its figure, and one cut off by a later roll counts as stopped.
			void Promise.allSettled(started.map(([, roll]) => roll.strips[0].animation.finished)).then(() => {
				for (const [figure, roll] of started) settle(figure, roll)
			})
		},

		/** Everything still rolling lands at once. */
		stop(): void {
			for (const figure of [...rolling.keys()]) settle(figure)
		},
	}
}
