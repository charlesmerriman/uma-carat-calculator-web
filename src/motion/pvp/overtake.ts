import { afterAnswer, canPlay, inWindow } from "../play"
import "./overtake.css"

/**
 * RANKINGS OVERTAKE. A list that knows its order a week ago opens in it, then the
 * climbers pull out one after another, pass the rows above them and settle into
 * today's order, and each row's arrow appears as it passes.
 *
 * The rows are in today's order from the first moment: only their drawing is
 * elsewhere. The places, 1 to 10, are the lanes and stay still, so a row's own
 * number is moved the other way by as much as its row. What a row costs is two
 * layers, and only the rows on screen get any.
 *
 * A row somebody can see is never left in the old order: a list on screen plays at
 * once. Only one wholly off screen waits in it, and plays as its first row comes in.
 * Once a session for each list.
 *
 * A tab opens up to four lists at once, in the frame that answers a press. So they
 * are measured together, before any is touched, and that frame only puts the rows
 * someone can see in their old places: the rest, and all the passing needs, is after it.
 */

/** She pulls out slowly, over the first quarter: long enough to read the old order, and the list is never seen waiting. */
const PASS_MS = 900
const STEP_MS = 160
/** When, into a pass, the two rows are level. */
const LEVEL_MS = 480
/** A row that wasn't among these a week ago comes up into its place from this far below. */
const RISE_PX = 18

/** A row's place a week ago, counted from 0; null for one that is new, or was further down than the list goes. */
export type WasAt = number | null

interface Row {
	/** The list's own item, which is what one row is drawn over another by. */
	item: HTMLElement
	/** All of the row's drawing. */
	row: HTMLElement
	place: HTMLElement
	arrow: HTMLElement | null
	/** How far below its own place it starts. Null: it comes up into it. */
	from: number | null
	/** On screen as the list opened. */
	isSeen: boolean
}

const keyOf = (list: string) => `overtaken:${list}`
/** For a browser that refuses to keep it: once for this page's life. */
const overtaken = new Set<string>()

export function hasPlayed(list: string): boolean {
	try {
		return sessionStorage.getItem(keyOf(list)) !== null
	} catch {
		return overtaken.has(list)
	}
}

function played(list: string): void {
	try {
		sessionStorage.setItem(keyOf(list), "1")
	} catch {
		overtaken.add(list)
	}
}

/**
 * No lane twice. A row with no word of a week ago stands in today's place, which can be where another one says
 * she was: that one comes up into her place, as a new row does.
 */
function eachLaneOnce(was: WasAt[]): WasAt[] {
	const taken = new Set(was.filter((lane, index) => lane === index))
	return was.map((lane, index) => {
		if (lane === null || lane === index) return lane
		if (taken.has(lane)) return null
		taken.add(lane)
		return lane
	})
}

function readRows(list: HTMLElement, was: WasAt[]): Row[] {
	const found = eachLaneOnce(was).flatMap((from, index) => {
		const item = list.children[index] as HTMLElement | undefined
		const place = item?.querySelector<HTMLElement>("[data-place]")
		return item && place?.parentElement ? [{ from, item, place, row: place.parentElement }] : []
	})
	// By the list's own items, which never move. A row can be the last list's, still on its way home from there.
	const boxes = found.map(({ item }) => item.getBoundingClientRect())
	return found.map(({ item, row, place, from: lane }, at) => {
		const from = lane === null ? null : (boxes[lane] ?? boxes[at]).top - boxes[at].top
		return { item, row, place, arrow: row.querySelector<HTMLElement>("[data-movement]"), from, isSeen: crosses(boxes[at], from) }
	})
}

/** How much of a list is on screen, in rows: under one is a sliver nobody reads. */
function rowsInView(list: HTMLElement): number {
	const box = list.getBoundingClientRect()
	return box.width === 0 ? 0 : Math.max(0, Math.min(box.bottom, window.innerHeight) - Math.max(box.top, 0)) / list.children[0].getBoundingClientRect().height
}

/** Whether a row is on screen where it ends up or where it starts. */
const crosses = (box: DOMRect, from: number | null) => inWindow(box) || inWindow(new DOMRect(box.x, box.y + (from ?? 0), box.width, box.height))

/** Draw a row where it was a week ago, without its arrow. */
function hold({ row, place, arrow, from }: Row): void {
	row.dataset.overtake = "held"
	if (arrow) arrow.style.opacity = "0"
	if (from === null) for (const cell of row.children) { if (cell !== place && cell instanceof HTMLElement) cell.style.opacity = "0" }
	else if (from !== 0) {
		row.style.translate = `0 ${from}px`
		place.style.translate = `0 ${-from}px`
	}
}

/** The lists one press opened: each says how it is measured, and gets back how it is drawn. */
let opening: Array<() => () => void> = []
function together(measure: () => () => void): void {
	// Still before the page is painted: these run as soon as React is done with the press.
	if (opening.length === 0) queueMicrotask(() => {
		const lists = opening
		opening = []
		for (const draw of lists.map((read) => read())) draw()
	})
	opening.push(measure)
}

