import { beforeGlide } from "../glide"
import { EASE_OUT, canPlay, inWindow } from "../play"
import { DEAL_IN, leaveLeft, putBack } from "../putBack"
import { onceAnswered } from "../timeline/onceAnswered"
import "./libraryRows.css"

/**
 * THE PULL PLAN LIBRARY'S LIST CHANGES. The server answers a while after the press, so
 * nothing moves until the new list is there.
 *
 * Another order ("This week", then "This month"): a plan that climbs slides over
 * the ones it passes, one that isn't on the new list goes out to the left, and one that
 * is new comes in from the right, as the planner's rows do when a plan opens.
 *
 * Another filter: the plans that stay travel together and a new one comes up in
 * its own place, as the Encyclopedia's tiles do. Nothing leaves to the side: a
 * filter takes plans out from everywhere in the list.
 */

const PASS_MS = 430
const DEAL_MS = 340
/** The ones that leave have to be out of the way first. */
const DEAL_AFTER_MS = 90
const STEP_MS = 40
const FILTER_MS = 340
const ARRIVE: Keyframe[] = [{ opacity: 0, transform: "translateY(6px)" }, { opacity: 1, transform: "none" }]

const rowsOf = (list: HTMLElement) => ([...list.children] as HTMLElement[]).map((row) => [row.dataset.planRow ?? "", row] as const)

let landLast = () => {}

/** Over the others, with its shadow, for as long as it travels. */
function passOver(row: HTMLElement, timing: { duration: number; delay: number }): () => void {
	const shadow = document.createElement("i")
	shadow.className = "feed-pass"
	row.append(shadow)
	row.style.zIndex = "2"
	shadow.animate([{ opacity: 0 }, { opacity: 1, offset: 0.3 }, { opacity: 0 }], { ...timing, fill: "both" })
	return () => {
		shadow.remove()
		row.style.zIndex = ""
	}
}

function stayOver(row: HTMLElement): () => void {
	row.style.zIndex = "1"
	return () => { row.style.zIndex = "" }
}

/** Before the list gets another order; call what it returns once it has it, before the browser paints. */
export function beforeOrder(list: HTMLElement): () => void {
	const rows = rowsOf(list)
	const play = beforeGlide(rows)
	const top = list.getBoundingClientRect().top
	const was = new Map(rows.map(([id, row]) => [id, { row, box: row.getBoundingClientRect() }]))

	return () => {
		landLast()
		if (!list.isConnected || !canPlay()) return
		const now = rowsOf(list)
		const shift = list.getBoundingClientRect().top - top
		const boxes = new Map(now.map(([id, row]) => [id, row.getBoundingClientRect()]))
		const climbs = new Set<HTMLElement>()
		const comes: HTMLElement[] = []
		for (const [id, row] of now) {
			const from = was.get(id)
			const to = boxes.get(id)
			if (!to) continue
			if (from) {
				if (from.box.top + shift > to.top) climbs.add(row)
			} else if (inWindow(to)) comes.push(row)
		}
		const gone = [...was].filter(([id, { box }]) => !boxes.has(id) && inWindow(box)).map(([, { row, box }]) => ({ row, top: box.top - top }))

		let isOff = false
		const undo: Array<() => void> = [() => { isOff = true }]
		landLast = () => { for (const put of undo.splice(0)) put() }
		let setOff = () => {}
		// All in one go: it reads first and then writes, and a second one would lay the list out again.
		play(now, {
			duration: PASS_MS,
			reach: window.innerHeight,
			start: (run) => { setOff = run },
			along: (row, timing) => (climbs.has(row) ? passOver(row, timing) : () => {}),
		})
		if (gone.length > 0) undo.push(putBack(list, gone))
		for (const row of comes) {
			row.dataset.behind = ""
			undo.push(() => { delete row.dataset.behind })
		}
		const callOff = onceAnswered(() => {
			if (isOff) return
			setOff()
			const leaving = gone.map(({ row }) => leaveLeft(row))
			const coming = comes.map((row, index) => {
				delete row.dataset.behind
				return row.animate(DEAL_IN, { duration: DEAL_MS, delay: DEAL_AFTER_MS + Math.min(index, 8) * STEP_MS, easing: EASE_OUT, fill: "backwards" })
			})
			undo.push(() => { for (const one of [...leaving, ...coming]) one.cancel() })
			const land = landLast
			void Promise.allSettled([...leaving, ...coming].map(({ finished }) => finished)).then(() => { if (landLast === land && !isOff) land() })
		})
		undo.push(callOff)
	}
}

/** The same for another filter. */
export function beforeFilter(list: HTMLElement): () => void {
	const play = beforeGlide(rowsOf(list))
	return () => {
		landLast()
		if (list.isConnected) play(rowsOf(list), { duration: FILTER_MS, reach: window.innerHeight, arrive: ARRIVE, along: stayOver, start: onceAnswered })
	}
}
