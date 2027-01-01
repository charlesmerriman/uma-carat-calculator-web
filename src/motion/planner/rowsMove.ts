import { canPlay } from "../play"
import { beforeGlide } from "../glide"
import { onceAnswered } from "../timeline/onceAnswered"
import "./rowsMove.css"

/**
 * THE PLANNER'S ROWS CHANGE PLACES. Framer Motion only does it until this file is here.
 *
 * Whatever moves the rows, each glides from where it was to where it is, and the
 * lines and headings round them with it. A staged banner that is added flies to
 * its place: THE NEW ROW ITSELF travels, from the staged card's place to its own,
 * and the staged card goes with it on top while it fades out. No copy is made, so
 * no picture is loaded or decoded for it, and cut off at any moment the page is
 * already right.
 *
 * A staged card that leaves holds its room open until it has faded, and then
 * everything under it moves up at once. Under a card in the air that is a jump,
 * so here it gives its room up from the start (`lift`).
 */

export const LIST = "[data-plan-rows]"
export const CARD = "[data-plan-row]"

const GLIDE_MS = 430
const FLIGHT_MS = 560
/** How much of a card shows at the window's edge when its place is past it. */
const PEEK = 56

const names = new WeakMap<Element, string>()
let nameless = 0
/** A row goes by its banner, anything else by being itself. */
const nameOf = (piece: HTMLElement): string => {
	const name = piece.dataset.planKey ?? names.get(piece) ?? `piece-${nameless++}`
	names.set(piece, name)
	return name
}

const named = (pieces: Element[]) => (pieces as HTMLElement[]).map((piece) => [nameOf(piece), piece] as const)

/** What stands over and under the rows: the heading, the table's header, the forecast. */
export function piecesRound(list: HTMLElement): Array<readonly [string, HTMLElement]> {
	const sheet = list.parentElement
	const round = [...(sheet?.parentElement?.children ?? [])].filter((one) => one !== sheet)
	const inside = [...(sheet?.children ?? [])].filter((one) => one !== list)
	return named([...round, ...inside])
}
const piecesOf = (list: HTMLElement) => [...piecesRound(list), ...named([...list.children])]

/** The layout on show, the card or the table row. A hidden one has no width. */
const boxOf = (wrapper: Element | null): DOMRect | null =>
	[...(wrapper?.querySelectorAll(CARD) ?? [])].map((card) => card.getBoundingClientRect()).find((box) => box.width > 0) ?? null

/** The buttons over the list never change places: if they moved, the page scrolled. */
export const pageTop = () => document.querySelector(".add-banner-button")?.getBoundingClientRect().top

/** Out of the way of what is under it, and still drawn where it was. */
export function lift(element: HTMLElement, width: number): () => void {
	Object.assign(element.style, { position: "absolute", width: `${width}px`, zIndex: "3", pointerEvents: "none" })
	return () => Object.assign(element.style, { position: "", width: "", zIndex: "", pointerEvents: "" })
}

/** What to put right when it is over or cut off, last first. */
export const undo: Array<() => void> = []

/** Whatever is on its way is there at once. */
export function landRow(): void {
	for (const put of undo.splice(0).reverse()) put()
}

function fly(row: HTMLElement, staged: HTMLElement | null, from: DOMRect): void {
	const to = boxOf(row)
	if (!to) return landRow()
	const x = from.left - to.left
	const y = from.top - to.top
	// A place past the window's edge: as far as the edge, and gone there. The page never scrolls after it.
	const last = window.innerHeight - PEEK
	const isPast = to.top > last
	const end = isPast ? last - to.top : 0
	const at = (share: number, up: number) => `${x * (1 - share)}px ${y + (end - y) * share + up}px`
	const path = (offset: (place: string) => string): Keyframe[] => [
		{ translate: offset(at(0, 0)), scale: "1", easing: "cubic-bezier(0.3, 0, 0.6, 1)" },
		{ translate: offset(at(0.45, -14)), scale: "1.035", offset: 0.45, easing: "cubic-bezier(0.3, 0, 0.3, 1)" },
		{ translate: offset(at(1, 3)), scale: "1", offset: 0.86, easing: "ease-out" },
		{ translate: offset(at(1, 0)), scale: "1" },
	]
	const flight = row.animate(path((place) => place), { duration: FLIGHT_MS })
	const animations = [
		flight,
		row.animate([{ opacity: 0 }, { opacity: 1 }, { opacity: 0 }], { duration: FLIGHT_MS, easing: "ease-in-out", pseudoElement: "::before" }),
	]
	// The row itself stays whole (rowsMove.css), so it is what's in it that goes.
	if (isPast && row.firstElementChild) {
		animations.push(row.firstElementChild.animate([{ opacity: 1 }, { opacity: 1, offset: 0.75 }, { opacity: 0 }], { duration: FLIGHT_MS }))
	}
	if (staged) {
		const back = (place: string) => {
			const [across, down] = place.split(" ").map(Number.parseFloat)
			return `${across - x}px ${down - y}px`
		}
		animations.push(staged.animate(path(back), { duration: FLIGHT_MS }))
	}
	undo.push(() => animations.forEach((one) => one.cancel()))
	flight.finished.then(landRow, () => {})
}

/**
 * Before the rows change; call what it returns once they have, before the browser
 * paints. `added` is the staged banner that was just added, by its `tempId`, and
 * where its row is to be found.
 */
export function beforeMove(added: number | null): (row: string | null) => void {
	const list = document.querySelector<HTMLElement>(LIST)
	const play = beforeGlide(list ? piecesOf(list) : [])
	const staged = added === null ? null : document.querySelector<HTMLElement>(`[data-staged-id="${added}"]`)
	const from = boxOf(staged)
	// The last staged card takes the whole staging area with it.
	const area = staged?.closest<HTMLElement>("[data-staging]") ?? null
	const leaves = staged && staged.parentElement?.childElementCount === 1 ? area : staged
	const width = leaves?.offsetWidth ?? 0
	const top = pageTop()

	return (rowName) => {
		landRow()
		const now = document.querySelector<HTMLElement>(LIST)
		if (!now) return
		const row = rowName === null ? null : [...now.children].find((one): one is HTMLElement => one instanceof HTMLElement && one.dataset.planKey === rowName) ?? null
		const flies = row && from && canPlay()
		if (flies) {
			if (leaves?.isConnected) undo.push(lift(leaves, width))
			// Its place is open and empty until it sets off: the frame that answers the press only makes room.
			row.dataset.flies = "waits"
			// They can come up empty for a few frames otherwise.
			for (const picture of row.querySelectorAll("img")) picture.decoding = "sync"
			undo.push(() => { delete row.dataset.flies })
		}
		// A page that became shorter can scroll itself in the same moment. What was read before
		// is no longer where things were, so they are in place at once, as the rest of the page is.
		if (pageTop() === top) play(piecesOf(now).filter(([, piece]) => piece !== row), { duration: GLIDE_MS, reach: window.innerHeight, start: onceAnswered })
		if (!flies) return
		let isOff = false
		undo.push(() => { isOff = true })
		onceAnswered(() => {
			if (isOff) return
			row.dataset.flies = "off"
			const card = staged?.isConnected ? staged : null
			fly(row, card, boxOf(card) ?? from)
		})
	}
}
