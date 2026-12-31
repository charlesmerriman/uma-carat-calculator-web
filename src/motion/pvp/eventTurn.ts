import { afterAnswer, canPlay } from "../play"

/**
 * NEXT AND PREVIOUS TURN THE PAGE. The new event's name and course come in from
 * the side the reader went to, and the schedule's dots land one after another.
 *
 * The picture changes as it always did. Slid in too, with the days left rolling,
 * it cost a slowed phone one frame in four (notes, motion-pvp): the whole page is new
 * at this press, so there is little time to spare. Seven pieces move, no more.
 */

const WORD_MS = 260
const DOT_MS = 240

/** 1 for Next, -1 for Previous. */
export type Way = 1 | -1

/** Call it from the layout effect of the change. Returns how to end it at once. */
export function turnEvent(header: HTMLElement, way: Way): () => void {
	if (!canPlay()) return () => {}
	const words = header.querySelectorAll<HTMLElement>(".pvp-hero__id, .pvp-hero__facts")
	const dots = header.querySelectorAll<HTMLElement>(".pvp-stop__dot")
	const animations: Animation[] = []
	const held = [...words, ...dots]
	for (const element of held) element.style.opacity = "0"
	const letGo = () => { for (const element of held) element.style.opacity = "" }
	const callOff = afterAnswer(() => {
		letGo()
		words.forEach((word, index) =>
			animations.push(word.animate([{ transform: `translateX(${28 * way}px)`, opacity: 0 }, { transform: "none", opacity: 1 }], { duration: WORD_MS, delay: index * 70, easing: "ease-out", fill: "backwards" }))
		)
		dots.forEach((dot, index) =>
			animations.push(dot.animate([{ transform: "scale(0)" }, { transform: "scale(1.2)", offset: 0.7 }, { transform: "none" }], { duration: DOT_MS, delay: 100 + index * 60, easing: "ease-out", fill: "backwards" }))
		)
	})
	return () => {
		callOff()
		letGo()
		for (const animation of animations) animation.cancel()
	}
}
