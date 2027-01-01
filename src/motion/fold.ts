import { motionMode } from "../services/motionStore"
import { EASE_OUT, afterAnswer, canPlay } from "./play"

/**
 * MAKING ROOM. A foldout's page is laid out in one step, open or shut, and never
 * by a growing height, which lays all of it out again in every frame. What moves
 * is laid over that: whatever is below the body slides down to make room, and the
 * body clears once it is out of the way. Shutting takes half the time: the body is
 * gone in the frame that answers the press and what was below it slides up, unless
 * that would hang out of the card it is in, which then waits for it.
 *
 * On Max the body is uncovered from under its head instead, and the box it all sits
 * in grows with it (max/uncover.ts): that is a clip, which the page draws again in
 * every frame, and a slow computer can't keep up with it.
 *
 * components/Fold.tsx is the piece to use. This is its code, fetched on demand.
 *
 * Every distance is measured and none is worked out: the page is laid out once
 * with the body and once without it, so a gap, a margin, a second column or a
 * page that is taller than what is on it all come out right.
 */

const OPENING = { duration: 240, easing: EASE_OUT }
const SHUTTING = { duration: 120, easing: "cubic-bezier(0.4, 0, 1, 1)" }
/** The body already gone, only what was below it moves, and that comes to rest. */
const SLIDING_UP = { duration: 120, easing: EASE_OUT }
/** More than this under the body in the window and it is not a page any more but a list to redraw: it opens at once. */
const MOST = 40
/** How many parts are let go of in one frame: each is drawn again for it, and all at once is a long frame. */
const AT_A_TIME = 2
/** How far past the window's edge what leaves it goes, counted in the way there: it slows down at the end, and would linger over the body. */
const PAST = 1.3
/** Never moved, and nothing that holds it: the course map may be pinned, and nothing there may flicker. */
const STAYS = "#course-map, [data-course-stuck]"

/** One thing that moves, by how open the fold is: 0 shut, 1 open. */
export interface Part {
	element: HTMLElement
	frame: (open: number) => Keyframe
	/** What a part is held by until it sets off. */
	hold: (open: number) => void
	letGo: () => void
}

interface Run {
	/** How open it is at this moment. */
	open: () => number
	/** Take everything off the page that isn't the page's own. */
	stop: () => void
}
const runs = new WeakMap<HTMLElement, Run>()

/** What pieces are held away from their place by: two foldouts at once can both be holding one. */
const held = new WeakMap<HTMLElement, number>()
function holdBy(element: HTMLElement, pixels: number): () => void {
	const add = (by: number) => {
		const total = (held.get(element) ?? 0) + by
		held.set(element, total)
		element.style.translate = total === 0 ? "" : `0 ${total}px`
	}
	// Or a piece with a transition of its own would drift to where it is held.
	element.style.transition = "none"
	add(pixels)
	let isHeld = true
	return () => {
		if (isHeld) add(-pixels)
		isHeld = false
	}
}

/** Nothing of the body is seen until what is below is this far out of its way: the two would be read through each other. */
const CLEARS_FROM = 0.75
const clearing = (isOpen: number) => Math.max(0, (isOpen - CLEARS_FROM) / (1 - CLEARS_FROM))
const clears = (body: HTMLElement): Part => ({
	element: body,
	frame: (isOpen) => ({ opacity: clearing(isOpen) }),
	hold: (isOpen) => { body.style.opacity = String(clearing(isOpen)) },
	letGo: () => { body.style.opacity = "" },
})

/** A box the body sits in, as it is with it and without. */
export interface Around { box: HTMLElement; open: DOMRect; shut: DOMRect }
/** Max's own parts in place of the body's clearing, and what it has added to the page for them (max/uncover.ts). */
export type Uncover = (body: HTMLElement, height: number, around: Around[]) => { parts: Part[]; feet: HTMLElement[] }
let uncover: Uncover | null = null
const uncovers = () => uncover !== null && motionMode() === "max"
/** Called once that code is here, and only under Max. */
export const uncoverWith = (code: Uncover): void => { uncover = code }

interface Level { parent: HTMLElement; below: HTMLElement[] }
type Tops = Map<HTMLElement, DOMRect>

/** Everything that comes after the body on the page, box by box outwards. */
function levelsFrom(body: HTMLElement): Level[] {
	const levels: Level[] = []
	for (let child = body; child.parentElement && child !== document.body; child = child.parentElement) {
		const below: HTMLElement[] = []
		for (let next = child.nextElementSibling; next; next = next.nextElementSibling) if (next instanceof HTMLElement) below.push(next)
		levels.push({ parent: child.parentElement, below })
	}
	return levels
}

