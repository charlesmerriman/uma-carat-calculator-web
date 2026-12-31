import { onceASession } from "../onceASession"
import { canPlay, inWindow } from "../play"
import "./skillFires.css"

/**
 * A SKILL FIRES. The boxes of How It Works light in the order a race runs them.
 * At Does the figure jumps, a streak of light runs through the box and the
 * skill's icon hops.
 *
 * By itself on the first skill of a session, once its row is on screen; after
 * that a press on a row plays that row. The boxes themselves never change: the
 * light is laid over them and taken away.
 */

const LIT_MS = 620
const FIRE_MS = 420
/** Long enough to have seen the page first. */
const FIRST_AFTER_MS = 400
/** How long after a step the next one lights. A skill may have any of them, and "Only after" is rare. */
const NEXT_AFTER: Record<string, number> = { after: 420, when: 420, does: 480, lasts: 340 }
/** The arrow into a step gives a push just before it lights. */
const PUSH_MS = 260
const PUSH_EARLY_MS = 140
const ARROW = "translateY(-50%) rotate(45deg)"
/** Where the steps stand side by side, with arrows between them (encyclopedia.css). */
const SIDE_BY_SIDE = "(min-width: 56rem)"

let running: Animation[] = []
let light: HTMLElement[] = []

function stop(): void {
	for (const animation of running) animation.cancel()
	for (const piece of light) piece.remove()
	running = []
	light = []
}

const move = (element: Element, keyframes: Keyframe[], options: KeyframeAnimationOptions) => {
	const animation = element.animate(keyframes, { easing: "ease-out", ...options })
	running.push(animation)
	return animation
}

/** A piece of light over a step, for as long as this runs. */
function over(step: Element, name: string): HTMLElement {
	const piece = document.createElement("span")
	piece.className = name
	piece.setAttribute("aria-hidden", "true")
	light.push(piece)
	step.append(piece)
	return piece
}

/** A skill with several triggers has a row for each: one after the other. */
function play(rows: Element[], wait: number): void {
	stop()
	if (!canPlay()) return
	const found = document.querySelector(".enc-hero__art--skill")
	const icon = found && inWindow(found.getBoundingClientRect()) ? found : null
	const arrows = matchMedia(SIDE_BY_SIDE).matches
	let at = wait
	let last: Animation | undefined
	for (const row of rows) {
		const steps = [...row.querySelectorAll<HTMLElement>(".enc-step")]
		steps.forEach((step, index) => {
			const kind = step.dataset.step ?? ""
			last = move(over(step, "skill-lit"), [{ opacity: 0 }, { opacity: 1, offset: 0.2 }, { opacity: 1, offset: 0.6 }, { opacity: 0 }], { duration: LIT_MS, delay: at })
			if (index > 0 && arrows) {
				move(step, [{ transform: ARROW }, { transform: `translate(5px, -50%) rotate(45deg)` }, { transform: ARROW }], {
					pseudoElement: "::before", duration: PUSH_MS, delay: Math.max(0, at - PUSH_EARLY_MS),
				})
			}
			if (kind === "does") {
				for (const figure of step.querySelectorAll(".enc-clause--effect")) {
					move(figure, [{ transform: "none" }, { transform: "scale(1.09)", offset: 0.35 }, { transform: "none" }], { duration: FIRE_MS, delay: at })
				}
				const streak = document.createElement("i")
				over(step, "skill-streak").append(streak)
				move(streak, [{ transform: "none", opacity: 1 }, { transform: "translateX(400%)", opacity: 1 }], { duration: 460, delay: at, easing: "ease-in" })
				if (icon) move(icon, [{ transform: "none" }, { transform: "translateY(-12%)", offset: 0.35 }, { transform: "none" }], { duration: FIRE_MS, delay: at })
			}
			at += index === steps.length - 1 ? LIT_MS : (NEXT_AFTER[kind] ?? LIT_MS)
		})
	}
	// Stopped by the next press: that one has cleared the light already.
	last?.finished.then(stop, () => {})
}

/** `how` is the section's rows. Returns how to leave them alone. */
export function watchSkill(how: HTMLElement): () => void {
	const rows = [...how.querySelectorAll(".enc-how__slot")]
	const pressed = ({ target }: MouseEvent) => {
		if (!(target instanceof Element) || target.closest("a, button")) return
		// Someone picking out the words to copy them.
		if (getSelection()?.isCollapsed === false) return
		const row = target.closest(".enc-how__slot")
		if (row) play([row], 0)
	}
	how.addEventListener("click", pressed)

	const seen = new IntersectionObserver((entries) => {
		if (!entries.some((entry) => entry.isIntersecting)) return
		seen.disconnect()
		if (!canPlay() || !onceASession("skill-fired")) return
		play(rows.filter((row) => inWindow(row.getBoundingClientRect())), FIRST_AFTER_MS)
	}, { threshold: 0.5 })
	if (rows[0]) seen.observe(rows[0])

	return () => {
		how.removeEventListener("click", pressed)
		seen.disconnect()
		stop()
	}
}
