import { copyOf } from "../copy"
import { EASE_OUT, afterAnswer, canPlay, inWindow } from "../play"
import "./makeAce.css"

/**
 * MAKE ACE. The two runners pass each other into their new slots, one over and
 * one under, and the ACE tag is stamped on the new one once she is there.
 *
 * What travels is a copy of each: a column cuts off whatever leaves it. The real
 * ones are in their new columns already, out of sight until the copies land. The
 * frame that answers the press only has the copies standing where the runners
 * stood; they set off in the next (afterAnswer).
 */

const PASS_MS = 460
const PASS_EASE = "cubic-bezier(0.45, 0.05, 0.25, 1)"
const STAMP_MS = 320
const LIT_MS = 900

/** Her portrait, name and score, in one of the race's columns. */
const runnerIn = (lanes: HTMLElement, slot: number) => lanes.children[slot]?.querySelector<HTMLElement>(".g-who") ?? null

/** A picture of a runner for over the page, where she stands now. */
function standIn(runner: HTMLElement, { top, left, width, height }: DOMRect): HTMLElement {
	const { copy } = copyOf(runner)
	copy.querySelector(".g-ace")?.remove()
	Object.assign(copy.style, { position: "fixed", zIndex: "60", top: `${top}px`, left: `${left}px`, width: `${width}px`, height: `${height}px`, margin: "0", pointerEvents: "none", transformOrigin: "0 0" })
	return copy
}
/** Whether it can be shown in this very frame: her portrait is one the page has just had on screen, so it is here at once or something is wrong. */
const isWhole = (copy: HTMLElement) => [...copy.querySelectorAll("img")].every(({ complete }) => complete)

let endLast = () => {}

/** Called before the columns change; call what it returns once they have. */
export function beforeMakeAce(lanes: HTMLElement, slot: number): () => void {
	endLast()
	const runners = [0, slot].map((at) => {
		const runner = runnerIn(lanes, at)
		const box = runner?.getBoundingClientRect()
		return runner && box ? { box, copy: standIn(runner, box) } : null
	})
	return () => {
		if (!canPlay()) return
		const [first, second] = [0, slot].map((at) => runnerIn(lanes, at))
		const [ace, other] = [first, second].map((one) => one?.getBoundingClientRect())
		if (!ace) return
		// The one who gives the place up, then the new Ace, so she is the one in front.
		const flights = [{ was: runners[0], to: other, real: second }, { was: runners[1], to: ace, real: first }].flatMap(({ was, to, real }, each) => {
			// On a phone one column shows, and she is in the same place on the screen.
			if (!was || !to || !real || !isWhole(was.copy) || was.box.width === 0 || to.width === 0 || (was.box.x === to.x && was.box.y === to.y) || !(inWindow(was.box) || inWindow(to))) return []
			return [{ copy: was.copy, x: to.x - was.box.x, y: to.y - was.box.y, up: each === 1, real }]
		})
		const tag = inWindow(ace) ? first?.querySelector<HTMLElement>(".g-ace") : null
		const held = [...flights.map(({ real }) => real), ...(tag ? [tag] : [])]
		const animations: Animation[] = []
		let lit: HTMLElement | null = null

		lanes.append(...flights.map(({ copy }) => copy))
		for (const element of held) element.style.opacity = "0"
		const arrive = () => {
			for (const { copy, real } of flights) {
				copy.remove()
				real.style.opacity = ""
			}
		}
		const callOff = afterAnswer(() => {
			if (tag) tag.style.opacity = ""
			const passes = flights.map(({ copy, x, y, up }) =>
				copy.animate(
					[
						{ transform: "none" },
						{ transform: `translate(${x / 2}px, ${y / 2 + (up ? -20 : 16)}px) scale(${up ? 1.12 : 0.92})` },
						{ transform: `translate(${x}px, ${y}px)` },
					],
					{ duration: PASS_MS, easing: PASS_EASE, fill: "both" }
				)
			)
			animations.push(...passes)
			if (passes[0]) passes[0].finished.then(arrive, () => {})
			const landed = passes.length > 0 ? PASS_MS : 0
			if (tag) {
				animations.push(tag.animate(
					[{ transform: "scale(0) rotate(-14deg)", opacity: 0 }, { transform: "scale(1.45) rotate(-6deg)", opacity: 1, offset: 0.55 }, { transform: "none", opacity: 1 }],
					{ duration: STAMP_MS, delay: landed, easing: "ease-out", fill: "backwards" }
				))
			}
			// What being the Ace is worth: the first line of her bonuses. A plan has none.
			const bonus = lanes.children[0]?.querySelector<HTMLElement>(".g-lines--bonus > li")
			if (bonus && inWindow(bonus.getBoundingClientRect())) {
				lit = document.createElement("i")
				lit.className = "ace-lit"
				bonus.append(lit)
				const fade = lit.animate([{ opacity: 1 }, { opacity: 0 }], { duration: LIT_MS, delay: landed, easing: EASE_OUT })
				fade.finished.then(() => lit?.remove(), () => {})
				animations.push(fade)
			}
		})
		const end = () => {
			callOff()
			removeEventListener("scroll", end, true)
			for (const animation of animations) animation.cancel()
			arrive()
			if (tag) tag.style.opacity = ""
			lit?.remove()
		}
		endLast = end
		// The copies hang over the page and not on it.
		if (flights.length > 0) addEventListener("scroll", end, { capture: true, once: true, passive: true })
	}
}
