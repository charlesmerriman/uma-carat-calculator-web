import type { PvpRun } from "../../types/pvpRun"
import { caratsText } from "../../utils/runCarats"
import { EASE_OUT, MOVE_MS, canPlay } from "../play"
import { createRoller } from "../roll"
import "./dayPays.css"

/**
 * A FINISHED DAY PAYS OUT: what each ticket paid goes up into the day's total,
 * which counts up to what the day came to.
 *
 * The race that finishes a day is logged a screen below that total. So the total
 * is held out of sight and this waits until the player has scrolled it into view.
 * A day plays once, in the visit that finished it. Any press, another day's tab
 * and another change to the runs end it, waiting or playing, with the total there.
 *
 * It finds its parts by what the page marks: `data-day` on the day's card,
 * `data-day-pay` on its total and `data-pay` on each ticket's carats.
 */

const FLIGHT_MS = 520
/** Further apart than the usual 40: these are amounts to be read and added up. */
const APART_MS = 110
/** How much of its flight is behind an amount as it reaches the total. */
const ARRIVES = 0.82
/** The last digit is still turning when the last amount is gone. */
const LAST_TURN_MS = 150
/** The press first: the winner lands and her ticket's carats come up. */
const FIRST_MS = 700
/** Room around a ticket's words, for the chip they travel in. */
const PAD_X = 9
const PAD_Y = 3

const roller = createRoller()
/** The day on show at the last draw. Only a total that wasn't there then is new. */
let last: { day: string | undefined; isPaid: boolean } | null = null
const paidOut = new Set<string>()
let stop = () => {}

/** After every draw of the page. `changed`: the one run that is not what it was, null when several are. */
export function dayDrawn(page: HTMLElement, changed?: PvpRun | null): void {
	const card = page.querySelector<HTMLElement>("[data-day]")
	const total = card?.querySelector<HTMLElement>("[data-day-pay]")
	const was = last
	last = { day: card?.dataset.day, isPaid: !!total }
	const isSameDay = was?.day === last.day
	if (changed !== undefined || !isSameDay) stop()
	if (!changed || !card || !total || !isSameDay || was?.isPaid || !canPlay() || `${changed.day}` !== last.day) return
	const day = `${changed.kind} ${changed.event} ${changed.day}`
	if (paidOut.has(day)) return
	paidOut.add(day)
	waitToPay(card, total)
}

export function dayGone(): void {
	stop()
	last = null
}

/** All of it in the window, and not behind the rows pinned to its top. */
function isSeen(total: HTMLElement): boolean {
	const { left, top, bottom, width, height } = total.getBoundingClientRect()
	return top > 0 && bottom < innerHeight && total.contains(document.elementFromPoint(left + width / 2, top + height / 2))
}

function waitToPay(card: HTMLElement, total: HTMLElement): void {
	total.style.opacity = "0"
	let frame = 0
	let payment: (() => void) | null = null
	const look = () => {
		frame = 0
		if (payment || !isSeen(total)) return
		removeEventListener("scroll", onScroll, true)
		payment = pay(card, total, stop)
	}
	const onScroll = () => { frame ||= requestAnimationFrame(look) }
	const first = setTimeout(() => {
		// Captured: on a desktop it is a box in the page that scrolls, and that doesn't reach the window.
		addEventListener("scroll", onScroll, { capture: true, passive: true })
		look()
	}, FIRST_MS)
	// Not pointerdown: a thumb comes down to scroll up to the total.
	const onPress = () => stop()
	addEventListener("click", onPress, true)
	stop = () => {
		stop = () => {}
		clearTimeout(first)
		cancelAnimationFrame(frame)
		removeEventListener("scroll", onScroll, true)
		removeEventListener("click", onPress, true)
		payment?.()
		total.style.opacity = ""
	}
}

/** Sends the tickets' amounts up. Calls `done` after the last one, and returns how to clear them away. */
function pay(card: HTMLElement, total: HTMLElement, done: () => void): () => void {
	const base = card.getBoundingClientRect()
	const end = total.getBoundingClientRect()
	const tickets = [...card.querySelectorAll<HTMLElement>("[data-pay]")].map((words) => {
		// The words, not their box: on a phone that is as wide as the squares.
		const range = document.createRange()
		range.selectNodeContents(words)
		return { paid: Number(words.dataset.pay), text: words.textContent, box: range.getBoundingClientRect() }
	})
	/** In the card and not over the page, so they go along when it is scrolled. */
	const place = (one: HTMLElement, box: { left: number; top: number; width: number; height: number }) => {
		one.setAttribute("aria-hidden", "true")
		Object.assign(one.style, {
			left: `${box.left - base.left - card.clientLeft}px`, top: `${box.top - base.top - card.clientTop}px`, width: `${box.width}px`, height: `${box.height}px`,
		})
	}
	// Stands in for the total and counts up, with the total under it as the page wrote it.
	const counter = document.createElement("div")
	counter.className = `${total.className} day-sum`
	place(counter, end)
	const figure = document.createElement("span")
	figure.dataset.figure = "end"
	const sum = document.createTextNode("")
	figure.append(sum)
	counter.append(figure)

	const chips = tickets.map(({ text, box }) => {
		const chip = document.createElement("span")
		chip.className = "day-chip"
		chip.textContent = text
		place(chip, { left: box.left - PAD_X, top: box.top - PAD_Y, width: box.width + 2 * PAD_X, height: box.height + 2 * PAD_Y })
		return chip
	})
	card.append(counter, ...chips)

	const timers: Array<ReturnType<typeof setTimeout>> = []
	let added = 0
	const flights = chips.map((chip, index) => {
		const { paid, box } = tickets[index]
		const [x, y] = [end.right - box.right, end.top + end.height / 2 - box.top - box.height / 2]
		const delay = index * APART_MS
		timers.push(setTimeout(() => {
			added += paid
			sum.data = caratsText(added)
			if (index === 0) roller.learn([figure])
			else roller.play([{ figures: [figure], delay: 0, duration: MOVE_MS }])
		}, delay + FLIGHT_MS * ARRIVES))
		return chip.animate(
			[
				{ transform: "scale(0.9)", opacity: 0 },
				{ transform: "none", opacity: 1, offset: 0.14 },
				{ transform: `translate(${x}px, ${y + 17}px) scale(0.92)`, opacity: 1, offset: ARRIVES },
				{ transform: `translate(${x}px, ${y + 4}px) scale(0.4)`, opacity: 0 },
			],
			{ duration: FLIGHT_MS, delay, easing: "cubic-bezier(0.45, 0.05, 0.35, 1)", fill: "both" }
		)
	})
	// Cleared away together: one at a time has the browser draw the card again under those still on their way.
	flights.at(-1)?.finished.then(() => {
		timers.push(setTimeout(() => {
			done()
			total.animate([{ transform: "none" }, { transform: "scale(1.16)", offset: 0.4 }, { transform: "none" }], { duration: MOVE_MS, easing: EASE_OUT })
		}, LAST_TURN_MS))
	}, () => {})
	return () => {
		for (const timer of timers) clearTimeout(timer)
		for (const flight of flights) flight.cancel()
		roller.stop()
		for (const one of [counter, ...chips]) one.remove()
	}
}
