import { EASE_OUT, GLIDE_MS, afterAnswer, canPlay, inWindow } from "../play"
import { copyOf } from "../copy"
import "./postFlight.css"

/**
 * A GALLERY TEAM OPENS FROM ITS CARD, on a phone, where the post takes the list's
 * place. Her three umas travel from the card to their places in the post, and
 * home to the card when it closes.
 *
 * `leave` looks just before React swaps the two (BeforeChange), and `land` comes
 * once the other one is drawn: for a post that is when the server has answered.
 * Until then the three stand where they were: the very ones of the card once React
 * has taken it off the page, for a copied picture is decoded anew, in the frame that
 * answers the press. Of ones still on the page it takes copies. An answer that takes too
 * long, a press or a scroll ends it, and the page is as it is without any of this.
 *
 * On Max alone: the post's own first picture is drawn while they wait, and a slow phone
 * drew it 40 to 60 ms later than the slide on Normal, which begins with an empty page.
 */

/** Between leaving and landing. They stand over the page meanwhile, so not long. */
const HOLD_MS = 700
const APART_MS = 40
/** After landing, for a portrait whose own picture isn't here yet. */
const PICTURE_MS = 1000

interface Uma {
	face: HTMLElement
	/** What flies. */
	copy: HTMLElement
	box: DOMRect
}

/** One for each of the team's umas, null for one that couldn't be seen. */
let held: Array<Uma | null> | null = null
/** Gives them up when the post is late. Once they are on their way it is not. */
let late: ReturnType<typeof setTimeout> | undefined
let end = () => {}

/** Just before the page changes. Call what it returns just after, before the browser paints, with the post they wait for. */
export function leave(faces: readonly HTMLElement[]): (post?: HTMLElement | null) => void {
	end()
	if (!canPlay()) return () => {}
	const umas = faces.map((face): Uma | null => {
		const box = face.getBoundingClientRect()
		return inWindow(box) ? { box, face, copy: face } : null
	})
	if (!umas.some(Boolean)) return () => {}
	return (post) => {
		post?.toggleAttribute("data-held", true)
		const air = document.createElement("div")
		air.className = "post-flight"
		air.inert = true
		air.setAttribute("aria-hidden", "true")
		// The last one under the others.
		for (const uma of [...umas].reverse()) {
			if (!uma) continue
			if (uma.face.isConnected) uma.copy = copyOf(uma.face).copy
			const { copy, box } = uma
			Object.assign(copy.style, { top: `${box.top}px`, left: `${box.left}px`, width: `${box.width}px`, height: `${box.height}px` })
			air.append(copy)
		}
		document.body.append(air)
		held = umas
		const input = new AbortController()
		for (const type of ["pointerdown", "keydown", "wheel", "touchmove"]) addEventListener(type, () => end(), { capture: true, passive: true, signal: input.signal })
		late = setTimeout(() => end(), HOLD_MS)
		end = () => {
			end = () => {}
			held = null
			clearTimeout(late)
			input.abort()
			post?.removeAttribute("data-held")
			air.remove()
		}
	}
}

const pictureHere = (face: HTMLElement) =>
	Promise.race([
		Promise.all([...face.querySelectorAll("img")].map((one) => (typeof one.decode === "function" ? one.decode().catch(() => {}) : undefined))),
		new Promise((resolve) => setTimeout(resolve, PICTURE_MS)),
	])

/** The same umas are on the page again, each in her new place: they go there. In a layout effect. */
export function land(faces: readonly HTMLElement[]): void {
	const umas = held
	if (!umas) return
	held = null
	clearTimeout(late)
	// Her place stays empty for her, and not for one who isn't coming.
	const waiting = faces.filter((_, index) => umas[index])
	for (const face of waiting) face.style.opacity = "0"
	const flights: Animation[] = []
	const clear = end
	const stop = () => {
		callOff()
		clear()
		for (const face of waiting) face.style.opacity = ""
		for (const flight of flights) flight.cancel()
	}
	end = stop
	// By the frame after the answer the page has its scroll too: a post goes to its top, and Back to where the list was.
	const callOff = afterAnswer(() => {
		const places = faces.map((face) => face.getBoundingClientRect())
		umas.forEach((uma, index) => {
			const to = places[index]
			if (!uma || !to?.width) return
			const { copy, box } = uma
			flights.push(copy.animate(
				[{ transform: "none" }, { transform: `translate(${to.left - box.left}px, ${to.top - box.top}px) scale(${to.width / box.width})` }],
				{ duration: GLIDE_MS, delay: flights.length * APART_MS, easing: EASE_OUT, fill: "both" }
			))
		})
		Promise.all(flights.map(({ finished }) => finished)).then(() => Promise.all(waiting.map(pictureHere))).then(() => { if (end === stop) end() }, () => {})
	})
}