/** Where all of it is now. A list is in order down the page, so a few in a row past `bottom` are the end of it. */
function measure(levels: Level[], bottom: number): Tops {
	const boxes: Tops = new Map()
	for (const { parent, below } of levels) {
		boxes.set(parent, parent.getBoundingClientRect())
		let past = 0
		for (const element of below) {
			const box = element.getBoundingClientRect()
			boxes.set(element, box)
			past = box.top > bottom ? past + 1 : 0
			if (past === 4) break
		}
	}
	return boxes
}

interface Room { parts: Part[]; feet: HTMLElement[] }

/**
 * What slides, from where it is with the body to where it is without. Null where
 * too much would, or what may not. A body taller than what is left of the window
 * sends them not much further than the window's edge: the rest of the way would be an
 * empty page. Not on Max, whose body is seen all the way.
 */
function slides(levels: Level[], open: Tops, shut: Tops, isLaidOutOpen: boolean): { parts: Part[]; around: Around[] } | null {
	const parts: Part[] = []
	/** How much of its way each of them goes, once the first has said. */
	let goes = 0
	const around: Around[] = []
	for (const { parent, below } of levels) {
		for (const element of below) {
			const [is, was] = [open.get(element), shut.get(element)]
			if (!is || !was || is.width === 0 || was.top > window.innerHeight || is.bottom < 0) continue
			const by = is.top - was.top
			if (Math.abs(by) < 0.5) continue
			if (parts.length > MOST || element.matches(STAYS) || element.querySelector(STAYS)) return null
			goes ||= uncovers() ? 1 : Math.min(1, Math.max(1, window.innerHeight - was.top) * PAST / Math.abs(by))
			const way = by * goes
			const off = (isOpen: number) => (isLaidOutOpen ? way * isOpen - by : way * isOpen)
			let letGo = () => {}
			parts.push({
				element,
				frame: (isOpen) => ({ transform: `translateY(${off(isOpen)}px)` }),
				hold: (isOpen) => { letGo = holdBy(element, off(isOpen)) },
				letGo: () => letGo(),
			})
		}
		const [is, was] = [open.get(parent)!, shut.get(parent)!]
		// A box that is no taller for it: nothing outside it has moved either.
		if (is.height - was.height < 0.5) break
		around.push({ box: parent, open: is, shut: was })
	}
	return { parts, around }
}

/** Shutting moves the head: a centred window, the end of a page that gets shorter. */
const headMoves = (levels: Level[], open: Tops, shut: Tops) => Math.abs(open.get(levels[0].parent)!.top - shut.get(levels[0].parent)!.top) > 0.5

/**
 * What has to move for this body, which is on the page, open. Null when nothing
 * should play: the head itself would move, or too much would.
 */
function roomFor(body: HTMLElement): Room | null {
	const levels = levelsFrom(body)
	const { height, width } = body.getBoundingClientRect()
	if (height === 0) return null
	const open = measure(levels, window.innerHeight + height + 200)
	// Out of the page for one layout, by its place and at its own width, so nothing in it is styled or laid
	// out again. `fixed`, which a scroller doesn't count: near its end it moves up, as it will once this is gone.
	const scroller = scrollerOf(body)
	const at = scroller.scrollTop
	const own = { position: body.style.position, width: body.style.width }
	Object.assign(body.style, { position: "fixed", width: `${width}px` })
	const shut: Tops = new Map()
	for (const element of open.keys()) shut.set(element, element.getBoundingClientRect())
	Object.assign(body.style, own)
	if (scroller.scrollTop !== at) scroller.scrollTop = at

	if (headMoves(levels, open, shut)) return null
	const moving = slides(levels, open, shut, true)
	if (!moving) return null
	const { parts, around } = moving
	// The body first: its animation is the one whose end is the end.
	if (uncover && uncovers()) {
		const own = uncover(body, height, around)
		return { parts: [...own.parts, ...parts], feet: own.feet }
	}
	return { parts: [clears(body), ...parts], feet: [] }
}

