import { beforeGlide } from "../glide"
import { GLIDE_MS, canPlay } from "../play"
import { createRoller } from "../roll"
import { onceAnswered } from "./onceAnswered"
import "./listSettles.css"

/**
 * SEARCHING SETTLES THE LIST.
 * The rows that still match travel to where they are now, and the count beside
 * them rolls. A row that wasn't there comes in with them.
 */

const COMES_IN: Keyframe[] = [{ transform: "translateY(6px)", opacity: 0 }, { transform: "none", opacity: 1 }]
/** How long after a search a change of the count still belongs to it: a short answer is followed by more rows at once. */
const COUNT_FOLLOWS_MS = 600

const rowsOf = (list: HTMLElement, held: string | null) =>
	[...list.querySelectorAll<HTMLElement>(":scope > [data-row-key]")]
		.map((row) => [row.dataset.rowKey ?? "", row] as const)
		.filter(([key]) => key !== held)

const roller = createRoller()
let settledAt = Number.NEGATIVE_INFINITY

/**
 * Before a change of the search or the filter; call what it returns once the
 * new list is drawn. `held` is the row the page is about to put back where it
 * was (Timeline.tsx, rebuildList): the scroll does that, and measures the row
 * while it does, so nothing else may move it.
 */
export function beforeSettle(list: HTMLElement, held: string | null): () => void {
	const play = beforeGlide(rowsOf(list, held))
	return () => {
		settledAt = performance.now()
		// A row from far down the list sets off from just outside the window, not from there.
		// All of them a frame after the key press is answered: in the compact view a dozen can move.
		play(rowsOf(list, held), { reach: window.innerHeight, arrive: COMES_IN, start: onceAnswered })
	}
}

/** What each figure said last, for the one frame before the roller has it. */
const said = new WeakMap<HTMLElement, string>()

/** The old number over the new one, as a roll's first frame would be. Returns how to take it off. */
function hold(figure: HTMLElement, number: string): () => void {
	const held = document.createElement("span")
	held.className = "roll"
	held.setAttribute("aria-hidden", "true")
	held.textContent = number
	figure.append(held)
	figure.dataset.held = ""
	return () => {
		held.remove()
		delete figure.dataset.held
	}
}

/**
 * After every draw: roll the count if a search changed it, else take it in.
 *
 * The roller hears of it once the list is on screen. It holds the old number
 * itself, but called in the frame that answers the key press it failed the speed
 * gate by a hair, two runs of three on a page slowed six times.
 */
export function count(figures: HTMLElement[]): void {
	const changed = figures.flatMap((figure) => {
		const [was, now] = [said.get(figure), figure.firstChild?.nodeValue ?? ""]
		said.set(figure, now)
		return was === undefined || was === now ? [] : [{ figure, was }]
	})
	const isSearch = performance.now() - settledAt < COUNT_FOLLOWS_MS
	if (!isSearch || !canPlay()) return roller.learn(figures)
	if (changed.length === 0) return
	// One still rolling, or still held, has an old number over the new one already.
	const held = changed.flatMap(({ figure, was }) =>
		"rolling" in figure.dataset || "held" in figure.dataset ? [] : [hold(figure, was)]
	)
	onceAnswered(() => {
		for (const release of held) release()
		roller.play([{ figures, delay: 0, duration: GLIDE_MS }])
	})
}
