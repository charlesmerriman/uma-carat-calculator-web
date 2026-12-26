/**
 * WHERE THE PROJECTION STARTS: the one answer to "the numbers the player typed
 * are from when?", for everything that reads the engine (the rows, the income
 * tiles, the forecast chart, the breakdown, the uncap panel, the Lab).
 *
 * With no date set (`balances_at` empty, which is everyone until they set one)
 * it is the clock: the balances are from now, and an old balance drifts down a
 * day's income at a time. With one, it is that instant, and the numbers stay
 * put however long ago it was. Worked example, 10,000 typed on Dec 7 with only
 * the daily login, banner ending Jan 28:
 *
 *   opened on    no date    dated Dec 7
 *   Dec 7        15,170     15,170
 *   Dec 21       13,670     15,170
 *
 * It is not the wall clock, so only what asks about the player's balances
 * belongs here. "Is this banner running right now", a picture's file name and
 * the Timeline ask the clock.
 *
 * Asking twice gives the same answer: `projectionAnchor(stats, anchor.now)` is
 * `anchor`. So a reader handed another reader's `now` (the chart, the breakdown)
 * starts where that one did.
 */

import type { UserStats } from "../types"
import { parseApiDate } from "./dateFormat"
import { startOfUtcDay } from "./utcDates"

export interface ProjectionAnchor {
	/** The instant the balances are from. Filters event rewards: one already paid is in the balance. */
	now: Date
	/** Its UTC midnight. Measures spans, so every estimate on one calendar day is the same. */
	today: Date
	/**
	 * The first instant a Champions Meeting or League of Heroes payout counts
	 * from. Midnight with no date set: a payout from earlier today is counted
	 * until tomorrow, when the clock has moved past it. A set date never moves,
	 * so the same slack would be wrong for good, and it is the exact instant.
	 */
	racesFrom: Date
}

/**
 * The first day that can be picked: the day before Global launched (2025-06-26
 * 22:00 UTC), so a plan can start from nothing with every reward since then ahead.
 */
export const EARLIEST_BALANCE_DAY = "2025-06-25"
const EARLIEST_DAY_START = new Date(`${EARLIEST_BALANCE_DAY}T00:00:00Z`)
const EARLIEST_DAY_END = new Date(`${EARLIEST_BALANCE_DAY}T23:59:59Z`)

/**
 * The date the player set, or null when the balances are from now. A date still
 * ahead (a device clock that was wrong) reads as now, and one before launch as
 * the end of the earliest day. Neither is an error: whatever was saved, the
 * calculator opens.
 */
export function balanceDate(stats: Pick<UserStats, "balances_at"> | null, clock: Date = new Date()): Date | null {
	const at = stats?.balances_at ? parseApiDate(stats.balances_at) : null
	if (!at || at > clock) return null
	return at < EARLIEST_DAY_START ? EARLIEST_DAY_END : at
}

/** `clock` is the live instant; pass it only so two readers agree on it. */
export function projectionAnchor(stats: UserStats | null, clock: Date = new Date()): ProjectionAnchor {
	const set = balanceDate(stats, clock)
	const now = set ?? clock
	const today = startOfUtcDay(now)
	return { now, today, racesFrom: set ?? today }
}

/**
 * Whether a banner was over by the time the balances are from. Its pulls are
 * then already out of them, so its row reads "Passed" and costs nothing.
 */
export const endedBefore = (end: Date, now: Date): boolean => end.getTime() < now.getTime()

/** An instant as the API stores one, to the second. */
const toStoredInstant = (at: Date): string => new Date(Math.floor(at.getTime() / 1000) * 1000).toISOString()

/** What "these balances are from right now" stores. */
export const balancesFromNow = (clock: Date = new Date()): string => toStoredInstant(clock)

/**
 * What picking a day stores: the END of it on the player's own clock, so that
 * day's gifts count as already held (the figure can read slightly low, never
 * high) and formatDate names the day they picked. Today stops at now. Null for
 * a day that can't be picked.
 */
export function balancesFromDay(day: string, clock: Date = new Date()): string | null {
	const start = /^\d{4}-\d{2}-\d{2}$/.test(day) ? parseApiDate(day) : null
	if (!start || day < EARLIEST_BALANCE_DAY || start > clock) return null
	const end = new Date(start.getFullYear(), start.getMonth(), start.getDate(), 23, 59, 59)
	return toStoredInstant(end > clock ? clock : end)
}
