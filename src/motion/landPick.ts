import { fly, type Flight } from "./fly"
import { bowInto, SETTLE_MS, SETTLES } from "./pickFlight"
import { canPlay, inWindow } from "./play"

/**
 * A PICK LANDS IN ITS PLACE: the picture pressed in a picker goes over to the slot
 * it was chosen for, growing to its size, and lands with a little weight.
 *
 *   const land = liftPick(tile)   // as the tile is pressed
 *   land(slot)                    // once the slot holds it, before the browser paints
 *
 * The pick is made by then, and its name is there. Only the slot's own picture waits,
 * unseen, until the one in the air has landed on it.
 */

const FLIGHT_MS = 340
const PICTURE = ".uma-frame, .card-frame, img"

let last: { flight: Flight | null; show: () => void } | null = null

/** What is in the air is there at once. */
export function landPicks(): void {
	const was = last
	last = null
	removeEventListener("scroll", landPicks, { capture: true })
	was?.show()
	was?.flight?.stop()
}

/** `host` is what it flies over: a window that stays open, or the page when left out. */
export function liftPick(tile: HTMLElement): (slot: HTMLElement | null, host?: HTMLElement) => void {
	landPicks()
	const picture = tile.querySelector<HTMLElement>(PICTURE)
	const from = picture?.getBoundingClientRect()
	return (slot, host) => {
		const place = slot?.querySelector<HTMLElement>(PICTURE)
		if (!picture || !from || !place || !canPlay()) return
		// Pressed by its name, before its picture was there: nothing to send, and the slot shows its own.
		if ([picture, ...picture.querySelectorAll("img")].some((one) => one instanceof HTMLImageElement && one.offsetWidth > 0 && !one.complete)) return
		const to = place.getBoundingClientRect()
		if (!inWindow(from) || !inWindow(to)) return
		place.style.opacity = "0"
		const show = () => { place.style.opacity = "" }
		const flight = fly(picture, to, to, { duration: FLIGHT_MS, path: bowInto(from, to), host })
		const mine = { flight, show }
		last = mine
		if (!flight) return landPicks()
		// The copy hangs over the page and not on it.
		addEventListener("scroll", landPicks, { capture: true, passive: true })
		void flight.done.then(() => {
			if (last !== mine) return
			landPicks()
			place.animate(SETTLES, { duration: SETTLE_MS, easing: "ease-out" })
		})
	}
}
