import { EASE_OUT, afterAnswer, canPlay } from "../play"
import { createRoller } from "../roll"

/**
 * A VOTE: the arrow crouches, jumps the way it points and lands, and the score
 * rolls. Taking a vote back is a small dip. Every vote on the site is this one:
 * a post's, and a comment's thumbs.
 */

const JUMP_MS = 420
const DIP_MS = 200
const SCORE_MS = 340
/** How far up or down, in its own heights. */
const HEIGHT = 55

const jump = (way: number): Keyframe[] => [
	{ transform: "none", easing: EASE_OUT },
	{ transform: "scale(1.16, 0.7)", offset: 0.15, easing: "cubic-bezier(0.1, 0.7, 0.4, 1)" },
	{ transform: `translateY(${way * HEIGHT}%) scale(0.94, 1.14)`, offset: 0.46, easing: "cubic-bezier(0.6, 0, 0.9, 0.6)" },
	{ transform: "scale(0.98, 1.04)", offset: 0.72, easing: "ease-out" },
	{ transform: "scale(1.12, 0.84)", offset: 0.82, easing: "ease-in-out" },
	{ transform: "none" },
]
const DIP: Keyframe[] = [{ transform: "none" }, { transform: "scale(1.06, 0.86)", offset: 0.4 }, { transform: "none" }]

const roller = createRoller()
const jumping = new WeakMap<Element, Animation>()

/** With the press, before the page changes: the button, which way, and whether it takes the vote back. */
export function hop(button: HTMLElement, choice: "up" | "down", takesBack: boolean): void {
	if (!canPlay()) return
	const score = button.parentElement?.querySelector<HTMLElement>("[data-figure]")
	if (score) roller.learn([score])
	afterAnswer(() => {
		const arrow = button.querySelector("svg")
		if (!arrow) return
		jumping.get(arrow)?.cancel()
		const way = choice === "up" ? -1 : 1
		// Its feet stay on the ground it jumps from.
		const transformOrigin = way < 0 ? "50% 100%" : "50% 0"
		const frames = (takesBack ? DIP : jump(way)).map((frame) => ({ ...frame, transformOrigin }))
		jumping.set(arrow, arrow.animate(frames, { duration: takesBack ? DIP_MS : JUMP_MS, easing: "ease-out" }))
	})
}

/** The score on the page is another one. Only one that was voted on rolls. */
export const scored = (score: HTMLElement): void => roller.play([{ figures: [score], delay: 0, duration: SCORE_MS }])
