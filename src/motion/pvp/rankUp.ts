import { EASE_OUT, afterAnswer, canPlay, inWindow } from "../play"
import { createRoller, type RollGroup } from "../roll"
import "./rankUp.css"

/**
 * TEAM RANK AFTER AN EDIT. The total rolls to its new number while the bar
 * fills, and a runner put in a slot drops into it. Passing a step turns the
 * emblem over once, from the old rank to the new, with one flash of light. An
 * edit that costs points rolls the numbers and turns nothing.
 *
 * Most edits are made on a race's page, where the board isn't drawn, so what
 * the board showed last is kept and the board plays from that when it is back.
 *
 * The frame that answers has the board as it was, standing still: old figures,
 * old bar, old emblem. Everything sets off in the next (afterAnswer).
 */

/** What the board showed. Read off the page, so it is what the player saw. */
export interface Board {
	total: string
	next: string
	/** How full the bar was, in percent. */
	full: number
	/** The emblem's pictures, frame then rank. */
	emblem: string[]
	/** Each slot's figure, in the board's order. Null for a slot that has none. */
	figures: Array<string | null>
}

const BAR_MS = 480
const FOLD_MS = 170
const OPEN_MS = 520
const RING_MS = 650
const SHINE_MS = 450
/** A whole lineup changed at once is not five runners being put in. */
const MOST_DROPS = 3

const roller = createRoller()
let stopLast = () => {}

/** Whatever still plays is over, and the board is as React left it. */
export const landRankUp = (): void => stopLast()

const rankOf = (page: HTMLElement) => [...page.querySelectorAll<HTMLElement>(".g-stage .g-rank")].at(-1)
const slotsOf = (page: HTMLElement) => [...page.querySelectorAll<HTMLElement>(".g-board .g-slot")]
const figuresOf = (rank: HTMLElement) => rank.querySelectorAll<HTMLElement>("[data-figure]")
const textOf = (figure: Element | null | undefined) => figure?.firstChild?.nodeValue ?? ""
const points = (text: string) => Number(text.replace(/\D/g, ""))

export function readBoard(page: HTMLElement): Board | null {
	const rank = rankOf(page)
	if (!rank) return null
	const [total, next] = figuresOf(rank)
	return {
		total: textOf(total),
		next: textOf(next),
		full: parseFloat(rank.querySelector<HTMLElement>(".g-gauge > i")?.style.width ?? "0"),
		emblem: [...rank.querySelectorAll<HTMLImageElement>(".g-emblem > img")].map((picture) => picture.src),
		figures: slotsOf(page).map((slot) => {
			const figure = slot.querySelector("[data-figure]")
			return figure && textOf(figure)
		}),
	}
}

/** Tell the roller a figure said `was`. The board may be newly drawn, and the roller goes by element. */
function said(figure: HTMLElement, was: string): void {
	const text = figure.firstChild
	if (!text) return
	const now = text.nodeValue
	text.nodeValue = was
	roller.learn([figure])
	text.nodeValue = now
}

const layer = (name: string, host: Element) => {
	const added = document.createElement("span")
	added.className = name
	added.setAttribute("aria-hidden", "true")
	host.append(added)
	return added
}

