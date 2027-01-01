import { EASE_OUT, canPlay, inWindow } from "../play"
import { setOff, type Move } from "../setOff"

/**
 * COMPARE'S COLUMNS MAKE ROOM (useColumnsMove.ts). A copy comes out from behind the
 * card it was made of and the columns after it slide over; one removed, they close the
 * gap, and the rows under an effect only that card gave move up.
 *
 * A column is no element, only a cell in every row, so each cell on screen moves by
 * itself: the whole column by the same way, read once. On a phone a column's width
 * changes too, and is the new one at once: stretched, it would bend the words.
 */

const HOW: KeyframeAnimationOptions = { duration: 340, easing: EASE_OUT }
/** The effects table, its rows and heads, and the Training table under it. */
const GRIDS = ".cmp-heads, .cmp-row, .cmp-training__heads"

const gridsOf = (page: HTMLElement) => [...page.querySelectorAll<HTMLElement>(GRIDS)]
/** Its columns' cells, and after them in the heads the "add" tile: never the name of the row. */
const cellsOf = (grid: HTMLElement) => ([...grid.children] as HTMLElement[]).slice(1)
/** An effect's row goes by its name: another one takes its element when it is gone. */
const nameOf = (row: HTMLElement) => row.firstElementChild?.textContent ?? ""
const effectsOf = (page: HTMLElement) => [...page.querySelectorAll<HTMLElement>(".cmp-heads ~ .cmp-row")]

/** End the move before this one. */
let stop = () => {}

/**
 * Before the columns change. Call what it returns once they are drawn, before the browser
 * paints, with the place each column had: null for the one that is new.
 */
export function beforeColumns(page: HTMLElement): (from: ReadonlyArray<number | null>) => void {
	// As they are seen, halfway through an earlier move too. The heads may be off screen, where nothing moves.
	const seen = gridsOf(page).find((grid) => inWindow(grid.getBoundingClientRect()))
	const was = (seen ? cellsOf(seen) : []).map((cell) => cell.getBoundingClientRect())
	const tile = page.querySelector(".cmp-next")?.getBoundingClientRect()
	const tops = new Map(effectsOf(page).map((row) => [nameOf(row), row.getBoundingClientRect().top]))

	return (from) => {
		stop()
		const heads = page.querySelector<HTMLElement>(".cmp-heads")
		if (!canPlay() || !heads) return
		// Everything is measured before anything moves.
		const is = cellsOf(heads).map((cell) => cell.getBoundingClientRect())
		const grids = gridsOf(page).filter((grid) => inWindow(grid.getBoundingClientRect()))
		const rows = effectsOf(page).map((row) => [row, row.getBoundingClientRect()] as const).filter(([, box]) => inWindow(box))
		const edge = heads.getBoundingClientRect().right
		/** From where it was, and never from past the table's edge: a phone's columns are wider once there are fewer. */
		const slide = (before: DOMRect, at: number): Keyframe[] | null => {
			const way = Math.min(before.left, edge - is[at].width) - is[at].left
			return Math.abs(way) < 1 ? null : [{ transform: `translateX(${way}px)` }, { transform: "none" }]
		}
		const ways = from.map((place, at): Keyframe[] | null => {
			const before = place === null ? undefined : was[place]
			if (before) return slide(before, at)
			// Behind the one at its left, and only what has come past that one's edge is drawn.
			const beside = at > 0 ? from[at - 1] : null
			const home = is[at - 1]
			if (!home || beside === null || !was[beside]) return null
			const late = was[beside].left - home.left
			return [
				{ transform: `translateX(${home.left - is[at].left}px)`, clipPath: `inset(-4px -4px -4px ${home.width + late}px)` },
				{ transform: "none", clipPath: `inset(-4px -4px -4px ${home.right - is[at].left}px)` },
			]
		})
		const moves: Move[] = []
		const play = (element: HTMLElement, way: Keyframe[] | null) => {
			if (way) moves.push([element, way, HOW])
		}
		for (const grid of grids) {
			const cells = cellsOf(grid)
			ways.forEach((way, at) => cells[at] && play(cells[at], way))
			const next = grid === heads && cells[from.length]
			if (next && tile) play(next, slide(tile, from.length))
		}
		for (const [row, box] of rows) {
			// Up only: one that moved down would set off from over the heads.
			const down = (tops.get(nameOf(row)) ?? box.top) - box.top
			if (down > 1) play(row, [{ transform: `translateY(${down}px)` }, { transform: "none" }])
		}
		stop = setOff(moves)
	}
}
