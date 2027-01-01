import { fly, type Flight } from "../fly"
import { beforeGlide } from "../glide"
import { afterAnswer, inWindow } from "../play"

/**
 * A GUIDE PICK GOES ONTO THE TEAM. Its card lifts off its tile, flies to the slot
 * it takes and lands with some weight; the tile gets its tick as the card leaves,
 * and the rows under the closed action row come up. Until it lands the slot is
 * the one it was, though the card is in the deck from the press on.
 *
 * With the picks in a drawer over the deck nothing flies behind it: the tile
 * answers, and the card settles in its slot when the drawer is gone.
 *
 * A dragged card the team can't take goes back to where it came from and shakes.
 */
export interface Pick {
	/** The pick's tile (`data-pick`). */
	tile: HTMLElement | null
	position: number
	/** The slot a card takes. An uma has none: her tile alone answers. */
	slot?: number
	/** The drawer lies over the deck. */
	isCovered?: boolean
}

const FLIGHT_MS = 330
const POP_MS = 300
const ROWS_MS = 220
const BACK_MS = 260
const SHAKE_MS = 320
/** How many points the bow is drawn through. */
const POINTS = 14

const SETTLES: Keyframe[] = [{ transform: "scale(1.09)" }, { transform: "scale(0.965)", offset: 0.38 }, { transform: "scale(1.012)", offset: 0.72 }, { transform: "none" }]
const TICKS: Keyframe[] = [{ transform: "scale(0)" }, { transform: "scale(1.35)", offset: 0.5 }, { transform: "scale(0.92)", offset: 0.78 }, { transform: "none" }]
const PRESSED: Keyframe[] = [{ transform: "none" }, { transform: "scale(0.93)", offset: 0.25 }, { transform: "scale(1.05)", offset: 0.6 }, { transform: "none" }]
const SHAKES: Keyframe[] = [0, -5, 4, -3, 2, 0].map((x) => ({ transform: `translateX(${x}px)` }))

const cardIn = (from: Element | null | undefined) => from?.querySelector<HTMLElement>(".card-frame") ?? null
const slotAt = (team: HTMLElement, { position, slot }: Pick) =>
	slot === undefined ? null : (team.children[position]?.querySelector<HTMLElement>(`[data-slot="${slot}"]`) ?? null)
const pop = (piece: Element | null, keyframes: Keyframe[], duration = POP_MS) => piece?.animate(keyframes, { duration, easing: "ease-out" })

/** Every tick in the panel now, and after a change the new ones. */
const ticks = () => [...document.querySelectorAll("[data-pick] [data-tick]")]
export function beforeTicks(): () => Animation[] {
	const before = new Set(ticks())
	return () => ticks().flatMap((tick) => (before.has(tick) ? [] : (pop(tick, TICKS) ?? [])))
}

/** Up off its tile in a bow, growing to the slot's size with a small swell on the way, as steps for a copy that lies in the slot. */
function path(from: DOMRect, to: DOMRect): Keyframe[] {
	const [x, y, small] = [from.x - to.x, from.y - to.y, from.width / to.width]
	const up = Math.min(70, 24 + Math.hypot(x, y) * 0.09)
	return Array.from({ length: POINTS + 1 }, (_, point) => {
		const t = point / POINTS
		const way = t * t * (3 - 2 * t)
		const size = small + (1 - small) * way + 0.09 * Math.sin(Math.PI * t)
		return { transform: `translate(${x * (1 - way)}px, ${y * (1 - way) - Math.sin(Math.PI * t) * up}px) scale(${size})` }
	})
}

/** Cards that went into the deck behind the drawer. */
let covered: Pick[] = []

