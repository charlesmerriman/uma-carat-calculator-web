import { EASE_OUT, afterAnswer, canPlay, whenIdle } from "./play"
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
 * (`"start"` or `"end"` for one that stands on that side of its box.)
 *
 * React draws the new number as it always did, and a layout effect hands the
 * figures here before the browser paints. The roll is an overlay beside that
 * text: a strip of digits for each digit that changed, moved with `transform`.
 * While it shows the text is see-through (roll.css); it is never removed or
 * replaced, so a screen reader, a copy and a roll cut off halfway all have the
 * right number.
 *
 * WHY `{null}`. An element whose only child is text gets that text by a write to
 * the ELEMENT, which wipes whatever else is in it, the overlay included. With a
 * second child React keeps hold of the text node and writes to that alone.
 *
 * THE FRAME THAT ANSWERS A PRESS IS THE ONE A PLAYER FEELS, so it does next to
 * nothing here: no layers to hand over and, if it can be helped, no layout. All
 * it needs is the old figure standing still, so that is what it gets, and the
 * strips are built in the frames after, each group as its turn comes. A figure
 * that has rolled once keeps its overlay, hidden and saying what the figure
 * says (put right while the browser is idle), so showing it again costs no
 * layout. Only those: a hidden overlay in every figure is hundreds of boxes for
 * the browser to look over in each frame.
 *
 * What a figure showed last is remembered per element, so nothing plays the
 * first time a figure is seen: call `learn` when it comes on screen, `forget`
 * when it leaves. Never hand `play` figures that are off screen.
 */

/** Figures that start together, and how long after the change they do. */
export interface RollGroup {
	figures: Iterable<HTMLElement>
	delay: number
	/** How long each digit turns. */
	duration?: number
}

interface Strip {
	turn: Turn
	animation: Animation
}

interface Roll {
	/** Empty while the old figure is only held there. */
	strips: Strip[]
}

/** A figure whose strips are still to be built. */
interface Waiting {
	/** The text a player sees until then. */
	was: string
	/** When its turn comes, on the page's clock. */
	at: number
	duration: number
}

const ROLL_MS = 520
/** One digit's height on the strip, in roll.css too. */
const LINE_EM = 1.25
/** Past this many the rest change at once. */
const MOST_FIGURES = 60
/** On a slow device several rows come due while the page is busy: about one a frame, never all in one lump. */
const BUILT_A_FRAME = 8
/** Fewer on a page as heavy as the ones that wait for their redraw. */
const BUILT_A_FRAME_AFTER_REDRAW = 3
/** The longest the digits wait for the page's redraw. The old figures stand until then. */
const PATIENCE_MS = 450
/** The most that wait puts off the groups after the first: after a long one they close up. */
const CLOSE_UP_MS = 64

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
	for (let place = first; place <= last; place++) {
		const digit = turn.isNew && place === turn.from ? "\u2007" : ((place % 10) + 10) % 10
		lines += `${place === first ? "" : "\n"}${digit}`
	}
	strip.textContent = lines
	cell.append(strip)
	const at = (place: number): Keyframe => ({ transform: `translateY(${(first - place) * LINE_EM}em)` })
	return { cell, strip, keyframes: [at(turn.from), at(turn.to)] }
}

/**
 * Once the page has nothing left to redraw: it was idle, drew a frame, and is idle
 * again. React's late renders (`useDeferredValue`) go in slices with frames on time
 * between them, so counting those says nothing, but the next slice is always
 * waiting and the browser isn't idle until the last. Safari can't say when it is
 * idle, so there it is the frame after the answer. Returns how to call it off.
 */
function onceRedrawn(start: () => void): () => void {
	if (typeof requestIdleCallback !== "function") return afterAnswer(start)
	let frame = 0
	const go = () => {
		stop()
		start()
	}
	let idle = requestIdleCallback(() => {
		frame = requestAnimationFrame(() => {
			idle = requestIdleCallback(go)
		})
	})
	const patience = setTimeout(go, PATIENCE_MS)
	const stop = () => {
		clearTimeout(patience)
		cancelIdleCallback(idle)
		cancelAnimationFrame(frame)
	}
	return stop
}

