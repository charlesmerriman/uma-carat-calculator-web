import { EASE_OUT, MOVE_MS, afterAnswer, canPlay, inWindow } from "./play"
import { motionMode } from "../services/motionStore"
import "./marks.css"

/**
 * THE MARK OF THE OPEN ONE SLIDES, on every row of tabs and every small switch:
 * the line under a tab, the light piece in a tray, the navbar's key.
 *
 * The row is right already when this starts. A copy of the mark travels under
 * the words, and the two tabs' own marks stay out of sight until it lands.
 * Pressed again halfway, it sets off from where it is.
 *
 * NOTHING IN THE PAGE CALLS IT. `watchMarks` hears every press, measures the row
 * that was pressed while its layout is still good, and waits for that row's own
 * aria attributes to say that another one is open. So a new row of tabs or a new
 * `.switch-tray` slides without a line of its own, and one that changes without
 * a press (data that came in, another event) is there at once.
 *
 * The copy is stretched to the first tab's width with `transform` alone, so its
 * corners are a little off while it moves: correcting them would repaint the row
 * on every frame, while the page behind it may still be being built.
 */

const ROWS = ".switch-tray, .page-tabs, .enc-tabs, .enc-pin, .g-seg"
const STATES = ["aria-pressed", "aria-checked", "aria-selected", "aria-current"]
const LIT = STATES.map((state) => `[${state}]:not([${state}="false"])`).join(", ")
/** A row whose press builds so much that on a phone its mark only slides on Max: `data-mark-heavy`. */
const HEAVY = "[data-mark-heavy]"
const PHONE = "(max-width: 39.99rem)"
/** The keys that open the next tab without a click. */
const MOVES = new Set(["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End"])

/** How much lower than its line a tab can stand for having been pressed (pieces.css, "PRESSED"), and a bit. */
const GIVE = 2

/** A tab's place, from the corner of its row. */
interface Spot {
	left: number
	top: number
	width: number
	height: number
}

/** A row as it was before the press changed it. */
export interface Row {
	row: HTMLElement
	lit: HTMLElement | null
	spots: Map<Element, Spot>
}

/** The open one. Null with none, or with two: then there is no one mark to move. */
export function litOf(row: HTMLElement): HTMLElement | null {
	const lit = [...row.children].filter((tab) => tab.matches(LIT) && !tab.classList.contains("mark"))
	return lit.length === 1 ? (lit[0] as HTMLElement) : null
}

/** The row has to be what its tabs are placed from (marks.css), or a line that scrolls sideways would leave its mark behind. */
export function readRow(row: HTMLElement, lit: HTMLElement | null = litOf(row)): Row | null {
	const home = row.getBoundingClientRect()
	if (!inWindow(home)) return null
	const [left, top] = [home.left + row.clientLeft - row.scrollLeft, home.top + row.clientTop - row.scrollTop]
	const spots = new Map([...row.children].map((tab) => {
		const box = tab.getBoundingClientRect()
		return [tab, { left: box.left - left, top: box.top - top, width: box.width, height: box.height }] as const
	}))
	return { row, lit, spots }
}

interface Slide {
	from: Spot
	to: Spot
	travel: Animation | null
	stop: () => void
}
const running = new Map<HTMLElement, Slide>()

/** Where a mark on its way is now, from the timing alone: asking the page would lay it out. */
function showing(row: HTMLElement): Spot | null {
	const slide = running.get(row)
	if (!slide) return null
	const progress = slide.travel?.effect?.getComputedTiming().progress ?? 0
	const between = (from: number, to: number) => from + (to - from) * progress
	return {
		left: between(slide.from.left, slide.to.left), top: between(slide.from.top, slide.to.top),
		width: between(slide.from.width, slide.to.width), height: between(slide.from.height, slide.to.height),
	}
}

/** The rows that were pressed, until they change. */
const waiting = new Map<HTMLElement, MutationObserver>()
function forget(row: HTMLElement): void {
	waiting.get(row)?.disconnect()
	waiting.delete(row)
}

/** Whatever is on its way in this row is there at once, and its next change is nobody's press. */
export function landMark(row: HTMLElement): void {
	forget(row)
	running.get(row)?.stop()
}

const NOTHING: PropertyIndexedKeyframes = {
	backgroundColor: ["transparent", "transparent"], backgroundImage: ["none", "none"],
	borderColor: ["transparent", "transparent"], boxShadow: ["none", "none"],
}
/** What is taken back when the mark has landed. */
interface Hidden {
	cancel: () => void
}
/**
 * A tab without its mark. The animation ends at once and holds, so it costs no frames, and taking it back starts no
 * transition. A line that is its `::after` goes by an attribute (marks.css): animating a pseudo-element lays the page
 * out on the spot, in the very frame that answers the press.
 */