/** From how open it is to all the way there. Shutting, `gone` is called once it is, with everything still held at its last frame. */
function play(body: HTMLElement, room: Room, from: number, to: 0 | 1, gone?: () => void): void {
	if (room.parts.length === 0) return
	const timing = { ...(to ? OPENING : gone ? SHUTTING : SLIDING_UP), fill: "both" as const }
	let animations: Animation[] = []
	let isThere = false
	let turn = 0
	/** Every part stands where the page has it, so they needn't all be let go in one frame. */
	const letGoInTurn = (next: number) => {
		if (next >= animations.length) return stopFold(body)
		// The body by itself: it is as big as several of the others.
		const until = next === 0 && to ? 1 : next + AT_A_TIME
		for (const animation of animations.slice(next, until)) animation.cancel()
		turn = requestAnimationFrame(() => letGoInTurn(until))
	}
	// A piece as tall as the window (a page's whole list) is a layer from its first time on: made one and taken back,
	// all of it is drawn again, twice for each press. `opacity`, since with `transform` what is fixed in it would hang from it.
	for (const { element } of room.parts) if (element !== body && element.offsetHeight > window.innerHeight) element.style.willChange = "opacity"
	// Opening waits for the frame after the answer, which has the body to draw as it is.
	if (to) for (const part of room.parts) part.hold(from)
	const begin = () => {
		animations = room.parts.map(({ element, frame, letGo }) => {
			letGo()
			// Added to what it has, so two foldouts can move one thing, and so can the page.
			const end = frame(to)
			const bend = (CLEARS_FROM - from) / (to - from)
			const frames = "opacity" in end && bend > 0 && bend < 1 ? [frame(from), { ...frame(CLEARS_FROM), offset: bend }, end] : [frame(from), end]
			return element.animate(frames, { ...timing, composite: "opacity" in end || "clipPath" in end ? "replace" : "add" })
		})
		animations[0].finished.then(() => {
			if (runs.get(body) !== run) return
			isThere = true
			if (!gone) return letGoInTurn(0)
			gone()
			stopFold(body)
		}, () => {})
	}
	const callOff = to ? afterAnswer(begin) : (begin(), () => {})
	// A foot is fixed to the window: scrolled, it would stay behind.
	const dropFeet = () => { for (const foot of room.feet) foot.remove() }
	window.addEventListener("scroll", dropFeet, { capture: true, passive: true, once: true })
	const run: Run = {
		open: () => {
			if (isThere) return to
			const progress = animations[0]?.effect?.getComputedTiming().progress
			return typeof progress === "number" ? from + (to - from) * progress : from
		},
		stop: () => {
			callOff()
			cancelAnimationFrame(turn)
			window.removeEventListener("scroll", dropFeet, { capture: true })
			for (const part of room.parts) {
				part.letGo()
				part.element.style.transition = ""
			}
			for (const animation of animations) animation.cancel()
			dropFeet()
			runs.delete(body)
		},
	}
	runs.set(body, run)
}

/** Put the page as it is, at once, and say how open the fold was: a new press goes on from there. */
export function stopFold(body: HTMLElement): number | null {
	const run = runs.get(body)
	if (!run) return null
	const open = run.open()
	run.stop()
	return open
}

/** Called before the browser paints, with the body just put on the page. `last` is the one that was shut before it. */
export function openFold(body: HTMLElement, last: HTMLElement = body): void {
	const from = stopFold(last) ?? 0
	if (!canPlay()) return
	const room = roomFor(body)
	if (room) play(body, room, from, 1)
}

const pixels = (value: string) => Number.parseFloat(value) || 0
/** Whether a box has an edge or a ground of its own to be seen. */
export function isPainted(box: HTMLElement): boolean {
	const style = getComputedStyle(box)
	return pixels(style.borderBottomWidth) > 0 || style.backgroundImage !== "none" || !/^(transparent|rgba\(.*, 0\))$/.test(style.backgroundColor)
}

/** Whether something below the body sits in a card with it: the card, shorter at once, would have it hang out. */
function sharesCard(levels: Level[], open: Tops, { bottom, height }: DOMRect): boolean {
	let hasBelow = false
	const scroller = scrollerOf(levels[0].parent)
	for (const { parent, below } of levels) {
		if (parent === scroller || parent === document.body) return false
		hasBelow ||= below.some((element) => {
			const box = open.get(element)
			return box !== undefined && box.height > 0 && box.top > bottom - 1
		})
		if (hasBelow && open.get(parent)!.bottom - height < window.innerHeight && isPainted(parent)) return true
	}
	return false
}

/**
 * Called with the body still there, in the frame that answers the press. Null:
 * it is shutting, and `gone` takes the body off the page at the end. Otherwise
 * take it off now, and call what this gives back once it is, in the same frame:
 * that one has to lay the page out anyway, and a second time at the end is saved.
 */
export function shutFold(body: HTMLElement, gone: () => void): (() => void) | null {
	const from = stopFold(body) ?? 1
	if (!canPlay()) return () => {}
	const levels = levelsFrom(body)
	const box = body.getBoundingClientRect()
	const open = measure(levels, window.innerHeight + box.height + 200)
	if (uncovers() || sharesCard(levels, open, box)) {
		const room = roomFor(body)
		if (!room) return () => {}
		play(body, room, from, 0, gone)
		return null
	}
	return () => {
		const shut: Tops = new Map()
		for (const element of open.keys()) shut.set(element, element.getBoundingClientRect())
		if (headMoves(levels, open, shut)) return
		play(body, { parts: slides(levels, open, shut, false)?.parts ?? [], feet: [] }, from, 0)
	}
}

function scrollerOf(element: HTMLElement): Element {
	for (let box = element.parentElement; box; box = box.parentElement) {
		if (box.scrollHeight > box.clientHeight && /auto|scroll/.test(getComputedStyle(box).overflowY)) return box
	}
	return document.scrollingElement ?? document.documentElement
}