/** Draw the list as it stood, and play it once it is seen. In a layout effect. Returns how to end it at once. */
export function overtake(list: HTMLElement, name: string, was: WasAt[]): () => void {
	if (!canPlay() || typeof IntersectionObserver === "undefined" || hasPlayed(name)) return () => {}
	let rows: Row[] = []
	const animations: Animation[] = []

	const letGo = () => {
		for (const { row, place, arrow } of rows) {
			for (const element of [row, place, arrow, ...row.children]) {
				if (!(element instanceof HTMLElement)) continue
				element.style.translate = ""
				element.style.opacity = ""
			}
		}
	}
	let landed = false
	const land = () => {
		// Once: by the time the last animation is done these rows may be in the next list, starting over.
		if (landed) return
		landed = true
		seen?.disconnect()
		callOff()
		list.removeEventListener("click", land, true)
		for (const animation of animations) animation.cancel()
		animations.length = 0
		letGo()
		for (const { item, row } of rows) {
			row.dataset.overtake = "home"
			item.style.zIndex = ""
			row.querySelector(":scope > .overtake-plate")?.remove()
		}
		// Not in the same frame: the row's own hover transition would take it home slowly. The next list may have it by then.
		afterAnswer(() => {
			for (const { row } of rows) if (row.dataset.overtake === "home") delete row.dataset.overtake
		})
	}

	const run = () => {
		letGo()
		const boxes = rows.map(({ item }) => item.getBoundingClientRect())
		const seenNow = rows.map(({ from }, index) => crosses(boxes[index], from))
		const inset = rows[0].row.children[1]?.getBoundingClientRect().left - boxes[0].left - 6
		const play = (element: Element | null, keyframes: Keyframe[], timing: KeyframeAnimationOptions) => {
			if (element) animations.push(element.animate(keyframes, { fill: "backwards", ...timing }))
		}
		const climbs = (from: number | null) => from === null || from > 0
		// One who falls sets off with the one passing her. A turn nobody can see is no turn, so none is a pause.
		let turn = 0
		let turns = 0
		const delays = rows.map(({ from }, index) => {
			if (climbs(from) && seenNow[index]) turn = turns++
			return turn * STEP_MS
		})
		rows.forEach(({ item, row, place, arrow, from }, index) => {
			if (!seenNow[index]) return
			row.dataset.overtake = "passing"
			const plate = document.createElement("i")
			plate.className = "overtake-plate"
			plate.style.left = `${inset}px`
			const shade = document.createElement("i")
			plate.append(shade)
			row.append(plate)
			// One who passes is over the rest, and one who is passed under it.
			item.style.zIndex = from === 0 ? "1" : climbs(from) ? "2" : "0"
			if (from === 0) return
			const delay = delays[index]
			play(arrow, [{ transform: `translateY(${climbs(from) ? 7 : -7}px)`, opacity: 0 }, { transform: "none", opacity: 1 }], { duration: 260, delay: delay + LEVEL_MS, easing: "ease-out" })
			if (from === null) {
				for (const cell of row.children) {
					if (cell !== place && cell !== plate) play(cell, [{ transform: `translateY(${RISE_PX}px)`, opacity: 0 }, { transform: "none", opacity: 1 }], { duration: 320, delay: delay + LEVEL_MS, easing: "ease-out" })
				}
				return
			}
			const timing = { duration: PASS_MS, delay, easing: "ease-in-out" }
			/** The way home from `y`: she pulls out, is past, and settles. */
			const home = (y: number) =>
				[[1, 0], [climbs(from) ? 0.9 : 0.97, 0.25], [0.02, 0.82], [0, 1]].map(([left, offset]) => ({ transform: `translateY(${y * left}px)`, offset }))
			play(row, home(from), timing)
			play(place, home(-from), timing)
			if (climbs(from)) play(shade, [{ opacity: 0 }, { opacity: 1, offset: 0.25 }, { opacity: 1, offset: 0.75 }, { opacity: 0 }], timing)
		})
		// With nothing to see it was not this list's turn.
		if (animations.length > 0) played(name)
		void Promise.allSettled(animations.map(({ finished }) => finished)).then(land)
	}

	let callOff = () => {}
	let seen: IntersectionObserver | null = null
	together(() => {
		if (landed) return () => {}
		rows = readRows(list, was)
		const inView = rows.length > 0 ? rowsInView(list) : 0
		return () => {
			if (rows.length === 0) return
			if (inView >= 1) {
				for (const one of rows) if (one.isSeen) hold(one)
				callOff = afterAnswer(run)
			} else if (inView === 0) callOff = afterAnswer(() => {
				for (const one of rows) hold(one)
				const height = Math.round(rows[0].item.getBoundingClientRect().height)
				seen = new IntersectionObserver(([entry]) => {
					if (!entry.isIntersecting) return
					seen?.disconnect()
					run()
				}, { rootMargin: `-${height}px 0px` })
				seen.observe(list)
			})
		}
	})
	// A row pressed is a row wanted now.
	list.addEventListener("click", land, true)
	return land
}
