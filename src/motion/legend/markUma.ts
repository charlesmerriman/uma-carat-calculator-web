import { copyOf } from "../copy"
import { beforeGlide } from "../glide"
import { fly, type Flight } from "../fly"
import { EASE_OUT, afterAnswer, canPlay, inWindow } from "../play"
import { cutOff, nowPlaying } from "./cutOff"
import { holdRow } from "./holdRow"

/**
 * MARKING AN UMA on Legend Races. Her picture leaves her tile and lands in her
 * place among the marked ones at the top, her name and counts slide in beside
 * it, and her flag gives a short wave. With her place out of sight only the flag
 * moves. Taking a mark off plays nothing.
 *
 * What flies is a copy (fly.ts). The page has her in her new place from the
 * first frame, with her picture there out of sight until the copy lands.
 */

const FLIGHT_MS = 520
const FLIGHT_EASE = "cubic-bezier(0.3, 0, 0.3, 1)"
const LAND_MS = 260
/** Her words follow once she is halfway. */
const WORDS_DELAY_MS = 300
const WORDS_MS = 260
const WAVE_MS = 320
const ROW_MS = 300

const placesOf = (uma: number) => [...document.querySelectorAll<HTMLElement>(`[data-marked="${uma}"]`)]
const FACE = ".uma-frame"

/** Up off her tile, a quarter larger than she is at either end, then down into her place. */
function path(from: DOMRect, to: DOMRect): Keyframe[] {
	const size = 1.25 * Math.max(from.width, to.width)
	const middle = (a: DOMRect, side: "x" | "y") => a[side] + a.width / 2
	const at = (side: "x" | "y") => middle(from, side) + 0.55 * (middle(to, side) - middle(from, side)) - size / 2 - from[side]
	return [
		{ transform: "none", easing: FLIGHT_EASE },
		{ transform: `translate(${at("x") + 18}px, ${at("y") - 6}px) scale(${size / from.width})`, offset: 0.55, easing: FLIGHT_EASE },
		{ transform: `translate(${to.x - from.x}px, ${to.y - from.y}px) scale(${to.width / from.width})` },
	]
}

/** Her flag, drawn again over the picture that sets off from right under it. */
function flagOver(chip: HTMLElement, { top, left, width, height }: DOMRect): HTMLElement {
	const { copy } = copyOf(chip)
	Object.assign(copy.style, { position: "fixed", zIndex: "61", top: `${top}px`, left: `${left}px`, width: `${width}px`, height: `${height}px`, pointerEvents: "none" })
	document.body.append(copy)
	return copy
}

export { cutOff }

/**
 * On a phone the marked umas off to the side have no picture yet: the browser fetches it once they show, and one
 * that slides in would come as an empty box. Asked for ahead, while nothing else is going on.
 */
export function fetchPictures(): void {
	for (const picture of document.querySelectorAll<HTMLImageElement>('[data-marked] img[loading="lazy"]')) picture.loading = "eager"
}

