import { GLIDE_MS, afterAnswer, canPlay } from "../play"
import { createRoller } from "../roll"
import { drawTick } from "../tick"

/**
 * WHAT A CARD BROUGHT. In Recommended Skills the ticks that are new go down one after
 * another in the list's order, and each section's count rolls with its first one.
 */
export interface NewTick {
	tick: HTMLElement
	/** Its section's. */
	section: number
}
export interface NewCount {
	figure: HTMLElement
	/** What it said when it was last looked at. */
	was: number
	section: number
}

const APART_MS = 40
/** Past this many they land together. */
const MOST_APART = 7

/** Up and down only, for a drawer is still on its way in. */
const isSeen = (piece: HTMLElement) => {
	const box = piece.getBoundingClientRect()
	return box.bottom > 0 && box.top < window.innerHeight
}

/** In the layout effect that draws them. Returns how to end it at once. */
export function playTicks(ticks: readonly NewTick[], counts: readonly NewCount[], delay: number): () => void {
	if (!canPlay()) return () => {}
	const at = (nth: number) => delay + Math.min(nth, MOST_APART) * APART_MS
	for (const { tick } of ticks) tick.style.opacity = "0"
	const show = () => { for (const { tick } of ticks) tick.style.opacity = "" }
	const roller = createRoller()
	for (const { figure, was } of counts) roller.takeOver(figure, String(was))
	roller.play(counts.map(({ figure, section }) => ({
		figures: [figure],
		delay: at(Math.max(0, ticks.findIndex((one) => one.section === section))),
		duration: GLIDE_MS,
	})))
	const ends: Array<() => void> = []
	const callOff = afterAnswer(() => {
		// The list is long: what is further down is simply there.
		const seen = ticks.map(({ tick }) => isSeen(tick))
		const unseen = counts.flatMap(({ figure }) => (isSeen(figure) ? [] : [figure]))
		show()
		roller.forget(unseen)
		ticks.forEach(({ tick }, nth) => { if (seen[nth]) ends.push(drawTick(tick, at(nth))) })
	})
	return () => {
		callOff()
		show()
		roller.stop()
		for (const end of ends) end()
	}
}
