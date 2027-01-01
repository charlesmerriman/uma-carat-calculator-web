import { passing as passFrames } from "../glide"
import { EASE_OUT, GLIDE_MS, afterAnswer, canPlay, inWindow } from "../play"
import { cutOff, nowPlaying } from "./cutOff"
import { digitWidth, holdDay, type DayTurn } from "./dayTurn"
import { holdRow } from "./holdRow"
import "./orderUmas.css"

/**
 * TWO MARKED UMAS TRADE PLACES on Legend Races. They slide past each other, the
 * one that was moved on top, and each day that is different now turns over.
 *
 * The Marked chart keeps her in two lists, her name at the left and her days at
 * the right, so both of her rows slide, and her bar and her day go sideways
 * to where they belong. On a phone it is one card in a row to swipe, which stays
 * with the uma that was moved.
 *
 * ANOTHER GOAL for one of them moves the same bars and days, and nobody trades
 * places: hers go first, then the next one's, as the queue passes it on.
 *
 * Pressed again halfway, everything sets off from where it is.
 */

/** How much larger the one on top gets halfway, and how much smaller the one under her. */
const OVER = 1.04
const UNDER = 0.96
/** From one line to the next when a goal changed, for eight of them. */
const STEP_MS = 40
const STEPS = 8
/** When two trade places their days turn once the two have passed each other; for a goal the days are all there is to see. */
const PAST_MS = 200

const middle = ({ x, y, width, height }: DOMRect) => ({ x: x + width / 2, y: y + height / 2 })
const textOf = (figure: HTMLElement) => figure.firstChild?.nodeValue ?? ""
const figureIn = (row: HTMLElement) => row.querySelector<HTMLElement>("[data-figure]")
/** The chart's lines at the batches to come: a later last day moves them closer together. */
const batchesIn = (panel: Element | null) => [...(panel?.querySelectorAll<HTMLElement>("[data-batch-line]") ?? [])]
/** Her bars and her day: only the chart's list of days has them loose in the row. */
const daysIn = (row: HTMLElement) => [...row.querySelectorAll<HTMLElement>(":scope > [data-days]")]

interface Move {
	element: HTMLElement
	keyframes: Keyframe[]
	pseudoElement?: string
	delay?: number
}

/** Before the order changes, with the arrow that changes it; call what it returns once the page has changed. */
export const beforeOrder = (arrow: HTMLElement): (() => void) => beforeDays(arrow, false)

/** The same for her goal, with the field that changes it. */
export const beforeGoal = (field: HTMLElement): (() => void) => beforeDays(field, true)