const bare = (tab: HTMLElement): Hidden => {
	const ground = tab.animate(NOTHING, { duration: 0, fill: "forwards" })
	tab.dataset.markAway = ""
	return {
		cancel: () => {
			ground.cancel()
			delete tab.dataset.markAway
		},
	}
}

/** The open tab's own mark with nothing in it. A tray's and the game's are drawn by their row (marks.css, teamTrials.css). */
function markOf(row: HTMLElement, tab: HTMLElement): HTMLElement {
	const mark = document.createElement("span")
	mark.className = row.matches(".switch-tray, .g-seg") ? "mark" : `${tab.className} mark`
	for (const state of STATES) {
		const value = tab.getAttribute(state)
		if (value !== null) mark.setAttribute(state, value)
	}
	return mark
}

interface How {
	/** What travels, in place of the open tab's own mark. */
	mark?: HTMLElement
	/** Which tabs go without theirs meanwhile. */
	hide?: (was: HTMLElement | null, is: HTMLElement) => Hidden[]
	/** When it sets off: in the frame after the one that answers the press, unless the page behind is being built. */
	start?: (go: () => void) => unknown
}

/** In the same frame as the change. `before` is the row as it was; `to` only if the open tab isn't of the same size or place now. */
export function slideMark(before: Row, is: HTMLElement, { mark = markOf(before.row, is), hide, start = afterAnswer, to = before.spots.get(is) }: How & { to?: Spot } = {}): void {
	const { row, lit, spots } = before
	const from = showing(row) ?? (lit && spots.get(lit)) ?? null
	landMark(row)
	if (!canPlay() || !from || !to || to.width === 0) return
	// One under the other, as the list beside the FAQ's answers: there the mark goes up and down.
	const all = [...spots.values()]
	const isColumn = all.length > 1 && all.every((one, index) => index === 0 || one.top >= all[index - 1].top + all[index - 1].height - GIVE)
	// To another line of a row that wraps it would cut across the words: the page's own fade does there.
	if (!isColumn && Math.abs(from.top - to.top) > GIVE) return
	// The one pressed may still be on its way back up from the press: the others know how high the line is.
	const top = Math.min(...[...all, to].filter((one) => Math.abs(one.top - to.top) <= GIVE && Math.abs(one.height - to.height) < 1).map((one) => one.top))
	const sets = isColumn
		? `translateY(${from.top - top}px) scale(${from.width / to.width}, ${from.height / to.height})`
		: `translateX(${from.left - to.left}px) scaleX(${from.width / to.width})`
	mark.setAttribute("aria-hidden", "true")
	Object.assign(mark.style, { left: `${to.left}px`, top: `${top}px`, width: `${to.width}px`, height: `${to.height}px`, transform: sets })
	row.append(mark)
	const hidden = hide ? hide(lit, is) : [lit, is].flatMap((tab) => (tab ? [bare(tab)] : []))
	const slide: Slide = {
		from,
		to,
		travel: null,
		stop: () => {
			if (running.get(row) === slide) running.delete(row)
			for (const one of hidden) one.cancel()
			slide.travel?.cancel()
			mark.remove()
		},
	}
	running.set(row, slide)
	start(() => {
		if (running.get(row) !== slide) return
		slide.travel = mark.animate([{ transform: sets }, { transform: "none" }], { duration: MOVE_MS, easing: EASE_OUT, fill: "forwards" })
		slide.travel.finished.then(slide.stop, () => {})
	})
}

/** A row about to change because of a press: its mark slides as soon as it has. */
export function noticeRow(row: HTMLElement): void {
	forget(row)
	const before = readRow(row)
	if (!before?.lit) return
	const observer = new MutationObserver(() => {
		const is = litOf(row)
		// Its own open tab was pressed, or what it opens is still on its way.
		if (is === before.lit) return
		if (is) slideMark(before, is)
		else landMark(row)
	})
	observer.observe(row, { subtree: true, attributes: true, attributeFilter: STATES })
	waiting.set(row, observer)
}

/** Hears every press on the page until it is called off. */
export function watchMarks(): () => void {
	const press = ({ target }: Event) => {
		for (const row of [...waiting.keys()]) forget(row)
		const row = target instanceof Element ? target.closest<HTMLElement>(ROWS) : null
		if (row && !(row.matches(HEAVY) && motionMode() !== "max" && matchMedia(PHONE).matches)) noticeRow(row)
	}
	const key = (event: KeyboardEvent) => {
		if (MOVES.has(event.key)) press(event)
	}
	document.addEventListener("click", press, true)
	document.addEventListener("keydown", key, true)
	return () => {
		document.removeEventListener("click", press, true)
		document.removeEventListener("keydown", key, true)
		for (const row of [...waiting.keys(), ...running.keys()]) landMark(row)
	}
}
