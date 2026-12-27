/**
 * The row options: the per-row overrides in the panel under a planner row,
 * beside its note. Every read goes through here, the way `number_of_pulls`
 * goes through plannedPulls(), so "absent means the old behaviour" is decided
 * once instead of at every call site.
 *
 * Each option's unset value is exactly what every row did before it existed,
 * which is what let them ship without moving anyone's numbers.
 */

import type { CountTo, PaidCaratUse, UserPlannedBanner, UserStats } from "../types/user"
import {
	MAX_COPIES,
	PULLS_PER_PITY_COPY,
	calculateSuccessProbability,
} from "./probabilityCalculations"

const PAID_CARAT_USES: readonly PaidCaratUse[] = ["none", "discount", "all"]

export function isPaidCaratUse(value: unknown): value is PaidCaratUse {
	return PAID_CARAT_USES.includes(value as PaidCaratUse)
}

export function isCountTo(value: unknown): value is CountTo {
	return value === "start" || value === "free_pulls"
}

/** What applyPullStrategy needs to know about one row's spending. */
export interface RowSpendSettings {
	spendTickets: boolean
	/** At most this many matching tickets; Infinity = as many as the pulls need. */
	ticketLimit: number
	discountedPaidPulls: boolean
	/** At most this many daily paid pulls; Infinity = one for each day of the banner. */
	dailyPullLimit: number
	fullPricePaidPulls: boolean
}

/**
 * The global switches with this row's overrides laid on top.
 *
 * Tickets: a number on the row WINS over the global "spend tickets" switch
 * (owner's call, 2026-10-16). The switch is the default for rows left on
 * automatic; a number typed on one row is an explicit choice about that row.
 * So a row set to 5 spends up to 5 even with the switch off, and a row set to
 * 0 holds every ticket back with the switch on.
 *
 * Paid carats: the row's choice replaces BOTH paid toggles, so "discount only"
 * means discount on and full price off whatever the projection settings say.
 *
 * Daily paid pulls: a number on the row wins over the global "Discounted Paid
 * Pulls" switch, exactly as a ticket number wins over the ticket switch. It
 * does not win over the row's OWN paid choice: "Don't use paid" beside a number
 * still buys nothing, because both were set on this row and "don't" is the
 * plainer answer (the panel greys the number out).
 */
export function rowSpendSettings(
	row: Pick<UserPlannedBanner, "tickets_to_use" | "paid_carat_use" | "daily_pulls_to_use">,
	stats: Pick<UserStats, "spend_tickets_on_banners" | "discounted_paid_pulls" | "full_price_paid_pulls">
): RowSpendSettings {
	const limit = rowTicketLimit(row)
	const paid = isPaidCaratUse(row.paid_carat_use) ? row.paid_carat_use : null
	const dailyLimit = rowDailyPullLimit(row)
	return {
		// `!== false`: during a deploy the API may not send the switch yet, and
		// a missing switch has to mean "spend them", as it did before it existed.
		spendTickets: limit !== null ? true : stats.spend_tickets_on_banners !== false,
		ticketLimit: limit ?? Infinity,
		discountedPaidPulls:
			paid !== null ? paid !== "none" : dailyLimit !== null ? true : stats.discounted_paid_pulls,
		dailyPullLimit: dailyLimit ?? Infinity,
		fullPricePaidPulls: paid === null ? stats.full_price_paid_pulls : paid === "all",
	}
}

/** The most the API stores in any of these counts (MAX_ROW_COUNT in its user_planned_banner.py). */
export const MAX_ROW_COUNT = 9999

/** A whole count of 0 or more, or null for anything else: "not set". 0 is a real answer. */
function countOrNull(value: number | null | undefined): number | null {
	return Number.isInteger(value) && (value as number) >= 0 ? (value as number) : null
}

/** The row's ticket ceiling, or null for automatic. */
export function rowTicketLimit(row: Pick<UserPlannedBanner, "tickets_to_use">): number | null {
	return countOrNull(row.tickets_to_use)
}

/** The row's own ceiling on daily paid pulls, or null for one a day. */
export function rowDailyPullLimit(row: Pick<UserPlannedBanner, "daily_pulls_to_use">): number | null {
	return countOrNull(row.daily_pulls_to_use)
}

/**
 * The banner's free pulls the player still has, or null when they never said,
 * which means all of them. What a row actually SPENDS is getFreePulls() in
 * bannerHelpers, which also holds this to the banner's own number.
 */
export function rowFreePullsLeft(row: Pick<UserPlannedBanner, "free_pulls_left">): number | null {
	return countOrNull(row.free_pulls_left)
}

/**
 * What the row is counted to, or null for the banner's end. "free_pulls" on a
 * banner that has none (a step-up never does, and an editor can take an
 * ordinary one's away) reads as the end: there is no such date to count to.
 */
export function rowCountTo(
	row: Pick<UserPlannedBanner, "count_to" | "banner_uma" | "banner_support">
): CountTo | null {
	if (!isCountTo(row.count_to)) return null
	const freePulls = (row.banner_uma ?? row.banner_support)?.free_pulls ?? 0
	return row.count_to === "free_pulls" && freePulls <= 0 ? null : row.count_to
}