/** `put` are the slots with another runner in them. */
export function playRankUp(page: HTMLElement, was: Board, now: Board, put: readonly number[]): void {
	stopLast()
	const rank = rankOf(page)
	if (!canPlay() || !rank) return
	const up = points(now.total) > points(was.total) && now.emblem.length > 0 && was.emblem.length > 0 && now.emblem.at(-1) !== was.emblem.at(-1)
	const slots = slotsOf(page)
	const dropped = put.length > MOST_DROPS ? [] : put

	// Everything there is to measure, before anything is changed: one layout, not one each.
	const shown = inWindow(rank.getBoundingClientRect())
	const visible = new Set(slots.flatMap((slot, index) => ((dropped.includes(index) || was.figures[index] !== now.figures[index]) && inWindow(slot.getBoundingClientRect()) ? [index] : [])))

	const added: Element[] = []
	const playing: Animation[] = []
	const held: Array<() => void> = []
	const letGo = () => { for (const free of held.splice(0)) free() }
	const play = (element: Element, keyframes: Keyframe[], options: KeyframeAnimationOptions) => {
		const animation = element.animate(keyframes, options)
		playing.push(animation)
		return animation
	}
	const over = (name: string, host: Element) => {
		const element = layer(name, host)
		added.push(element)
		return element
	}
	/** Something drawn over the page for the length of its last animation. */
	const until = (animation: Animation, element: Element) => {
		const gone = () => element.remove()
		animation.finished.then(gone, gone)
	}
	/** Out of sight, or out of place, until its own animation begins. */
	const hold = (element: HTMLElement, property: "opacity" | "transform" | "transition", value: string) => {
		element.style[property] = value
		held.push(() => { element.style[property] = "" })
	}

	/** What sets off once the answer is on screen. */
	const starts: Array<() => void> = []
	const groups: RollGroup[] = []

	if (shown) {
		const [total, next] = figuresOf(rank)
		said(total, was.total)
		groups.push({ figures: [total], delay: 0, duration: 700 })
		if (up) {
			// Still to go to the step being passed, for as long as the bar is filling to it.
			const left = over("rank-was", next)
			left.textContent = was.next
			starts.push(() => until(play(left, [{ opacity: 1 }, { opacity: 1 }], { duration: BAR_MS }), left))
		} else if (was.next.split(" ").at(-1) === now.next.split(" ").at(-1)) {
			said(next, was.next)
			groups.push({ figures: [next], delay: 0, duration: 400 })
		}

		const gauge = rank.querySelector(".g-gauge")
		const bar = gauge?.firstElementChild
		if (gauge && bar instanceof HTMLElement && (up || was.full !== now.full)) {
			const rail = over("rank-rail", gauge)
			const whole = document.createElement("b")
			const at = (full: number) => `translateX(${full - 100}%)`
			whole.style.transform = at(was.full)
			rail.append(whole)
			hold(bar, "opacity", "0")
			starts.push(() => {
				until(play(whole, [{ transform: at(was.full) }, { transform: at(up ? 100 : now.full) }], { duration: BAR_MS, easing: "ease-out", fill: "both" }), rail)
				play(bar, [{ opacity: 0 }, { opacity: 0 }], { duration: BAR_MS })
			})
		}
	}

	const emblem = rank.querySelector<HTMLElement>(".g-emblem")
	if (shown && up && emblem) {
		const turned = BAR_MS + FOLD_MS
		for (const [index, picture] of [...emblem.querySelectorAll<HTMLImageElement>(":scope > img")].entries()) {
			if (now.emblem[index] === was.emblem[index]) continue
			const old = picture.cloneNode() as HTMLImageElement
			old.src = was.emblem[index]
			old.alt = ""
			old.setAttribute("aria-hidden", "true")
			// The board had it a moment ago. If it still isn't here at once, the new one is simply there: never an empty frame.
			old.decoding = "sync"
			if (!old.complete) continue
			added.push(old)
			emblem.append(old)
			hold(picture, "opacity", "0")
			starts.push(() => {
				// Gone with its last step: it is taken off the page a frame later, with the new one opening under it.
				until(play(old, [{ transform: "none", opacity: 1 }, { opacity: 1, offset: 0.999 }, { transform: "scale(0.2, 1.1)", opacity: 0 }], { duration: FOLD_MS, delay: BAR_MS, easing: "ease-in", fill: "both" }), old)
				play(picture, [{ opacity: 0 }, { opacity: 0 }], { duration: turned })
				play(picture, [{ transform: "scale(0.2, 1.1)" }, { transform: "scale(1.38)", offset: 0.45 }, { transform: "none" }], { duration: OPEN_MS, delay: turned, easing: "cubic-bezier(0.2, 0.8, 0.3, 1)", fill: "backwards" })
			})
		}
		starts.push(() => {
			const ring = over("rank-ring", emblem)
			until(play(ring, [{ transform: "scale(0.7)", opacity: 0.95 }, { transform: "scale(1.5)", opacity: 0 }], { duration: RING_MS, delay: turned, easing: "ease-out" }), ring)
			const shine = over("rank-shine", emblem)
			shine.style.setProperty("--frame", `url("${now.emblem[0]}")`)
			const light = document.createElement("b")
			shine.append(light)
			// From just off one edge to just off the other: further out it would be moving with nothing to see.
			until(play(light, [{ transform: "translateX(-62%)" }, { transform: "translateX(62%)" }], { duration: SHINE_MS, delay: turned + 220, easing: "ease-in-out" }), shine)
		})
	}

	const rolled = [...visible].flatMap((index) => {
		const figure = slots[index].querySelector<HTMLElement>("[data-figure]")
		const before = was.figures[index]
		if (!figure || before === null || before === undefined || before === now.figures[index]) return []
		said(figure, before)
		return [figure]
	})
	groups.push({ figures: rolled, delay: 0, duration: 500 })
	for (const index of dropped) {
		if (!visible.has(index)) continue
		const portrait = slots[index].querySelector<HTMLElement>(".g-por:not(.g-por--empty)")
		if (!portrait) continue
		const above = "translateY(-16px) scale(1.12)"
		// A portrait eases when it is pointed at, which would have it still on its way up.
		hold(portrait, "transition", "none")
		hold(portrait, "transform", above)
		starts.push(() => play(portrait, [{ transform: above }, { transform: "none" }], { duration: 380, easing: "cubic-bezier(0.3, 1.5, 0.5, 1)" }))
		const grade = portrait.querySelector<HTMLElement>(".g-rk")
		if (!grade) continue
		hold(grade, "opacity", "0")
		starts.push(() => play(grade, [{ transform: "scale(1.9)", opacity: 0 }, { transform: "none", opacity: 1 }], { duration: 300, delay: 120, easing: EASE_OUT, fill: "backwards" }))
	}
	roller.play(groups)
	const callOff = afterAnswer(() => {
		for (const start of starts) start()
		letGo()
	})
	stopLast = () => {
		callOff()
		letGo()
		for (const animation of playing) animation.cancel()
		for (const element of added) element.remove()
		roller.stop()
	}
}
