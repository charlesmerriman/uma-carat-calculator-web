import { EASE_OUT, canPlay, inWindow } from "../play"
import { beforeGlide } from "../glide"
import { createRoller } from "../roll"
import { onceAnswered } from "../timeline/onceAnswered"
import { CARD, LIST, landRow, lift, pageTop, piecesRound, undo } from "./rowsMove"

/**
 * ANOTHER PLAN OPENS. A banner both plans have glides from its place in
 * the one to its place in the other, and its figures roll over. What only the old
 * plan has slides out to the left, and what only the new one has is dealt in from
 * the right.
 *
 * Every row of the new plan is a new row to React, so the two are matched by their
 * banner. React has taken the old rows off the page by then (CaratCalculator gives
 * each plan a list of its own). The ones that were in the window are put back over
 * the new ones, nobody's any more: they are what stands there in the frame that
 * answers. When a new row takes over, the old one's pictures stay over its own
 * until those have loaded.
 */

const GLIDE_MS = 460
const DEAL_MS = 340
/** Rows that glide make their room first. With none to wait for, the first is dealt at once. */
const DEAL_AFTER_MS = 90
const DEAL_STEP_MS = 40
const LEAVE_MS = 150
const SIDEWAYS = 60
const TAB_MS = 240
/** Each count that can't be paid for, a little after the one over it. */
const SHORT_MS = 240
const SHORT_STEP_MS = 90
const OVER = "pull-input--over"
const NEUTRAL = "pull-input--neutral"
/** About what a window holds. Past it, rows are in place at once. */
const MOST = 16

const figuresOf = (row: HTMLElement): HTMLElement[] => {
	const card = [...row.querySelectorAll<HTMLElement>(CARD)].find((one) => one.offsetWidth > 0)
	return [...(card?.querySelectorAll<HTMLElement>("[data-figure]") ?? [])]
}

/** One for all of them: a figure is held by one roller at a time. */
let roller: ReturnType<typeof createRoller> | null = null

interface Was {
	row: HTMLElement
	box: DOMRect
	figures: string[]
}

/** A row of the new plan, the old plan's row of the same banner, and how far from its place it sets off. */
interface Move {
	row: HTMLElement
	from: Was | undefined
	y: number
}

/** Before the rows of another plan take the old ones' place; call what it returns once they have. */
export function beforeSwitch(): () => void {
	const list = document.querySelector<HTMLElement>(LIST)
	const area = document.querySelector<HTMLElement>("[data-staging]")
	const areaWidth = area?.offsetWidth ?? 0
	const top = pageTop()
	const listTop = list?.getBoundingClientRect().top ?? 0
	const play = beforeGlide(list ? piecesRound(list) : [])
	const was = new Map<string, Was>()
	for (const row of (list?.children ?? []) as Iterable<HTMLElement>) {
		const box = row.getBoundingClientRect()
		if (!inWindow(box)) continue
		// Its first child is the text React wrote (roll.ts).
		was.set(row.dataset.planKey ?? "", { row, box, figures: figuresOf(row).map((figure) => figure.firstChild?.nodeValue ?? "") })
	}

	return () => {
		landRow()
		const now = document.querySelector<HTMLElement>(LIST)
		if (!now || !canPlay()) return
		if (area?.isConnected) undo.push(lift(area, areaWidth))

		// Everything is read, then everything is written.
		/** How far the page scrolled itself, being shorter or longer now. */
		const scrolled = (pageTop() ?? 0) - (top ?? 0)
		const moved = now.getBoundingClientRect().top - scrolled - listTop
		const moves: Move[] = []
		for (const row of now.children as Iterable<HTMLElement>) {
			if (moves.length >= MOST) break
			const box = row.getBoundingClientRect()
			const from = was.get(row.dataset.planKey ?? "")
			if (!inWindow(box) && !from) continue
			const far = from ? from.box.top + scrolled - box.top : 0
			moves.push({ row, from, y: Math.max(-window.innerHeight, Math.min(window.innerHeight, far)) })
		}
		const starts: Array<() => void> = []
		if (scrolled === 0) play(piecesRound(now), { duration: GLIDE_MS, reach: window.innerHeight, start: (run) => starts.push(run) })

		// On the rows themselves and only those: a rule from the list down to its rows had the
		// browser restyle every element in the plan.
		for (const { row } of moves) row.dataset.behind = ""
		const old = document.createElement("div")
		old.className = `plan-left ${now.className}`
		old.inert = true
		const stays = new Set(moves.map(({ from }) => from?.row))
		for (const { row, box } of was.values()) {
			row.style.top = `${box.top - listTop - moved}px`
			old.append(row)
		}
		now.before(old)
		undo.push(() => {
			showRows(moves)
			old.remove()
		})
		let isOff = false
		undo.push(() => { isOff = true })
		onceAnswered(() => {
			if (isOff) return
			// Not in the frame that answers: each row that moves is a layer to hand over.
			for (const { row } of was.values()) if (!stays.has(row)) row.animate([{ transform: "none", opacity: 1 }, { transform: `translateX(${-SIDEWAYS}px)`, opacity: 0 }], { duration: LEAVE_MS, easing: "ease-in", fill: "forwards" })
			setOff(moves)
			for (const start of starts) start()
		})
	}
}

