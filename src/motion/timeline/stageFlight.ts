import { fly, type Flight } from "../fly"
import { canPlay, inWindow } from "../play"
import { holdCount, landCount } from "../stagedCount"
import { onceAnswered } from "./onceAnswered"

/**
 * A STAGED BANNER FLIES TO THE CALCULATOR: its pictures go up into the
 * Calculator's icon in the top bar, which then counts it (StagedCount.tsx). From the
 * Timeline's cards, a paid banner's picture and the plans in the Library (useStageFlight.ts).
 * The banner is staged already when this starts.
 */

const FLIGHT_MS = 620
/** Each picture this much after the one before it. */
const STEP_MS = 90
/** A band can hold a dozen. */
const MOST_PICTURES = 5
/** How wide a picture is as it reaches the icon. */
const LANDS_AT = 22
const LIFT = 46
const STEPS = 24

/** Off the card first, a touch larger, then over in a curve, small by the time it lands. */
function pathOf(from: DOMRect, to: DOMRect): Keyframe[] {
	const end = LANDS_AT / from.width
	const x = to.left + to.width / 2 - LANDS_AT / 2 - from.left
	const y = to.top + to.height / 2 - (from.height * end) / 2 - from.top
	return Array.from({ length: STEPS + 1 }, (_, step) => {
		const t = step / STEPS
		const across = t * t * (3 - 2 * t)
		const scale = 1 + Math.sin(Math.PI * Math.min(1, t * 2.4)) * 0.08 + (end - 1) * across
		return { transform: `translate(${x * across}px, ${y * across - Math.sin(Math.PI * t) * LIFT}px) scale(${scale})` }
	})
}

let flights: Flight[] = []
/** A take-off still to come, and how to call it off. */
let callOff: (() => void) | null = null

/** What is in the air lands at once, and what was about to leave is counted without flying. */
export function landFlights(): void {
	if (callOff) {
		callOff()
		callOff = null
		landCount()
	}
	for (const flight of flights) flight.stop()
	flights = []
}

function takeOff(banner: HTMLElement | null): Flight[] {
	// The places are drawn twice, for a phone and for a desktop, and one of them is hidden.
	const icon = [...document.querySelectorAll("[data-staged-icon]")].map((one) => one.getBoundingClientRect()).find(inWindow)
	if (!icon || !banner || !canPlay()) return []
	const band = banner.querySelector(".tl-band")?.getBoundingClientRect()
	const marked = banner.querySelectorAll<HTMLElement>("[data-stage-art]")
	return [...(marked.length > 0 ? marked : banner.querySelectorAll<HTMLElement>(".uma-frame, .card-frame"))]
		.map((picture) => ({ picture, from: picture.getBoundingClientRect() }))
		.filter(({ from }) => inWindow(from) && (!band || (from.left < band.right && from.right > band.left)))
		.slice(0, MOST_PICTURES)
		.flatMap(({ picture, from }, place) => fly(picture, from, icon, { duration: FLIGHT_MS, delay: place * STEP_MS, path: pathOf(from, icon) }) ?? [])
}

/** `button` is the Stage button that was pressed: the pictures are its banner's. */
export function flyToCalculator(button: HTMLElement): void {
	landFlights()
	holdCount()
	// Now: a button that says "Already staged" in words is gone by the time they leave.
	const banner = button.closest<HTMLElement>("[data-stages], .tl-panel, .tl-mini-side")
	// Once the button has said "staged" on screen: the press is answered first, and
	// nothing has to leave the card, so nothing is seen to start late.
	callOff = onceAnswered(() => {
		callOff = null
		flights = takeOff(banner)
		void Promise.all(flights.map((flight) => flight.done)).then(landCount)
	})
}
