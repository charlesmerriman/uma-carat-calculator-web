import { beforeGlide } from "../glide"
import { EASE_OUT, GLIDE_MS, MOVE_MS, afterAnswer, canPlay, inWindow } from "../play"
import { beforePick, beforeTicks, type Pick } from "./pickLands"

export { refuse, uncovered } from "./pickLands"

/**
 * WHAT MOVES ON MY TEAM (components/pvp/TeamGrid.tsx). The real panels and cards
 * do, and no copies: what left its place is drawn in its new one already, and
 * comes there from where it was.
 *
 *   pass  an arrow: she goes over the uma she trades places with, decks and all
 *   deal  a guide's deck: the cards she had slide to their new slots and only
 *         the new ones are dealt
 *   drop  a card let go over a slot: it goes in from under the pointer, and the
 *         one that was there goes the other way
 *   pick  one of the guide's, added with its button (pickLands.ts)
 */
export type TeamMove =
	| { kind: "pass"; position: number }
	| { kind: "deal"; position: number }
	| { kind: "drop"; position: number; slot: number; held: HTMLElement | null }
	| ({ kind: "pick" } & Pick)

/** Pressed halfway through another, everything sets off from where it is. */
type After = () => () => void

/** A panel is ten times as wide as a portrait, so it swells less than Make Ace's. */
const SWELL = 0.012
const DEALT: Keyframe[] = [{ opacity: 0, transform: "translateY(16px) scale(0.94)" }, { opacity: 1, transform: "none" }]
const DEAL_DELAY_MS = 60
const DEAL_STEP_MS = 40

const find = (from: ParentNode, css: string) => [...from.querySelectorAll<HTMLElement>(css)]

/** Each with its name; one that is there twice (a stand-in) is told apart by which of them it is. */
function named(elements: HTMLElement[], nameOf: (element: HTMLElement) => string | undefined): Array<[string, HTMLElement]> {
	const seen = new Map<string, number>()
	return elements.map((element, place) => {
		const name = nameOf(element) ?? `empty ${place}`
		const nth = seen.get(name) ?? 0
		seen.set(name, nth + 1)
		return [`${name} ${nth}`, element]
	})
}
const panelsOf = (team: HTMLElement) => named([...team.children] as HTMLElement[], (panel) => panel.dataset.uma)
const slotsOf = (panel: HTMLElement | undefined) => (panel ? find(panel, "[data-slot]") : [])
const cardsOf = (panel: HTMLElement | undefined) => named(slotsOf(panel).filter((slot) => slot.dataset.card), (slot) => slot.dataset.card)

/** A picture put in another's place is drawn in this very frame, or the old one would travel for a moment. */
function drawNow(pieces: Iterable<HTMLElement>) {
	for (const piece of pieces) for (const picture of piece.querySelectorAll("img")) picture.decoding = "sync"
}

const start = (run: () => void) => { afterAnswer(run) }

/** Before the team changes; call what it returns once it has, and what that returns to end it at once. */
export function beforeTeam(team: HTMLElement, move: TeamMove): After {
	if (!canPlay()) return () => () => {}
	if (move.kind === "drop") return beforeDrop(team, move)
	if (move.kind === "pick") return beforePick(team, move)
	const panels = panelsOf(team)
	const moved = panels[move.position]?.[0]
	const glide = beforeGlide(panels)
	if (move.kind === "pass") {
		return () => {
			const now = panelsOf(team)
			drawNow(now.map(([, panel]) => panel))
			return glide(now, { over: moved, swell: SWELL, start })
		}
	}
	const was = panels[move.position]?.[1].getBoundingClientRect()
	const before = cardsOf(panels[move.position]?.[1])
	const had = new Set(before.map(([name]) => name))
	const cards = beforeGlide(before)
	return () => {
		const now = panelsOf(team)
		const panel = now[move.position]?.[1]
		const is = panel?.getBoundingClientRect()
		const deck = cardsOf(panel)
		drawNow(deck.map(([, slot]) => slot))
		// The question over the team has gone, so her panel comes up by its height, and her cards come with it.
		const setBack = was && is && now[move.position][0] === moved ? { x: was.x - is.x, y: was.y - is.y } : undefined
		const dealt = deck.filter(([name, slot]) => !had.has(name) && inWindow(slot.getBoundingClientRect())).map(([, slot]) => slot)
		const endCards = cards(deck.filter(([name]) => had.has(name)), { start, setBack })
		const endPanels = glide(now, { duration: MOVE_MS, start })
		const endDeal = deal(dealt)
		return () => {
			endCards()
			endPanels()
			endDeal()
		}
	}
}

/** New cards come up where they belong, close behind each other. */
function deal(slots: HTMLElement[]): () => void {
	let playing: Animation[] = []
	for (const slot of slots) slot.style.opacity = "0"
	const show = () => { for (const slot of slots) slot.style.opacity = "" }
	const callOff = afterAnswer(() => {
		show()
		playing = slots.map((slot, nth) => slot.animate(DEALT, { duration: MOVE_MS, delay: DEAL_DELAY_MS + nth * DEAL_STEP_MS, easing: EASE_OUT, fill: "backwards" }))
	})
	return () => {
		callOff()
		show()
		for (const one of playing) one.cancel()
	}
}

function beforeDrop(team: HTMLElement, { position, slot, held }: TeamMove & { kind: "drop" }): After {
	const at = () => find(team.children[position], "[data-slot]").find((one) => one.dataset.slot === String(slot))
	const there = at()
	const from = find(team, "[data-slot]")
	const card = held?.querySelector<HTMLElement>(".card-frame") ?? held
	const displaced = there?.dataset.card
	const glide = beforeGlide([...(card ? [["held", card] as const] : []), ...(there && displaced ? [["displaced", there] as const] : [])])
	const cardsWere = from.map((one) => one.dataset.card)
	const tick = beforeTicks()
	return () => {
		start(tick)
		const now = at()
		// Where the one that was there went: the slot that has it now and didn't.
		const other = find(team, "[data-slot]").find((one, place) => one !== now && displaced !== undefined && one.dataset.card === displaced && cardsWere[place] !== displaced)
		const pieces = [...(now ? [["held", now] as const] : []), ...(other ? [["displaced", other] as const] : [])]
		drawNow(pieces.map(([, piece]) => piece))
		return glide(pieces, { duration: GLIDE_MS, over: "held", sized: true, start })
	}
}