/** Before the mark changes, with the button that changes it; call what it returns once the page has changed and been scrolled back. */
export function beforeMark(button: HTMLElement, uma: number): () => void {
	cutOff()
	const cards = () => [...document.querySelectorAll<HTMLElement>("[data-marked]")].map((card) => [card.dataset.marked!, card] as const)
	// A mark that comes off plays nothing.
	if (!canPlay() || placesOf(uma).length > 0) return () => {}
	const glide = beforeGlide(cards())
	const heldBefore = holdRow(document.querySelector<HTMLElement>("[data-marked]")?.parentElement)

	return () => {
		const places = placesOf(uma)
		if (places.length === 0) return heldBefore?.letGo()
		const [card] = places
		// The first uma marked brings the row with her.
		const held = heldBefore ?? holdRow(card.parentElement)
		/** How far the row of cards moved on to show her. */
		const slid = held?.show(card) ?? 0
		const tileFace = button.parentElement?.querySelector<HTMLElement>(FACE)
		const face = card.querySelector<HTMLElement>(FACE)
		const chip = button.querySelector<HTMLElement>(":scope > span")
		const [from, to, chipBox] = [tileFace, face, chip].map((one) => one?.getBoundingClientRect())
		const flight = face && tileFace && from && to && inWindow(to) ? { face, tileFace, from, to } : null
		const words = flight ? places.flatMap((place) => [...place.children].filter((one): one is HTMLElement => one instanceof HTMLElement && one !== face)) : []

		const playing: Array<Animation | Flight> = []
		let isOver = false
		let flag = chip
		const dropFlag = () => { if (flag !== chip) flag?.remove() }
		if (flight) {
			if (slid !== 0) {
				// The others make room for her from where they stood. First, since it measures them.
				glide(cards().filter(([, one]) => one !== card), { duration: ROW_MS, start: afterAnswer })
				// Her own card comes in behind them, still empty: its edge would stand across theirs.
				card.style.translate = `${slid}px`
			}
			for (const one of [flight.face, ...words]) one.style.opacity = "0"
		}
		const showHer = () => {
			held?.letGo()
			if (flight) for (const one of [flight.face, ...words]) one.style.opacity = ""
			card.style.translate = ""
		}
		const land = () => {
			if (isOver || !flight) return
			held?.letGo()
			dropFlag()
			flight.face.style.opacity = ""
			playing.push(flight.face.animate([{ transform: "none" }, { transform: "scale(0.93)" }, { transform: "scale(1.04)" }, { transform: "none" }], { duration: LAND_MS }))
		}
		const stop = () => {
			isOver = true
			callOff()
			showHer()
			dropFlag()
			removeEventListener("scroll", stop, true)
			for (const one of playing) if ("stop" in one) one.stop(); else one.cancel()
		}
		const callOff = afterAnswer(() => {
			// What lies over her place, and her picture there, wait for this frame: in the one that answers they
			// cost a phone slowed six times 4 ms.
			const isSeen = flight && card.parentElement?.contains(document.elementFromPoint(flight.to.x + flight.to.width / 2, flight.to.y + flight.to.height / 2))
			if (isSeen) {
				// Drawn for the first time once the copy lands, and it must be whole then.
				for (const picture of flight.face.querySelectorAll("img")) {
					picture.loading = "eager"
					picture.decoding = "sync"
				}
				if (chip && chipBox) flag = flagOver(chip, chipBox)
			}
			const cloth = flag?.querySelector("svg")
			if (cloth) playing.push(cloth.animate([{ transform: "translateY(-4px) rotate(-14deg)" }, { transform: "rotate(9deg)" }, { transform: "none" }], { duration: WAVE_MS }))
			// Behind the site's bars she is in her place at once, and only her flag moves.
			if (!isSeen) return showHer()
			if (slid !== 0) {
				card.style.translate = ""
				playing.push(card.animate([{ transform: `translateX(${slid}px)` }, { transform: "none" }], { duration: ROW_MS, easing: EASE_OUT }))
			}
			for (const one of words) {
				one.style.opacity = ""
				playing.push(one.animate([{ transform: "translateX(14px)", opacity: 0 }, { transform: "none", opacity: 1 }], { duration: WORDS_MS, delay: WORDS_DELAY_MS, easing: EASE_OUT, fill: "backwards" }))
			}
			const flies = fly(flight.tileFace, flight.from, flight.to, { duration: FLIGHT_MS, path: path(flight.from, flight.to) })
			if (!flies) return land()
			playing.push(flies)
			// The copy hangs over the page and not on it. Listening only now lets the page's own scroll for this press go by.
			addEventListener("scroll", stop, { capture: true, passive: true })
			void flies.done.then(() => {
				removeEventListener("scroll", stop, true)
				land()
			})
		})
		nowPlaying(stop)
	}
}