/**
 * A new picture is empty until it has loaded, and with this one that is a few frames
 * at best. The old row's is the same picture and is there: it lies over the new one
 * until then. The same banner's row has the same pictures in the same order. Reads
 * the page now; what it returns puts them there.
 */
function keepPictures(row: HTMLElement, old: HTMLElement): () => void {
	const drawn = (one: HTMLElement) => [...one.querySelectorAll("img")].filter((picture) => picture.offsetWidth > 0)
	const before = drawn(old)
	const pairs = drawn(row).flatMap((picture, index) => {
		const standIn = before[index]
		if (standIn?.src !== picture.src || !standIn.complete) return []
		const { offsetLeft, offsetTop, offsetWidth, offsetHeight } = picture
		return [{ picture, standIn, place: { left: `${offsetLeft}px`, top: `${offsetTop}px`, width: `${offsetWidth}px`, height: `${offsetHeight}px` } }]
	})
	return () => {
		for (const { picture, standIn, place } of pairs) {
			Object.assign(standIn.style, { position: "absolute", margin: "0", ...place })
			picture.decoding = "sync"
			picture.after(standIn)
			const go = () => standIn.remove()
			undo.push(go)
			// Loaded or not to be had: from here the frame shows what React gave it.
			picture.decode?.().then(go, go)
		}
	}
}

/**
 * A PLAN THAT WAS JUST COPIED is dealt onto the sheet, all of it from the right in
 * the order of its dates, and its tab takes its place. As the last row
 * lands, the pulls it can't pay for turn pink, from the top down. In the layout
 * effect of the sheet's first drawing. Returns what puts it there at once.
 */