/** Before the team changes; call what it returns once it has, and what that returns to end it at once. */
export function beforePick(team: HTMLElement, pick: Pick): () => () => void {
	const tile = pick.tile
	const from = cardIn(tile)?.getBoundingClientRect()
	// What the closed action row was holding down: the tiles after it, and the next list.
	const list = tile?.parentElement
	const under = tile && list ? [...[...list.children].slice([...list.children].indexOf(tile) + 1).filter((one) => one.hasAttribute("data-pick")), ...(list.closest("section")?.nextElementSibling ? [list.closest("section")!.nextElementSibling!] : [])] as HTMLElement[] : []
	const named = () => under.filter((one) => one.isConnected).map((one, place) => [String(place), one] as const)
	const rise = beforeGlide(named())
	const tick = beforeTicks()
	const old = slotAt(team, pick)?.firstElementChild?.cloneNode(true) as HTMLElement | undefined

	return () => {
		const slot = slotAt(team, pick)
		const card = cardIn(slot)
		const to = card?.getBoundingClientRect()
		const at = slot?.getBoundingClientRect()
		const flies = !pick.isCovered && slot && card && from && to && inWindow(from) && inWindow(to)
		// Every look above this line: it writes, and a look after that would lay the page out again in the frame that answers.
		const endRise = rise(named(), { duration: ROWS_MS, start: (run) => { afterAnswer(run) } })
		if (pick.isCovered && slot) covered.push(pick)
		const inside = flies ? (slot.firstElementChild as HTMLElement) : null
		if (inside && old && at) {
			// Over the slot and not in it, where it would lay the whole team out a second time in that frame.
			Object.assign(old.style, { position: "fixed", left: `${at.x}px`, top: `${at.y}px`, width: `${at.width}px`, height: `${at.height}px` })
			old.inert = true
			old.setAttribute("aria-hidden", "true")
			document.body.append(old)
		}
		if (inside) inside.style.opacity = "0"
		const show = () => {
			if (inside) inside.style.opacity = ""
			old?.remove()
		}

		const playing: Array<Animation | undefined> = []
		let flight: Flight | null = null
		let isOver = false
		const callOff = afterAnswer(() => {
			playing.push(...tick())
			if (!flies) {
				if (pick.isCovered) playing.push(pop(cardIn(tile), PRESSED))
				return
			}
			// It is copied as it will look, which is not out of sight.
			flight = fly(card, to, to, { duration: FLIGHT_MS, path: path(from, to) })
			// The copy hangs over the page and not on it.
			addEventListener("scroll", stop, { capture: true, once: true, passive: true })
			void Promise.resolve(flight?.done).then(() => {
				if (isOver) return
				removeEventListener("scroll", stop, true)
				show()
				playing.push(pop(card, SETTLES))
			})
		})
		const stop = () => {
			isOver = true
			callOff()
			endRise()
			flight?.stop()
			show()
			for (const one of playing) one?.cancel()
			removeEventListener("scroll", stop, true)
		}
		return stop
	}
}

/** The drawer is gone: what went in behind it settles. */
export function uncovered(team: HTMLElement): void {
	const picks = covered
	covered = []
	afterAnswer(() => {
		for (const pick of picks) pop(cardIn(slotAt(team, pick)), SETTLES)
	})
}

/** With the drop, while the card in hand is still there: back to `home`, the tile or the slot it was taken from. */
export function refuse(held: HTMLElement, home: HTMLElement): void {
	const card = cardIn(held)
	const there = cardIn(home)
	if (!card || !there) return
	const [from, to] = [card.getBoundingClientRect(), there.getBoundingClientRect()]
	if (!inWindow(to)) return
	// By the next frame React has let go of it. Itself and no copy, whose picture would be a frame late.
	requestAnimationFrame(() => {
		if (card.isConnected) return
		card.inert = true
		card.setAttribute("aria-hidden", "true")
		Object.assign(card.style, {
			position: "fixed", zIndex: "60", margin: "0", pointerEvents: "none", transformOrigin: "0 0",
			left: `${from.x}px`, top: `${from.y}px`, width: `${from.width}px`, height: `${from.height}px`,
		})
		document.body.append(card)
		const back = card.animate(
			[{ transform: "none" }, { transform: `translate(${to.x - from.x}px, ${to.y - from.y}px) scale(${to.width / from.width})` }],
			{ duration: BACK_MS, easing: "cubic-bezier(0.4, 0, 0.7, 1)", fill: "both" }
		)
		// It hangs over the page and not on it.
		const end = () => back.cancel()
		addEventListener("scroll", end, { capture: true, once: true, passive: true })
		back.finished.then(() => pop(there, SHAKES, SHAKE_MS), () => {}).finally(() => {
			card.remove()
			removeEventListener("scroll", end, true)
		})
	})
}
