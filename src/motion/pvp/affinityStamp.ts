import { EASE_OUT, canPlay, inWindow } from "../play"
import { createRoller } from "../roll"
import "./affinityStamp.css"

/**
 * ANOTHER PARENT, ANOTHER AFFINITY: the number rolls and, when the game's mark
 * beside it is a better one, the new mark is stamped down over the old with a
 * thin ring running out from the hit. Any other change lands it.
 */

const ROLL_MS = 380
/** From the number setting off to the stamp, and from there to the hit. */
const STAMP_AFTER_MS = 250
const FALL_MS = 210
const GIVE_MS = 240
const RING_MS = 380

const roller = createRoller()
/** What ends each figure's stamp, by its number. */
const stamps = new WeakMap<HTMLElement, () => void>()

/** In a layout effect, for a figure that only says what it says. */
export function shows(number: HTMLElement): void {
	stamps.get(number)?.()
	roller.learn([number])
}

/** In a layout effect: a parent was picked and the number is another one. `better`: the mark is, and what it was. */
export function picked(number: HTMLElement, mark: HTMLElement | null, better: { was: string; band: number } | null): void {
	stamps.get(number)?.()
	if (!canPlay() || !inWindow(number.getBoundingClientRect())) return shows(number)
	roller.play([{ figures: [number], delay: 0, duration: ROLL_MS }])
	if (better && mark) stamp(number, mark, better)
}

function stamp(number: HTMLElement, mark: HTMLElement, { was, band }: { was: string; band: number }): void {
	const line = mark.parentElement!
	// The circle round it stays: only the sign in it comes down.
	const sign = mark.firstElementChild!
	const place = { left: `${mark.offsetLeft}px`, top: `${mark.offsetTop}px` }
	const size = { width: `${mark.offsetWidth}px`, height: `${mark.offsetHeight}px` }
	// The old mark, in a line of the old band, whose colours it has.
	const old = line.cloneNode(false) as HTMLElement
	old.removeAttribute("title")
	old.dataset.band = `${band}`
	old.append(Object.assign(mark.cloneNode(false), { textContent: was }))
	const ring = document.createElement("i")
	Object.assign(ring.style, place, size)
	Object.assign(old.style, place, { margin: "0" })
	for (const [one, name] of [[old, "stamp-was"], [ring, "stamp-ring"]] as const) {
		one.classList.add(name)
		one.setAttribute("aria-hidden", "true")
	}
	sign.classList.add("stamp-now")
	line.append(...(was ? [old] : []), ring)

	const hit = STAMP_AFTER_MS + FALL_MS
	const playing = [
		sign.animate([{ transform: "scale(3.4)", opacity: 0 }, { transform: "scale(3)", opacity: 1, offset: 0.3 }, { transform: "scale(0.86)", opacity: 1 }], { duration: FALL_MS, delay: STAMP_AFTER_MS, easing: "cubic-bezier(0.55, 0, 0.9, 0.55)", fill: "backwards" }),
		sign.animate([{ transform: "scale(0.86)" }, { transform: "scale(1.12)", offset: 0.45 }, { transform: "none" }], { duration: GIVE_MS, delay: hit, easing: "ease-out" }),
		mark.animate([{ transform: "scale(1.22, 0.8)" }, { transform: "scale(0.95, 1.06)", offset: 0.5 }, { transform: "none" }], { duration: GIVE_MS, delay: hit, easing: "ease-out" }),
		old.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 1, delay: hit - 1, fill: "both" }),
		number.animate([{ transform: "none" }, { transform: "translateX(-3px)", offset: 0.25 }, { transform: "none" }], { duration: 220, delay: hit, easing: "ease-out" }),
		ring.animate([{ transform: "none", opacity: 0.9 }, { transform: "scale(2.1)", opacity: 0 }], { duration: RING_MS, delay: hit, easing: EASE_OUT }),
	]
	const end = () => {
		if (stamps.get(number) === end) stamps.delete(number)
		for (const one of playing) one.cancel()
		sign.classList.remove("stamp-now")
		old.remove()
		ring.remove()
	}
	stamps.set(number, end)
	Promise.all(playing.map(({ finished }) => finished)).then(end, () => {})
}