export function dealPlan(): () => void {
	landRow()
	const list = document.querySelector<HTMLElement>(LIST)
	if (!list || !canPlay()) return () => {}
	const rows: HTMLElement[] = []
	for (const row of list.children as Iterable<HTMLElement>) {
		const box = row.getBoundingClientRect()
		if (rows.length >= MOST || box.top > window.innerHeight) break
		if (inWindow(box)) rows.push(row)
	}
	const tab = [...document.querySelectorAll<HTMLElement>("nav[aria-label=Plans] [aria-current=true]")].find((one) => one.offsetWidth > 0)
	const short = rows.flatMap((row) => [...row.querySelectorAll<HTMLElement>(`.${OVER}`)]).filter((field) => field.offsetWidth > 0)

	const waiting = tab ? [tab, ...rows] : rows
	for (const one of waiting) one.dataset.behind = ""
	for (const field of short) {
		// It was pink already to the browser, and would fade out of it while its row comes in.
		field.style.transition = "none"
		field.classList.replace(OVER, NEUTRAL)
	}
	/** What can't be paid for says so from here on. */
	const sayShort = (field: HTMLElement) => {
		field.style.transition = ""
		field.classList.replace(NEUTRAL, OVER)
	}
	let timer: ReturnType<typeof setTimeout> | undefined
	const animations: Animation[] = []
	const shortNext = (index: number) => {
		const field = short[index]
		if (!field) return
		sayShort(field)
		animations.push(field.animate([{ scale: "1" }, { scale: "1.1", offset: 0.4 }, { scale: "1" }], { duration: SHORT_MS, easing: "ease-out" }))
		timer = setTimeout(shortNext, SHORT_STEP_MS, index + 1)
	}
	// Each row in a frame of its own: all of them drawn in one is a long one on a slow device.
	const dealNext = (index: number) => {
		const row = rows[index]
		if (!row) {
			timer = setTimeout(shortNext, DEAL_MS * 0.6 - DEAL_STEP_MS, 0)
			return
		}
		delete row.dataset.behind
		animations.push(dealIn(row))
		timer = setTimeout(dealNext, DEAL_STEP_MS, index + 1)
	}
	const callOff = onceAnswered(() => {
		if (tab) {
			delete tab.dataset.behind
			animations.push(tab.animate([{ transform: "translateY(10px)", opacity: 0 }, { transform: "none", opacity: 1 }], { duration: TAB_MS, easing: EASE_OUT }))
		}
		dealNext(0)
	})
	undo.push(() => {
		callOff()
		clearTimeout(timer)
		for (const one of waiting) delete one.dataset.behind
		short.forEach(sayShort)
		for (const one of animations) one.cancel()
	})
	landOnInput()
	return landRow
}

const dealIn = (row: HTMLElement, delay = 0): Animation =>
	row.animate([{ transform: `translateX(${SIDEWAYS}px)`, opacity: 0 }, { transform: "none", opacity: 1 }], { duration: DEAL_MS, delay, easing: EASE_OUT, fill: "backwards" })

/** The next press or key has everything in its place. */
function landOnInput(): void {
	const input = ["pointerdown", "keydown"] as const
	for (const type of input) document.addEventListener(type, landRow, { capture: true, once: true })
	undo.push(() => {
		for (const type of input) document.removeEventListener(type, landRow, true)
	})
}

const showRows = (moves: Move[]): void => {
	for (const { row } of moves) delete row.dataset.behind
}

function setOff(moves: Move[]): void {
	showRows(moves)
	const animations: Animation[] = []
	const figures: HTMLElement[] = []
	let dealt = 0
	const after = moves.some(({ from }) => from) ? DEAL_AFTER_MS : 0
	roller ??= createRoller({ afterRedraw: true })
	// Everything is read, then everything is written.
	const shared = new Map(moves.flatMap(({ row, from }) => (from ? [[row, { its: figuresOf(row), keep: keepPictures(row, from.row) }]] : [])))
	for (const { row, from, y } of moves) {
		const both = shared.get(row)
		if (!from || !both) {
			animations.push(dealIn(row, after + dealt++ * DEAL_STEP_MS))
			continue
		}
		both.keep()
		from.row.remove()
		if (y !== 0) animations.push(row.animate([{ transform: `translateY(${y}px)` }, { transform: "none" }], { duration: GLIDE_MS, easing: EASE_OUT }))
		const { its } = both
		if (its.length !== from.figures.length) continue
		its.forEach((figure, index) => roller?.takeOver(figure, from.figures[index]))
		figures.push(...its)
	}
	roller.play([{ figures, delay: 120 }])

	landOnInput()
	undo.push(() => {
		for (const one of animations) one.cancel()
		roller?.stop()
	})
}
