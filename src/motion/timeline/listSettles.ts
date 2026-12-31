import { beforeGlide } from "../glide"
import { canPlay } from "../play"
import { createRoller } from "../roll"
import { onceAnswered } from "./onceAnswered"

/**
 * SEARCHING SETTLES THE LIST.
 * The rows that still match travel to where they are now, and the count beside
 * them rolls. A row that wasn't there arrives as it does without this
 * (TimelineRowView's own entrance).
 */

const SETTLE_MS = 360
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
		play(rowsOf(list, held), { duration: SETTLE_MS, reach: window.innerHeight, start: onceAnswered })
	}
}

/** What each figure said last, for the one frame before it rolls. */
const said = new WeakMap<HTMLElement, string>()

/** The old number over the new one, as a roll's first frame would be (roll.css). */
function hold(figure: HTMLElement, number: string): HTMLElement {
	const held = document.createElement("span")
	held.className = "roll"
	held.setAttribute("aria-hidden", "true")
	held.textContent = number
	figure.append(held)
	return held
}

/**
 * After every draw: roll the count if a search changed it, else take it in.
 *
 * The digits start turning a frame after the list: each one is a layer of its
 * own in the pinned bar, and making those in the frame that answers the key
 * press held it up by half a frame. Until then the old number stays.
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
	// One still rolling has its overlay over the new number already.
	const held = changed.flatMap(({ figure, was }) => (figure.querySelector(":scope > .roll") ? [] : [hold(figure, was)]))
	onceAnswered(() => {
		for (const one of held) one.remove()
		roller.play([{ figures, delay: 0 }], { duration: SETTLE_MS })
	})
}
