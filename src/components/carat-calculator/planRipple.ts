import { afterAnswer, canPlay } from "../../motion/play"
import { closeRing } from "../../motion/ring"
import { landOdds, oddsShift, slideOdds } from "../../motion/planner/oddsShift"
import { createRoller, type RollGroup } from "../../motion/roll"
import { motionMode } from "../../services/motionStore"
import "./planRipple.css"

/**
 * A CHANGE RUNS DOWN THE PLAN, and the pulls field answers it.
 *
 * Every figure that moved rolls to its new value, each row a beat after the one
 * above, so it is hard to miss that more pulls in January broke March. The rows
 * know nothing about this: React draws them finished, and `changed` compares
 * what is on screen with what was there before.
 *
 * A copy in hand is the one change that is no new number: the odds move along
 * (motion/planner/oddsShift.ts).
 *
 * Under someone's typing, and for a press on the pad, the figures change at once
 * and only the field and the budget answer: holding the old figures costs the
 * answering frame a little, and the speed gate would not have it reliably there.
 * Max, which the gate's limit isn't for, rolls them for the pad too.
 *
 * Only layouts in the window are ever read. A layout the stylesheet hides (the
 * card on a wide sheet) is never in the window, so it is left out without asking.
 */

/** A row's card or table row, whichever is drawn. */
const ROWS = "[data-plan-row]"
const FIGURES = "[data-figure]"
const ODDS = "[data-odds] .mlb-value"
const FIELD = "input.pull-count"
const PAD = "[data-count-pad] button"

/** Each row starts this long after the one above it, up to a limit, so the last is never far behind. */
const BEAT_MS = 65
const LAST_START_MS = 250
/** A field further down answers once its own figures have turned halfway. */
const FIELD_AFTER_MS = 260
/** The odds are small and sit by the finger, so they are quicker than the money. */
const ODDS_MS = 420

/** What the pulls field said last: a class is all that tells "on pity" from "too many". */
interface Answer {
	count: string
	status: "ok" | "over" | "neutral"
}

/** What a row said last: its field, and its odds box by box. */
interface Said {
	answer: Answer | null
	odds: string[]
}

const oddsOf = (row: HTMLElement) => [...row.querySelectorAll<HTMLElement>(ODDS)]
const textsOf = (figures: HTMLElement[]) => figures.map((figure) => figure.firstChild?.nodeValue ?? "")

const fieldOf = (row: HTMLElement) => row.querySelector<HTMLInputElement>(FIELD)

function answerOf(field: HTMLInputElement | null): Answer | null {
	if (!field) return null
	const status = (["ok", "over"] as const).find((one) => field.classList.contains(`pull-input--${one}`))
	return { count: field.value, status: status ?? "neutral" }
}

const SHAKE = (reach: number): Keyframe[] =>
	[0, -reach, reach, 2 - reach, 0].map((x) => ({ transform: `translateX(${x}px)` }))
const SWELL = (size: number): Keyframe[] => [1, size, 1].map((scale) => ({ transform: `scale(${scale})` }))

/** The ring round a field on pity, which stands 5px outside it. */
function ringRound(field: HTMLElement): Animation | null {
	const place = field.parentElement
	if (!place) return null
	// Set here and not in the markup: with no ring ever drawn, the box is as it always was.
	place.dataset.ringed = ""
	return closeRing(place, { inset: "-5px", borderRadius: "14px", color: "var(--color-pull-ok)" }, 1.4)
}

