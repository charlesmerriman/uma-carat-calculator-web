import { EASE_OUT, MOVE_MS, canPlay, inWindow } from "../play"
import { setOff, type Move } from "../setOff"
import "./allSparks.css"

/**
 * ALL SPARKS UNFOLDS FROM THE COUNT (collection/LineageCard.tsx). The page is laid out
 * open, or shut, in one step. What it moved then slides there from where it was: the
 * grandparents under their daughter, and whatever stands below the cards. The sparks that
 * were there stay, the white ones come out of the line that counted them, and a
 * grandparent's blue spark goes from the end of her line to the front of her row.
 *
 *   const play = beforeSparks(all)
 *   flushSync(() => setAllSparks(all))
 *   play()
 */

const SHUT_MS = 120
const STAGGER_MS = 40
/** One after another up to here. What is past them comes with the last, or a long row would take seconds. */
const IN_TURN = 8
/** How far out of the count's line a spark comes. From the line itself they would cross each other on their way. */
const STEP = 10
/** How far under the window something is still looked at: shutting brings it up. */
const UNDER = 1200

const CARD = "[data-lineage]"

/** End the press before this one. */
let stop = () => {}

/** Everything the switch can push down: what is in each card, and what comes after it on the page, box by box outwards. */
function whatMoves(cards: HTMLElement[]): Map<HTMLElement, DOMRect> {
	const boxes = new Map<HTMLElement, DOMRect>()
	const look = (element: Element) => {
		if (!(element instanceof HTMLElement) || boxes.has(element)) return
		const box = element.getBoundingClientRect()
		if (box.width > 0 && box.top < window.innerHeight + UNDER) boxes.set(element, box)
	}
	for (const card of cards) {
		for (const part of card.children) look(part)
		for (const row of card.querySelectorAll("[data-kin]")) look(row)
		for (let child: HTMLElement = card; child.parentElement && child !== document.body; child = child.parentElement) {
			for (let next = child.nextElementSibling; next; next = next.nextElementSibling) look(next)
		}
	}
	return boxes
}

/** Look before the change. What it returns plays once the page is changed, before the browser paints. */
export function beforeSparks(all: boolean): () => void {
	const cards = canPlay() ? [...document.querySelectorAll<HTMLElement>(CARD)].filter((card) => card.offsetWidth > 0) : []
	// Halfway through the press before this one, they set off from where they are.
	const was = whatMoves(cards)
	const counts = cards.map((card) => card.querySelector("[data-white-count]")?.getBoundingClientRect())
	const blues = new Map<Element, DOMRect>()
	for (const card of cards) for (const row of card.querySelectorAll("[data-kin]")) {
		const blue = row.querySelector('[data-kin-blue], [data-spark="stat"]')
		if (blue) blues.set(row, blue.getBoundingClientRect())
	}
	const head = cards[0]?.getBoundingClientRect().top
	stop()
	/** The new ones, which the stylesheet keeps unseen from the moment they are drawn: one by one they'd be styled a second time. */
	const shown: HTMLElement[] = []
	const release = () => {
		for (const card of cards) delete card.dataset.unfolds
		for (const chip of shown) delete chip.dataset.isOut
	}
	if (all) for (const card of cards) card.dataset.unfolds = ""

	return () => {
		// The page itself went up with it, at its end: everything would seem to move.
		if (head === undefined || Math.abs(cards[0].getBoundingClientRect().top - head) > 0.5) return release()
		const moves: Move[] = []
		const how = { duration: all ? MOVE_MS : SHUT_MS, easing: EASE_OUT }
		const move = (element: HTMLElement, from: Keyframe) => moves.push([element, [from, {}], how])
		const comes = (chip: HTMLElement, from: Keyframe, turn: number) => {
			shown.push(chip)
			moves.push([chip, [{ opacity: 0, ...from }, {}], { ...how, delay: turn * STAGGER_MS }, () => { chip.dataset.isOut = "" }])
		}

		const now = new Map([...was.keys()].filter((element) => element.isConnected).map((element) => [element, element.getBoundingClientRect()]))
		const wayOf = (element: HTMLElement) => was.get(element)!.top - now.get(element)!.top
		/** How far the nearest box around it goes, which takes it along. */
		const carried = (element: HTMLElement) => {
			for (let box = element.parentElement; box; box = box.parentElement) if (now.has(box)) return wayOf(box)
			return 0
		}
		/** In the window where it ends up, or on the way there with the box it is in. */
		const isSeen = (element: HTMLElement) => {
			const is = element.getBoundingClientRect()
			return inWindow(is) || inWindow(new DOMRect(is.x, is.y + carried(element), is.width, is.height))
		}
		for (const [element, is] of now) {
			const by = wayOf(element) - carried(element)
			if (Math.abs(by) > 0.5 && (inWindow(is) || inWindow(was.get(element)!))) move(element, { transform: `translateY(${by}px)` })
		}

		for (const [index, card] of cards.entries()) {
			for (const row of card.querySelectorAll<HTMLElement>("[data-kin]")) {
				const [from, blue] = [blues.get(row), row.querySelector<HTMLElement>('[data-kin-blue], [data-spark="stat"]')]
				if (from && blue) {
					const is = blue.getBoundingClientRect()
					// The line it was at the end of, and the chip it becomes, aren't as wide: their ends meet.
					const x = all ? from.right - is.right : from.left - is.left
					move(blue, { transform: `translate(${x}px, ${from.top - is.top - carried(blue)}px)` })
				}
				if (all) for (const chip of row.querySelectorAll<HTMLElement>(".spark-chip")) if (chip !== blue && isSeen(chip)) comes(chip, {}, 3)
			}
			const count = counts[index]
			if (!all) continue
			const whites = [...card.querySelectorAll<HTMLElement>("[data-sparks] > .spark-chip:not([data-spark=stat], [data-spark=aptitude], [data-spark=unique])")]
				.filter((chip) => !chip.closest("[data-kin]"))
			for (const [place, chip] of whites.entries()) {
				if (!isSeen(chip)) continue
				const by = count ? Math.max(-STEP, Math.min(STEP, count.top - carried(chip) - chip.getBoundingClientRect().top)) : 0
				comes(chip, { transform: `translateY(${by}px)` }, Math.min(place, IN_TURN))
			}
		}
		stop = setOff(moves, release)
	}
}
