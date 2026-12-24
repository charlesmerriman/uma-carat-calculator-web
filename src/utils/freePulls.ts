import { addUtcDays, startOfUtcDay, utcDaysBetween } from "./utcDates"

/**
 * How a banner's free pulls are handed out, and what is left of them and of the
 * daily paid pulls at a given moment.
 *
 * The site stores one total per banner and no rate, so the rate is a rule (the
 * team's, 2026-12-22): a banner with 20 or more hands out 10 a day, one with
 * fewer hands out 1 a day. The first batch comes with the banner, each later
 * one at the daily reset, 15:00 UTC.
 *
 * Worked example: 120 free, opening Dec 1 22:00 UTC, closing Dec 25 21:59.
 *
 *   When            Batches  Handed out  Free left  Daily paid left
 *   Dec 1,  22:00      1         10         110           24
 *   Dec 8,  14:00      7         70          50           18
 *   Dec 8,  17:00      8         80          40           17
 *   Dec 12, 15:00     12        120           0           13
 *
 * Both "left" figures count what was already handed out as used, today's
 * included. Everything is UTC.
 */

/** The game's daily reset. `reward_schedule.py` (DAILY_RESET_HOUR) is the API's copy. */
const RESET_HOUR_UTC = 15
const MS_PER_HOUR = 3_600_000
/** The smallest total that is handed out as daily ten-pulls. */
const TEN_PULL_TOTAL = 20

/** The banner's window, as `BannerTimeline` spells it. */
export interface PullWindow {
	start_date: string
	end_date: string
}

/**
 * Slide the clock back by the reset hour, so a "game day" turns at midnight
 * and plain calendar arithmetic is right: Dec 8 14:59 becomes Dec 7.
 */
const toResetClock = (date: Date): Date =>
	new Date(date.getTime() - RESET_HOUR_UTC * MS_PER_HOUR)

/** Daily resets after `from`, up to and including `to`. */
function resetsBetween(from: Date, to: Date): number {
	return Math.max(0, utcDaysBetween(toResetClock(from), toResetClock(to)))
}

/** How many free pulls come at a time: the hand-out rule above, and what the free pulls box steps by. */
export const freePullsPerDay = (total: number): number => (total >= TEN_PULL_TOTAL ? 10 : 1)

/** The banner's free pulls still to come at `now`, with today's counted as used. */
export function freePullsLeftAt(total: number, window: PullWindow, now: Date): number {
	const start = new Date(window.start_date)
	if (now.getTime() < start.getTime()) return total
	const batches = 1 + resetsBetween(start, now)
	return Math.max(0, total - batches * freePullsPerDay(total))
}

/** The daily paid pulls still to come at `now`, with today's counted as used. */
export function dailyPullsLeftAt(window: PullWindow, now: Date): number {
	return resetsBetween(now, new Date(window.end_date))
}

/**
 * When the last free pulls are handed out, never after the banner closes: the
 * 120 above are complete on Dec 12 at 15:00.
 */
export function lastFreePullsAt(total: number, window: PullWindow): Date {
	const start = new Date(window.start_date)
	const end = new Date(window.end_date)
	const resetsNeeded = Math.ceil(total / freePullsPerDay(total)) - 1
	if (resetsNeeded <= 0) return start
	const last = addUtcDays(startOfUtcDay(toResetClock(start)), resetsNeeded)
	last.setUTCHours(RESET_HOUR_UTC)
	return last.getTime() < end.getTime() ? last : end
}