function beforeDays(pressed: HTMLElement, isGoal: boolean): () => void {
	if (!canPlay()) return () => {}
	const panel = pressed.closest("section")
	const moved = pressed.closest<HTMLElement>("[data-marked]")
	const rowsNow = () => [...(panel?.querySelectorAll<HTMLElement>("[data-marked]") ?? [])]
	const before = new Map(rowsNow().map((row, place) => {
		const figure = figureIn(row)
		const box = row.getBoundingClientRect()
		return [row, { place, figure, isSeen: inWindow(box), at: middle(box), day: figure && textOf(figure), days: daysIn(row).map((one) => one.getBoundingClientRect()) }] as const
	}))
	const batches = new Map(batchesIn(panel).map((line) => [line, line.getBoundingClientRect().x]))
	cutOff()
	// All of this before the change, for the browser to lay it out together with it.
	const held = isGoal ? null : holdRow(moved?.parentElement)
	const turns = new Map<HTMLElement, DayTurn>()
	for (const { figure, day, isSeen } of before.values()) if (figure && day && isSeen) turns.set(figure, holdDay(figure, day))

	return () => {
		const dropHeld = () => {
			held?.letGo()
			for (const turn of turns.values()) turn.end()
		}
		if (!moved?.isConnected) return dropHeld()
		held?.show(moved)
		// Everything read first.
		const after = rowsNow().map((row, place) => (
			{ row, place, box: row.getBoundingClientRect(), figure: figureIn(row), days: daysIn(row).map((one) => ({ one, box: one.getBoundingClientRect() })) }
		))

		const moves: Move[] = batchesIn(panel).flatMap((line) => {
			const x = (batches.get(line) ?? 0) - line.getBoundingClientRect().x
			return !batches.has(line) || x === 0 ? [] : [{ element: line, keyframes: [{ transform: `translateX(${x}px)` }, { transform: "none" }] }]
		})
		const hers = after.find(({ row }) => row.dataset.marked === moved.dataset.marked)?.place ?? 0
		/** Her two lists are numbered one after the other, so a line is told by its place in its own. */
		const inList = after.filter(({ row }) => row.parentElement === moved.parentElement).length
		const delayOf = (place: number) => (isGoal ? Math.min(STEPS, Math.max(0, (place % inList) - (hers % inList))) * STEP_MS : 0)
		/** Of whoever comes into the window: the ones in it are held already. */
		const late: Array<[figure: HTMLElement, was: string]> = []
		/** Who lies over whom once they are off: until then nobody overlaps. */
		const passing: Array<{ row: HTMLElement; isCard: boolean; isMoved: boolean }> = []
		for (const { row, place, box, figure, days } of after) {
			const was = before.get(row)
			if (!was) continue
			const isMoved = !isGoal && row.dataset.marked === moved.dataset.marked
			const delay = delayOf(place)
			const at = middle(box)
			const [x, y] = [was.at.x - at.x, was.at.y - at.y]
			// The chart's list of days is see-through, with the batches' lines behind it, and only slides.
			const isCard = row.querySelector(".uma-frame") !== null
			const trades = was.place !== place
			// There now, or there before: on a phone the one she passes can leave the window.
			const isSeen = was.isSeen || inWindow(box) || inWindow(new DOMRect(box.x + x, box.y + y, box.width, box.height))
			if ((x !== 0 || y !== 0 || isMoved) && isSeen) {
				const scale = isCard && trades ? (isMoved ? OVER : UNDER) : 1
				moves.push({ element: row, keyframes: passFrames(x, y, scale) })
				passing.push({ row, isCard, isMoved })
				if (isCard && isMoved) moves.push({ element: row, pseudoElement: "::before", keyframes: [{ opacity: 0 }, { opacity: 1 }, { opacity: 0 }] })
			}
			for (const [index, { one, box: is }] of days.entries()) {
				const old = index === days.length - 1 ? was.days.at(-1) : days.length === was.days.length ? was.days[index] : undefined
				// A stretch of days she didn't have before.
				if (!old) {
					if (index < days.length - 1) moves.push({ element: one, delay, keyframes: [{ opacity: 0 }, { opacity: 1 }] })
					continue
				}
				// Her day is words, and never stretched.
				const isBar = index < days.length - 1
				if (old.x === is.x && (!isBar || old.width === is.width)) continue
				const stretch = isBar && is.width > 0 ? ` scaleX(${old.width / is.width})` : ""
				moves.push({ element: one, delay, keyframes: [{ transform: `translateX(${old.x - is.x}px)${stretch}`, transformOrigin: "0 50%" }, { transform: "none", transformOrigin: "0 50%" }] })
			}
			if (figure && isSeen && was.day && was.day !== textOf(figure) && !turns.has(figure)) late.push([figure, was.day])
		}

		// Where they were, until the frame after the answer. Nothing is read after this.
		for (const [figure, day] of late) turns.set(figure, holdDay(figure, day))
		const waiting = moves.filter(({ pseudoElement }) => !pseudoElement)
		const letGo = () => { for (const { element } of waiting) element.style.transform = element.style.transformOrigin = element.style.opacity = "" }
		for (const { element, keyframes: [first] } of waiting) Object.assign(element.style, first)

		const playing: Animation[] = []
		let frame = 0
		const stop = () => {
			callOff()
			cancelAnimationFrame(frame)
			for (const one of playing) one.cancel()
			letGo()
			for (const { row } of passing) {
				delete row.dataset.passes
				row.style.zIndex = ""
			}
			dropHeld()
		}
		const callOff = afterAnswer(() => {
			// A read, so before anything is written.
			const figure = after.find((one) => one.figure)?.figure
			const digit = figure ? digitWidth(figure) : 0
			letGo()
			for (const { row, isCard, isMoved } of passing) {
				if (isCard) row.dataset.passes = isMoved ? "over" : "under"
				else if (isMoved) row.style.zIndex = "1"
			}
			const moving = moves.map(({ element, keyframes, pseudoElement, delay }) => element.animate(keyframes, { duration: GLIDE_MS, easing: EASE_OUT, pseudoElement, delay, fill: "backwards" }))
			playing.push(...moving)
			// The days are built one a frame: all of them in this one would hold a slow device up.
			const begun = performance.now()
			const waitingTurns = [...turns]
			const turnNext = () => {
				const next = waitingTurns.shift()
				if (!next) return void Promise.all(playing.map((one) => one.finished)).then(stop, () => {})
				const [figure, turn] = next
				const place = after.find((one) => one.figure === figure)?.place ?? 0
				playing.push(...turn.start(textOf(figure), digit, (isGoal ? delayOf(place) : PAST_MS) - (performance.now() - begun)))
				frame = requestAnimationFrame(turnNext)
			}
			turnNext()
		})
		nowPlaying(stop)
	}
}