export function createPlanRipple() {
	const roller = createRoller({ afterRedraw: true })
	const watched = new Set<HTMLElement>()
	/** The rows in the window, and what each one said last. */
	const onScreen = new Map<HTMLElement, Said>()
	const answering = new Map<HTMLElement, Animation[]>()
	/** The rows whose chances are about to move along, and what they said before. */
	const sliding = new Map<HTMLElement, { was: string[]; delay: number }>()
	/** What the change now landing came from, where the figures don't roll for it. */
	let from: "typing" | "pad" | null = null
	let stopped = false

	const observer = new IntersectionObserver((entries) => {
		for (const { target, isIntersecting } of entries) {
			const row = target as HTMLElement
			const figures = row.querySelectorAll<HTMLElement>(FIGURES)
			if (isIntersecting) {
				roller.learn(figures)
				onScreen.set(row, { answer: answerOf(fieldOf(row)), odds: textsOf(oddsOf(row)) })
			} else {
				roller.forget(figures)
				landOdds(oddsOf(row))
				sliding.delete(row)
				onScreen.delete(row)
			}
		}
	})

	/** Rows come and go with the plan. */
	const watch = (): HTMLElement[] => {
		const rows = [...document.querySelectorAll<HTMLElement>(ROWS)]
		const here = new Set(rows)
		for (const row of watched) {
			if (here.has(row)) continue
			observer.unobserve(row)
			watched.delete(row)
			onScreen.delete(row)
		}
		for (const row of rows) {
			if (watched.has(row)) continue
			watched.add(row)
			observer.observe(row)
		}
		return rows
	}

	/** The field's own answer to a new count, the one the player just gave it. */
	const answerPress = (field: HTMLInputElement, was: Answer, now: Answer, byHand: boolean): Array<Animation | null> => {
		// Every arrival on a threshold, so 200 to 400 rings again.
		if (now.status === "ok") {
			return [ringRound(field), field.animate(SWELL(1.14), { duration: 260, delay: 300, easing: "ease-out" })]
		}
		if (now.status === "over") {
			return was.status === "over" ? [] : [field.animate(SHAKE(5), { duration: 320 })]
		}
		// Not under someone's typing: the box would bob at each digit.
		if (byHand) return []
		const up = Number(now.count) > Number(was.count)
		return [
			field.animate([{ transform: "none" }, { transform: `translateY(${up ? -3 : 3}px)` }, { transform: "none" }], {
				duration: 160,
				easing: "ease-out",
			}),
		]
	}

	/** A field whose count is the same, but which can or can't be paid for any more. */
	const answerChange = (field: HTMLInputElement, now: Answer, delay: number): Animation[] => [
		now.status === "over"
			? field.animate(SHAKE(4), { duration: 320, delay, easing: "ease-in-out" })
			: field.animate(SWELL(1.12), { duration: 260, delay, easing: "ease-in-out" }),
	]

	const note = (event: Event) => {
		// A paste is one change, like a press.
		const typed = (event as InputEvent).inputType !== "insertFromPaste" && !!(event.target as Element | null)?.matches?.(FIELD)
		from = typed ? "typing" : null
	}
	const notePad = (event: Event) => {
		if ((event.target as Element | null)?.closest?.(PAD)) from = "pad"
	}
	// Whatever is done next rolls until it turns out to be one of those.
	const forget = () => {
		from = null
	}
	document.addEventListener("keydown", forget, true)
	document.addEventListener("pointerdown", forget, true)
	document.addEventListener("input", note, true)
	document.addEventListener("click", notePad, true)
	watch()

	/** In the frame after the answer: until now the strips showed what they said before. */
	const slide = () => {
		for (const [row, { was, delay }] of sliding) {
			const odds = oddsOf(row)
			roller.letGo(odds.slice(0, -1))
			// Asked again: a second press may have come before the first one's chances set off.
			const by = oddsShift(was, textsOf(odds))
			if (by !== 0) slideOdds(odds, was, by, delay)
		}
		sliding.clear()
	}

	return {
		/** Call in a layout effect, once the rows are drawn with what changed. */
		changed(): void {
			const plays = canPlay()
			const byHand = from === "typing"
			const atOnce = byHand || (from === "pad" && motionMode() !== "max")
			const groups: RollGroup[] = []
			const starts: Array<() => void> = []
			let place = 0
			let onlyAlong = true
			for (const row of watch()) {
				const said = onScreen.get(row)
				if (said === undefined) continue
				const was = said.answer
				const odds = oddsOf(row)
				const chances = textsOf(odds)
				const figures = [...row.querySelectorAll<HTMLElement>(FIGURES)]
				const field = fieldOf(row)
				const now = answerOf(field)
				const pressed = !!was && !!now && was.count !== now.count
				const flipped = !!was && !!now && was.status !== now.status
				onScreen.set(row, { answer: now, odds: chances })
				// The first row that moved starts it. The ones above it are as they were.
				if (place === 0 && !pressed && !flipped && !roller.moved(figures)) {
					// Figures that weren't there when the row came in: "Show odds".
					roller.learn(figures)
					continue
				}
				const delay = Math.min(place * BEAT_MS, LAST_START_MS)
				place += 1
				if (atOnce) {
					roller.learn(figures)
					landOdds(odds)
					sliding.delete(row)
				} else {
					const before = sliding.get(row)?.was ?? said.odds
					const isAlong = plays && oddsShift(before, chances) !== 0
					// What moves along doesn't turn. The last box is a sum, so that one does.
					const along = isAlong ? odds.slice(0, -1) : []
					onlyAlong &&= isAlong || !roller.moved(figures)
					if (isAlong) {
						along.forEach((figure, box) => roller.keep(figure, before[box]))
						sliding.set(row, { was: before, delay })
					} else if (chances.some((text, box) => text !== said.odds[box])) {
						landOdds(odds)
						sliding.delete(row)
					}
					groups.push(
						{ figures: figures.filter((one) => !one.classList.contains("mlb-value")), delay },
						{ figures: figures.filter((one) => one.classList.contains("mlb-value") && !along.includes(one)), delay, duration: ODDS_MS }
					)
				}
				if (!plays || !field || !(pressed || flipped)) continue
				starts.push(() => {
					answering.get(field)?.forEach((one) => one.cancel())
					const answers = pressed
						? answerPress(field, was, now, byHand)
						: answerChange(field, now, delay > 0 && !atOnce ? delay + FIELD_AFTER_MS : delay)
					answering.set(field, answers.filter((one) => one !== null))
				})
			}
			if (sliding.size > 0) starts.push(slide)
			if (starts.length > 0) {
				afterAnswer(() => {
					if (!stopped) starts.forEach((start) => start())
				})
			}
			from = null
			// Chances that move along change nothing else: the sum in the last box is counted as they run into it.
			if (!atOnce) roller.play(groups, { soon: onlyAlong })
		},

		stop(): void {
			document.removeEventListener("keydown", forget, true)
			document.removeEventListener("pointerdown", forget, true)
			document.removeEventListener("input", note, true)
			document.removeEventListener("click", notePad, true)
			stopped = true
			observer.disconnect()
			for (const row of onScreen.keys()) landOdds(oddsOf(row))
			roller.stop()
			for (const answers of answering.values()) answers.forEach((one) => one.cancel())
			answering.clear()
		},
	}
}
