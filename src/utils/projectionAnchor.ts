/**
 * WHERE THE PROJECTION STARTS: the one answer to "the numbers the player typed
 * are from when?", for everything that reads the engine (the rows, the income
 * tiles, the forecast chart, the breakdown, the uncap panel, the Lab).
 *
 * It is not the wall clock. The two are the same instant today, but only the
 * things that ask about the player's balances belong here. "Is this banner
 * running right now", a picture's file name and the Timeline ask the clock.
 *
 * Asking twice gives the same answer: `projectionAnchor(stats, anchor.now)` is
 * `anchor`. So a reader handed another reader's `now` (the chart, the breakdown)
 * starts where that one did.
 */

import type { UserStats } from "../types"
import { startOfUtcDay } from "./utcDates"

export interface ProjectionAnchor {
	/** The instant the balances are from. Filters event rewards: one already paid is in the balance. */
	now: Date
	/** Its UTC midnight. Measures spans, so every estimate on one calendar day is the same. */
	today: Date
	/** The first instant a Champions Meeting or League of Heroes payout counts from. */
	racesFrom: Date
}

/** `clock` is the live instant; pass it only so two readers agree on it. */
export function projectionAnchor(_stats: UserStats | null, clock: Date = new Date()): ProjectionAnchor {
	const today = startOfUtcDay(clock)
	return { now: clock, today, racesFrom: today }
}
