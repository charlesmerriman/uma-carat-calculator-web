import { canPlay, inWindow, onceShown } from "../play"

/**
 * A VETERAN'S GRADE IS STAMPED ON as her card opens (useVeteranStamp.ts). Her score and
 * her stats are there from the first frame. Only the badge comes a moment later, and the
 * knock runs on through them, one small hop each.
 *
 * The card cuts off whatever leaves it, and the badge sits close under its top edge, so
 * what falls is a copy over the page and the real one takes over where it lands.
 */

const FALL: KeyframeAnimationOptions = { duration: 200, easing: "cubic-bezier(0.55, 0, 0.9, 0.55)", fill: "both" }
/**
 * Every hop of the knock begins and ends with the others, and waits its turn inside that: each one that ends
 * by itself lays the page out once more, and one after another that was 55 ms a frame on a slow computer.
 */
const KNOCK_MS = 530
/** It grows from the middle of its foot: never over the score under it or the name beside it. */
const FROM_ITS_FOOT = "50% 100%"
/** In its place for so many frames in a row, the card has come to rest: on a phone the page glides up to it first. */
const AT_REST = 2
/** It never waits longer than this many frames. Then the grade is simply there. */
const MOST_FRAMES = 90
/** Somebody scrolling: beside the list the card stays in the window, and the copy would go with the page. */
const MOVES_ON = ["wheel", "touchmove", "keydown"] as const

let end: (() => void) | null = null

/** Returns how to end it at once, with the badge in its place. */
export function stampOn(card: HTMLElement): () => void {
	end?.()
	const badge = card.querySelector<HTMLElement>(".grade-badge")
	if (!badge || !canPlay()) return () => {}
	badge.style.visibility = "hidden"
	let frame = 0
	let callOff = () => {}
	let falls: HTMLElement | null = null
	const lands = () => {
		end = null
		callOff()
		cancelAnimationFrame(frame)
		falls?.remove()
		badge.style.visibility = ""
		for (const kind of MOVES_ON) window.removeEventListener(kind, lands)
	}
	end = lands
	for (const kind of MOVES_ON) window.addEventListener(kind, lands, { passive: true })

	let [top, still, frames] = [NaN, 0, 0]
	const waitForRest = () => {
		const at = badge.getBoundingClientRect()
		still = at.top === top ? still + 1 : 1
		top = at.top
		frames += 1
		if (still >= AT_REST && inWindow(at)) {
			falls = copyOf(badge, at)
			fall(card, badge, falls, lands)
		} else if (frames > MOST_FRAMES) lands()
		else frame = requestAnimationFrame(waitForRest)
	}
	// Not in the answer's own frames: to ask where the badge is lays the whole page out.
	callOff = onceShown(waitForRest)
	return lands
}

/** Her badge over the page, where it is, and it goes along with the page. */
function copyOf(badge: HTMLElement, at: DOMRect): HTMLElement {
	const { font } = getComputedStyle(badge)
	const falls = badge.cloneNode(true) as HTMLElement
	falls.setAttribute("aria-hidden", "true")
	Object.assign(falls.style, {
		position: "absolute", zIndex: "5", left: `${at.left + window.scrollX}px`, top: `${at.top + window.scrollY}px`, width: `${at.width}px`, height: `${at.height}px`,
		margin: "0", font, visibility: "", pointerEvents: "none", transformOrigin: FROM_ITS_FOOT,
	})
	document.body.append(falls)
	return falls
}

function fall(card: HTMLElement, badge: HTMLElement, falls: HTMLElement, lands: () => void): void {
	const stats = card.querySelector("[data-veteran-stats]")
	falls.animate([
		{ transform: "translateY(-34px) scale(1.42)", opacity: 0 },
		{ transform: "translateY(-27px) scale(1.38)", opacity: 1, offset: 0.35 },
		{ transform: "scale(0.9)", opacity: 1 },
	], FALL).finished.then(() => {
		// Ended early, it is simply there.
		if (end !== lands) return
		lands()
		badge.style.transformOrigin = FROM_ITS_FOOT
		knock(badge, 0, 300, [[0, "scale(0.9)"], [0.27, "scale(1.07, 1.05)"], [0.51, "scale(0.99)"]])
		for (const under of badge.parentElement?.children ?? []) if (under !== badge) knock(under, 0, 260, [[0, "none"], [0.16, "translateY(4px)"], [0.47, "translateY(-1px)"]])
		for (const [place, cell] of [...(stats?.children ?? [])].entries()) {
			const from = 70 + place * 40
			knock(cell, from, 300, [[0, "none"], [0.13, "translateY(2px) scale(1.02, 0.95)"], [0.34, "translateY(-6px)"], [0.64, "translateY(1px)"]])
			if (cell.lastElementChild) knock(cell.lastElementChild, from, 300, [[0, "none"], [0.34, "scale(1.13)"]])
		}
	}, () => {})
}

/** One small hop, which begins `from` ms after the grade landed. Its moments are shares of `lasts`. */
function knock(element: Element, from: number, lasts: number, moments: Array<[at: number, transform: string]>): void {
	element.animate([
		{ transform: moments[0][1] },
		...moments.map(([at, transform]) => ({ transform, offset: (from + at * lasts) / KNOCK_MS })),
		{ transform: "none", offset: (from + lasts) / KNOCK_MS },
		{ transform: "none" },
	], KNOCK_MS)
}
