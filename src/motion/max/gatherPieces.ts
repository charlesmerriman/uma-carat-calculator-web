import { inWindow } from "../play"

/** What moves on the card for an uma who has her Star Pieces (StarPiecesReady.tsx). */

/** The last so many fly in. */
export const PIECES = 12
const GROW_MS = 420
const FIRST_AT_MS = 480
const STEP_MS = 85
const FLIGHT_MS = 520
const SPARKS = 14

const STAR = "M12 2.5l2.9 6 6.6.9-4.8 4.6 1.2 6.6L12 17.4 6.1 20.6l1.2-6.6L2.5 9.4l6.6-.9z"

function star(sky: HTMLElement, x: number, y: number): SVGSVGElement {
	const drawn = document.createElementNS("http://www.w3.org/2000/svg", "svg")
	drawn.setAttribute("viewBox", "0 0 24 24")
	drawn.setAttribute("class", "pieces-ready__star")
	drawn.style.left = `${x}px`
	drawn.style.top = `${y}px`
	const path = document.createElementNS("http://www.w3.org/2000/svg", "path")
	path.setAttribute("d", STAR)
	drawn.append(path)
	sky.append(drawn)
	return drawn
}

/**
 * The card grows out of `place` (her face among the marked, when it is on screen),
 * then `pieces` stars fly in to her as the count runs up to `has`, and she jumps.
 * Returns how to end it at once, with the card as it is at rest.
 */
export function gatherPieces(card: HTMLElement, sky: HTMLElement, place: HTMLElement | null, pieces: number, has: number): () => void {
	const part = (name: string) => card.querySelector<HTMLElement>(`.pieces-ready__${name}`)!
	const [her, count] = [part("uma"), part("count")]
	const [at, face, from] = [card.getBoundingClientRect(), her.getBoundingClientRect(), place?.getBoundingClientRect()]
	const centre = { x: face.left + face.width / 2, y: face.top + face.height / 2 }
	const grows = from && inWindow(from)
	const [x, y] = grows ? [from.left + from.width / 2 - centre.x, from.top + from.height / 2 - centre.y] : [0, 0]
	const small = grows ? from.width / face.width : 0.7

	const animations: Animation[] = []
	const timers: Array<ReturnType<typeof setTimeout>> = []
	const run = (element: Element | null, keyframes: Keyframe[], options: KeyframeAnimationOptions) => {
		if (element) animations.push(element.animate(keyframes, options))
	}
	const say = (value: number) => { count.firstChild!.nodeValue = String(value) }

	// About her face and not the card's middle, so that it is her face that stands on her place.
	card.style.transformOrigin = `${centre.x - at.left}px ${centre.y - at.top}px`
	run(
		card,
		[{ transform: `translate(${x}px, ${y}px) scale(${small})`, opacity: grows ? 1 : 0 }, { transform: "scale(1.03)", opacity: 1, offset: 0.75 }, { transform: "none", opacity: 1 }],
		{ duration: GROW_MS, easing: "cubic-bezier(0.2, 0.8, 0.3, 1)" }
	)

	say(has - pieces)
	for (let index = 0; index < pieces; index++) {
		const angle = (index / pieces) * Math.PI * 10 - Math.PI / 2
		const far = Math.min(window.innerWidth, window.innerHeight) * 0.46
		const [across, down] = [Math.cos(angle) * far, Math.sin(angle) * far]
		const start = FIRST_AT_MS + index * STEP_MS
		run(star(sky, centre.x, centre.y), [
			{ transform: `translate(${across}px, ${down}px) scale(0.4) rotate(-120deg)`, opacity: 0 },
			{ transform: `translate(${across * 0.86}px, ${down * 0.86}px) scale(1.25) rotate(-60deg)`, opacity: 1, offset: 0.35, easing: "cubic-bezier(0.6, 0, 0.9, 0.4)" },
			{ transform: "translate(0, 0) scale(0.7) rotate(0deg)", opacity: 1, offset: 0.98 },
			{ transform: "translate(0, 0) scale(0.7) rotate(0deg)", opacity: 0 },
		], { duration: FLIGHT_MS, delay: start, fill: "both" })
		timers.push(setTimeout(() => say(has - pieces + index + 1), start + FLIGHT_MS - 10))
		run(her, [{ transform: "none" }, { transform: "scale(1.018)" }, { transform: "none" }], { duration: 90, delay: start + FLIGHT_MS - 20 })
	}

	const end = FIRST_AT_MS + Math.max(0, pieces - 1) * STEP_MS + FLIGHT_MS + 10
	run(her.querySelector(".uma-frame"), [
		{ transform: "none" }, { transform: "translateY(2%) scale(0.97)" }, { transform: "translateY(-4%) scale(1.05)" }, { transform: "none" },
	], { duration: 560, delay: end, easing: "ease-in-out" })
	run(part("word"), [{ opacity: 0 }, { opacity: 1 }], { duration: 160, delay: end, fill: "backwards" })
	run(part("ring"), [{ transform: "none", opacity: 1 }, { transform: "scale(1.34)", opacity: 0 }], { duration: 620, delay: end + 200, easing: "ease-out" })
	run(part("shine").firstElementChild, [{ transform: "translateX(0) skewX(-18deg)" }, { transform: "translateX(330px) skewX(-18deg)" }], { duration: 700, delay: end + 260, easing: "ease-in-out" })
	for (let index = 0; index < SPARKS; index++) {
		const angle = (index / SPARKS) * Math.PI * 2 + 0.2
		const far = 118 + (index % 3) * 16
		const [across, down] = [Math.cos(angle) * far, Math.sin(angle) * far]
		run(star(sky, centre.x, centre.y), [
			{ transform: `translate(${across * 0.6}px, ${down * 0.6}px) scale(0.3)`, opacity: 1 },
			{ transform: `translate(${across}px, ${down}px) scale(${0.9 + (index % 3) * 0.2}) rotate(70deg)`, opacity: 1, offset: 0.55 },
			{ transform: `translate(${across * 1.05}px, ${down * 1.05 + 26}px) scale(0) rotate(120deg)`, opacity: 1 },
		], { duration: 900, delay: end + 230, easing: "ease-out" })
	}

	return () => {
		for (const timer of timers) clearTimeout(timer)
		for (const animation of animations) animation.cancel()
		sky.replaceChildren()
		say(has)
	}
}