/**
 * `afterRedraw`: the page goes on redrawing once it has answered, as the planner's
 * forecast does, and the digits wait for that to be over. Built in the middle of
 * it they share its longest task and hold it up.
 */
export function createRoller({ afterRedraw = false }: { afterRedraw?: boolean } = {}) {
	const builtAFrame = afterRedraw ? BUILT_A_FRAME_AFTER_REDRAW : BUILT_A_FRAME
	const shown = new WeakMap<HTMLElement, string>()
	/** Each figure's overlay, which outlives its rolls. */
	const overlays = new Map<HTMLElement, HTMLElement>()
	const rolling = new Map<HTMLElement, Roll>()
	const waiting = new Map<HTMLElement, Waiting>()
	const unready = new Set<HTMLElement>()
	let idle = false
	let callOff: (() => void) | null = null

	const overlayOf = (figure: HTMLElement): HTMLElement => {
		let overlay = overlays.get(figure)
		if (!overlay) {
			overlay = document.createElement("span")
			overlay.className = "roll"
			overlay.setAttribute("aria-hidden", "true")
			overlays.set(figure, overlay)
		}
		return overlay
	}

	const attach = (figure: HTMLElement, overlay: HTMLElement) => {
		if (overlay.parentNode === figure) return
		figure.append(overlay)
		figure.dataset.rolls = ""
	}

	/** Have the overlays these figures already have say what the figures say, when there is time for it. */
	const makeReady = (figures: Iterable<HTMLElement>) => {
		for (const figure of figures) if (overlays.has(figure)) unready.add(figure)
		if (idle || unready.size === 0) return
		idle = true
		whenIdle(() => {
			idle = false
			for (const figure of unready) {
				if (rolling.has(figure) || !shown.has(figure)) continue
				const overlay = overlays.get(figure)
				if (overlay && overlay.textContent !== textOf(figure)) overlay.textContent = textOf(figure)
			}
			unready.clear()
			for (const [figure, overlay] of overlays) {
				if (figure.isConnected) continue
				overlay.remove()
				overlays.delete(figure)
			}
		})
	}

	const settle = (figure: HTMLElement, roll: Roll | undefined = rolling.get(figure)) => {
		// A later roll of the same figure is not this one's to end.
		if (!roll || rolling.get(figure) !== roll) return
		rolling.delete(figure)
		waiting.delete(figure)
		for (const { animation } of roll.strips) animation.cancel()
		delete figure.dataset.rolling
	}

	/** The old figure, standing still over the new one. One already rolling just rolls on. */
	const hold = (figure: HTMLElement, was: string) => {
		if (rolling.has(figure)) return
		const overlay = overlayOf(figure)
		if (overlay.textContent !== was) overlay.textContent = was
		attach(figure, overlay)
		figure.dataset.rolling = ""
		rolling.set(figure, { strips: [] })
	}

	const start = (figure: HTMLElement, { was, duration }: Waiting): Roll | null => {
		// Its page can be gone by the frame its turn comes.
		if (!figure.isConnected) {
			settle(figure)
			return null
		}
		const running = rolling.get(figure)
		const showing = running?.strips.length ? new Map(running.strips.map((strip) => [strip.turn.key, placeOf(strip)])) : undefined
		const plan = running && rollPlan(was, textOf(figure), showing)
		if (!plan) {
			settle(figure)
			makeReady([figure])
			return null
		}
		for (const { animation } of running.strips) animation.cancel()
		const built = plan.map((piece) => (typeof piece === "string" ? piece : { turn: piece, ...stripOf(piece) }))
		overlayOf(figure).replaceChildren(...built.map((piece) => (typeof piece === "string" ? piece : piece.cell)))
		const strips = built.flatMap((piece) =>
			typeof piece === "string"
				? []
				: [{ turn: piece.turn, animation: piece.strip.animate(piece.keyframes, { duration, easing: EASE_OUT, fill: "both" }) }]
		)
		const roll = { strips }
		rolling.set(figure, roll)
		return roll
	}

	/** Every frame until the last group is off: build the ones whose turn it is. */
	const build = () => {
		// Not the time the frame is called with: that can be another clock than the one `at` was read from (the test DOM's is).
		const now = performance.now()
		const started: Array<[HTMLElement, Roll]> = []
		for (const [figure, turn] of waiting) {
			if (started.length >= builtAFrame) break
			if (turn.at > now) continue
			waiting.delete(figure)
			const roll = start(figure, turn)
			if (roll) started.push([figure, roll])
		}
		const next = waiting.size > 0 ? requestAnimationFrame(build) : 0
		callOff = next ? () => cancelAnimationFrame(next) : null
		if (started.length === 0) return
		// What started together is cleared away in one go, once its last digit has stopped. One
		// strip speaks for its figure, and one cut off by a later roll counts as stopped.
		void Promise.allSettled(started.map(([, roll]) => roll.strips[0].animation.finished)).then(() => {
			// One about to set off again stays as it is until then.
			for (const [figure, roll] of started) if (!waiting.has(figure)) settle(figure, roll)
			makeReady(started.map(([figure]) => figure))
		})
	}

	return {
		/** Take in what these figures say now, with nothing moving: a roll to another number lands. */
		learn(figures: Iterable<HTMLElement>): void {
			for (const figure of figures) {
				if (shown.get(figure) === textOf(figure)) continue
				shown.set(figure, textOf(figure))
				settle(figure)
			}
			makeReady(figures)
		},

		/** What was in a figure's place before it was drawn, for one that takes over from another: `play` rolls it from there. */
		takeOver(figure: HTMLElement, was: string): void {
			shown.set(figure, was)
		},

		/** What a figure said stays over the new number until `letGo`, for a change that is no roll (oddsShift.ts). */
		keep(figure: HTMLElement, was: string): void {
			shown.set(figure, textOf(figure))
			waiting.delete(figure)
			hold(figure, was)
		},

		letGo(figures: HTMLElement[]): void {
			for (const figure of figures) settle(figure)
			makeReady(figures)
		},

		forget(figures: Iterable<HTMLElement>): void {
			for (const figure of figures) {
				shown.delete(figure)
				settle(figure)
			}
		},

		/** Whether any of these would roll. */
		moved(figures: Iterable<HTMLElement>): boolean {
			for (const figure of figures) if (shown.has(figure) && shown.get(figure) !== textOf(figure)) return true
			return false
		},

		/**
		 * Roll every figure whose text is not what it was. In a layout effect, so
		 * the new number is never painted before its roll. `soon` is for a figure or two that
		 * go with something already moving: they don't wait for the page to be redrawn.
		 */
		play(groups: Iterable<RollGroup>, { soon = false }: { soon?: boolean } = {}): void {
			const plays = canPlay()
			const now = performance.now()
			let count = 0
			const still: HTMLElement[] = []
			for (const { figures, delay, duration = ROLL_MS } of groups) {
				for (const figure of figures) {
					const text = textOf(figure)
					const last = shown.get(figure)
					if (text === last) continue
					shown.set(figure, text)
					const queued = waiting.get(figure)
					const was = queued?.was ?? last
					if (was === undefined || !plays || count >= MOST_FIGURES || was === text) {
						settle(figure)
						still.push(figure)
						continue
					}
					count += 1
					// A figure already on its way goes on at once: waiting again at each press of a
					// held key would leave it on an old number for as long as the key is down.
					const at = queued?.at ?? (rolling.has(figure) ? now : now + delay)
					hold(figure, was)
					waiting.set(figure, { was, at, duration })
				}
			}
			makeReady(still)
			if (waiting.size === 0 || callOff) return
			// With digits already turning (a held key) nothing waits: they would land on an old number.
			const isTurning = [...rolling.values()].some(({ strips }) => strips.length > 0)
			callOff = afterRedraw && !isTurning && !soon
				? onceRedrawn(() => {
					// The groups keep their distance from each other.
					const late = Math.min(performance.now() - now, CLOSE_UP_MS)
					for (const turn of waiting.values()) turn.at += late
					build()
				})
				: afterAnswer(build)
		},

		/** Everything still rolling lands at once, and the figures are as React left them. */
		stop(): void {
			callOff?.()
			callOff = null
			unready.clear()
			for (const figure of [...rolling.keys()]) settle(figure)
			for (const [figure, overlay] of overlays) {
				overlay.remove()
				delete figure.dataset.rolls
			}
			overlays.clear()
		},
	}
}
