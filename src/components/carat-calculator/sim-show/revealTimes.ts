import { isHeld, type PullTier } from "./pullTiers"

/**
 * WHEN EVERYTHING IN A REVEAL HAPPENS, in ms from the press. Pure, so the length
 * of a show is a number a test can hold (simulatorShow.test.tsx). PullStage hands
 * these to simShow.css as delays and to the canvas as start times, and useShow
 * gets `end`.
 *
 * The cards turn in one quick wave, left to right. A top card is passed over: it
 * stays face down with its light leaking out, and the stage goes dark. Once the
 * wave is through, the top cards turn. The player's own card is last and leaves
 * its place for a moment of its own (Ceremony).
 *
 *     ten pulls, no SSR           about 0.9 s
 *     one other SSR among them    about 1.5 s
 *     the player's own card       about 3 s, once in 133 pulls on a 0.75% card
 *
 * ONE FLASH A REVEAL, on the first top card to turn, and one a ceremony, more
 * than a second later: never near three in a second.
 */

/** A card turning over, edge to edge. simShow.css has the same figure (--sim-turn). */
export const TURN_MS = 280
const WAVE_FROM_MS = 180
const WAVE_STEP_MS = 45
/** The longest a whole wave's starts are spread, however many cards it has. */
const WAVE_MS = 420
/** The least time a held card is seen held. */
const HOLD_MS = 440
/** Top cards that turn one after the other, and the longest that may take. */
const TOP_STEP_MS = 300
const TOPS_MS = 450
/** A beat to see a top card before the next thing. */
const SETTLE_MS = 300
export const CEREMONY_MS = 1750
/** Where in a ceremony the card lands face up: the flash, the rosette and the name. */
export const CEREMONY_LANDS_MS = 820
/** The run's every pull, sweeping over the stage before a "Pull all" shows what it gave. */
export const WALL_MS = 620

export interface Ceremony {
	/** The first of its card's places: it leaves from there and goes back. */
	slot: number
	at: number
}

export interface Reveal {
	/** When each place's card turns, or null where it already lies face up. */
	turns: (number | null)[]
	/** When a held card's light starts to show, null on the rest. */
	tells: (number | null)[]
	/** The stage's lights going down, and coming back. Null when nothing is held. */
	lights: { down: number; up: number } | null
	/** The one place whose turn has the flash. */
	flash: number | null
	ceremonies: Ceremony[]
	end: number
}

/**
 * @param tiers each place in order, null for a card already face up
 * @param keys which card each place holds, so two copies of the player's own share one ceremony
 * @param from when the wave may start: after the wall on a "Pull all"
 */
export function revealTimes(tiers: (PullTier | null)[], keys: (string | number)[], from = 0): Reveal {
	const turns: (number | null)[] = tiers.map(() => null)
	const tells: (number | null)[] = tiers.map(() => null)
	const places = tiers.flatMap((tier, slot) => (tier === null ? [] : [slot]))
	const step = Math.min(WAVE_STEP_MS, WAVE_MS / Math.max(places.length, 1))
	let at = from + WAVE_FROM_MS
	let down: number | null = null
	for (const slot of places) {
		if (isHeld(tiers[slot])) {
			tells[slot] = at
			down ??= at
		} else {
			turns[slot] = at
		}
		at += step
	}
	at += TURN_MS - step
	if (down === null) return { turns, tells, lights: null, flash: null, ceremonies: [], end: at + 60 }

	at = Math.max(at, down + HOLD_MS)
	const tops = places.filter((slot) => tiers[slot] === "top")
	const topStep = Math.min(TOP_STEP_MS, TOPS_MS / Math.max(tops.length, 1))
	tops.forEach((slot, index) => { turns[slot] = at + index * topStep })
	if (tops.length > 0) at += (tops.length - 1) * topStep + TURN_MS + SETTLE_MS

	const ceremonies: Ceremony[] = []
	const own = places.filter((slot) => tiers[slot] === "yours")
	for (const slot of own) {
		const same = own.find((other) => keys[other] === keys[slot])
		if (same === slot) {
			ceremonies.push({ slot, at })
			at += CEREMONY_MS
		}
	}
	// Its place is filled again as the ceremony's card gets back to it.
	for (const slot of own) {
		const ceremony = ceremonies.find((one) => keys[one.slot] === keys[slot])
		turns[slot] = (ceremony?.at ?? at) + CEREMONY_MS - TURN_MS
	}
	return { turns, tells, lights: { down, up: at }, flash: tops[0] ?? null, ceremonies, end: at + 220 }
}