/** Whether the row stays out of the spend. */
export function isExcludedFromProjection(
	row: Pick<UserPlannedBanner, "excluded_from_projection">
): boolean {
	return row.excluded_from_projection === true
}

/** Pulls already made on the banner, as a whole non-negative count. */
export function pullsAlreadyMade(row: Pick<UserPlannedBanner, "pulls_already_made">): number {
	const value = row.pulls_already_made
	return Number.isInteger(value) && (value as number) > 0 ? (value as number) : 0
}

/**
 * The row after "Pulled so far" changes to `made`: # Pulls moves the other way,
 * so what the player means to pull in all still stands.
 *
 *   600 in all:   350 so far + 250 planned  ->  380 so far + 220 planned
 *   past it:      650 so far + 0 planned, and the total is now 650
 *
 * `total` is made + planned from when the player ENTERED the field, never from
 * the row as it is now: on the way from 350 to 380 the box reads 3, 38 or a
 * mistyped 3800, and 3800 leaves 0 planned, from which 600 can't be worked out
 * again.
 */
export function withPulledSoFar(
	total: number,
	made: number
): { pulls_already_made: number; number_of_pulls: number } {
	return { pulls_already_made: made, number_of_pulls: Math.max(0, total - made) }
}

/**
 * Whether any option is set, so the panel's button can look "inked in" and a
 * row with an override can be spotted down the sheet without opening it.
 */
export function hasRowOptions(row: UserPlannedBanner): boolean {
	return (
		rowTicketLimit(row) !== null ||
		isPaidCaratUse(row.paid_carat_use) ||
		pullsAlreadyMade(row) > 0 ||
		rowFreePullsLeft(row) !== null ||
		rowDailyPullLimit(row) !== null ||
		rowCountTo(row) !== null ||
		isExcludedFromProjection(row)
	)
}

/**
 * Planned pulls that take the banner's exchange counter to its NEXT 200,
 * counting the pulls already made: 120 made needs 80 more for the first
 * exchange; 0 made and 250 planned needs 400 for the next one after the
 * first. Always more than `planned` when `planned` is already on a threshold,
 * because the button that calls this means "one more exchange".
 */
export function pullsToNextExchange(alreadyMade: number, planned: number): number {
	const counter = alreadyMade + planned
	const next = (Math.floor(counter / PULLS_PER_PITY_COPY) + 1) * PULLS_PER_PITY_COPY
	return next - alreadyMade
}

/**
 * The fewest planned pulls that give at least `chance` (0..1) of finishing
 * with `copies` copies of one card at `rate` per pull: the "pull to 90%"
 * button. The same odds the strip shows, so the button can never suggest a
 * count whose strip disagrees with it.
 *
 * `guaranteed` covers the copies already certain without pulling (the row's
 * funded reserved copies). Never searches past the count where exchanges
 * alone guarantee the copies, because every pull past it is a certainty
 * already: a 0.15% card still reaches MLB at its fifth exchange.
 */
export function pullsForChance({
	copies,
	chance,
	rate,
	alreadyMade = 0,
	guaranteed = 0,
}: {
	copies: number
	chance: number
	rate: number
	alreadyMade?: number
	guaranteed?: number
}): number {
	const needed = Math.min(Math.max(1, Math.floor(copies)), MAX_COPIES) - Math.max(0, guaranteed)
	if (needed <= 0) return 0
	const target = Math.min(Math.max(chance, 0), 1) * 100
	const ceiling = pullsToExchanges(alreadyMade, needed)
	// Binary search: the chance only ever grows with pulls (more pulls, more
	// exchanges, more rolls), so the first count to reach the target is the
	// answer. ~10 evaluations instead of up to a thousand.
	let low = 0
	let high = ceiling
	while (low < high) {
		const mid = Math.floor((low + high) / 2)
		const reached =
			calculateSuccessProbability(mid, needed, rate, alreadyMade) >= target - 1e-9
		if (reached) high = mid
		else low = mid + 1
	}
	return low
}

/**
 * "Half by pull 93": the pull by which at least half the players have a first
 * copy of a card. Pull 93 at 0.75%, and never past the exchange at 200.
 *
 * It counts from the banner's first pull, so it has no answer (null) once
 * pulls have been made there or a copy is in hand, owned or reserved.
 */
export function halfByPull({ rate, alreadyMade, copiesInHand }: {
	rate: number
	alreadyMade: number
	copiesInHand: number
}): number | null {
	if (alreadyMade > 0 || copiesInHand > 0) return null
	return pullsForChance({ copies: 1, chance: 0.5, rate })
}

/** Planned pulls after which the exchanges alone hand over `exchanges` copies. */
function pullsToExchanges(alreadyMade: number, exchanges: number): number {
	// Exchanges already earned count (pityExchanges), so the counter's own total
	// is what has to get there, and it may be there already.
	return Math.max(0, exchanges * PULLS_PER_PITY_COPY - alreadyMade)
}
