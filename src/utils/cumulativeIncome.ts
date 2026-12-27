/**
 * Cumulative income from the projection anchor (today) to an arbitrary date.
 *
 * THE MODEL
 * ---------
 * Every function here answers one question: "how much of source X has accrued
 * between today and date E?" — as a closed form over the whole span, never as a
 * sum of per-banner windows.
 *
 * That is the whole point of the rewrite. The previous engine chained half-open
 * `(prevEnd, thisEnd]` windows, so every source needed an occurrence counter and
 * every counter had to *tile* — `(a,b] + (b,c] === (a,c]` — or totals drifted
 * with how many banners the user happened to plan. Tiling is a property you have
 * to prove for each counter and can silently lose; a closed form from a fixed
 * anchor has nothing to lose. It is also what the source spreadsheet does, one
 * column per source (`Carat Calculator` cols AN..AV), which is what makes the two
 * comparable at all.
 *
 * Each function names the sheet cell it reproduces. Where we knowingly differ,
 * the comment says so — those are the items the parity harness settles.
 *
 * All arithmetic is UTC (see ./utcDates). `today` is midnight UTC; `now` is the
 * live instant, and the two are NOT interchangeable — the sheet uses `$AG$3`
 * (TODAY) for span measures and `$AG$2` (NOW) for the event filters.
 *
 * Every function takes the constants as its last argument rather than importing
 * them: they are admin-editable and arrive with the API response, so a module
 * import would freeze them at build time.
 */

import type { CalculationConstants } from "../types/constants"
import {
	addUtcDays,
	ceilToTen,
	startOfUtcDay,
	startOfUtcMonth,
	startOfUtcWeek,
	utcDaysBetween,
	utcMonthsBetween,
	utcYearsBetween,
} from "./utcDates"

/**
 * Carats earned per day from daily quests plus the weekly login bonus, as a
 * single BLENDED rate — the sheet's `75 + 150/7` (cell AN42, Global branch).
 *
 * The old engine walked each day and added the bonus on the specific weekdays it
 * fell on, phased off `today`. Same long-run rate (the bonuses total 150 a week
 * either way), but a different figure for any given banner, and it made every
 * estimate depend on which weekday the user happened to open the page. The sheet
 * smears it, so we smear it.
 */
export function blendedDailyRate(k: CalculationConstants): number {
	return k.daily_base_carats + k.weekly_bonus_carats / 7
}

/*
 * THE COUNTS. Each source below is (how many times it pays) x (what one time
 * pays). The "how many" of each is its own exported function, read by the
 * source's sum here AND by Admin mode's trace (utils/incomeWorking.ts), so the
 * trace's "24 days x 96.43" is this file's count, never a second one. Each is
 * 0, never negative, when the span has not started.
 */

/** Whole days from today to `end`: daily quests, the daily carat pack, the login cycles. */
export function spanDays(today: Date, end: Date): number {
	return Math.max(0, utcDaysBetween(today, end))
}

/** Team Trials payouts: complete weeks since this week's Monday (see below). */
export function teamTrialsWeeks(today: Date, end: Date): number {
	return Math.max(0, Math.floor(utcDaysBetween(startOfUtcWeek(today), end) / 7))
}

/** Club rank payouts: complete months since the 1st of this month (see below). */
export function clubRankMonths(today: Date, end: Date): number {
	return Math.max(0, utcMonthsBetween(startOfUtcMonth(today), end))
}

/** Misc earnings days: counted only after the ramp-in (see below). */
export function miscEarningsDays(today: Date, end: Date, k: CalculationConstants): number {
	return Math.max(0, utcDaysBetween(addUtcDays(today, k.misc_earnings_delay_days), end))
}

/** Misc earnings per day: the monthly figure over 30, floored, as the sheet does. */
export function miscEarningsPerDay(custom: number | null | undefined, k: CalculationConstants, countsCareers = false): number {
	return Math.floor(miscEarningsMonthly(custom, k, countsCareers) / 30)
}

export interface LoginAndGiftCounts {
	/** Completed 50-day login campaigns. */
	cycles: number
	valentines: number
	whiteDays: number
}

/** How many login campaigns and each annual gift the span holds (see below). */
export function loginAndGiftCounts(today: Date, end: Date, k: CalculationConstants): LoginAndGiftCounts {
	const days = spanDays(today, end)
	if (days === 0) return { cycles: 0, valentines: 0, whiteDays: 0 }
	// The constants are 1-indexed months, as a human editing the admin page
	// expects; Date.UTC wants 0-indexed.
	const giftTimes = (month: number, day: number): number => {
		let occurrence = new Date(Date.UTC(today.getUTCFullYear(), month, day))
		if (occurrence < startOfUtcDay(today)) {
			occurrence = new Date(Date.UTC(today.getUTCFullYear() + 1, month, day))
		}
		return end < occurrence ? 0 : utcYearsBetween(occurrence, end) + 1
	}
	return {
		cycles: Math.floor(days / k.fifty_day_login_cycle_days),
		valentines: giftTimes(k.valentines_month - 1, k.valentines_day),
		whiteDays: giftTimes(k.white_day_month - 1, k.white_day_day),
	}
}

/** Daily carat pack: days of drip, and completed renewals for the bonus (see below). */
export function dailyCaratPackCounts(today: Date, end: Date, k: CalculationConstants): { days: number; renewals: number } {
	const days = spanDays(today, end)
	return { days, renewals: Math.floor(days / k.daily_carat_pack_cycle_days) }
}

/** Monthly shop bundles: complete months since this month's restock day (see below). */
export function shopMonths(today: Date, end: Date, k: CalculationConstants): number {
	const restockDay = addUtcDays(startOfUtcMonth(today), k.monthly_shop_restock_day - 1)
	return Math.max(0, utcMonthsBetween(restockDay, end))
}

/** Training Pass months: from today or the launch, whichever is later (see below). */
export function trainingPassMonths(today: Date, end: Date, k: CalculationConstants): number {
	const launch = trainingPassLaunch(k)
	if (end <= launch) return 0
	return Math.max(0, utcMonthsBetween(today > launch ? today : launch, end))
}

/**
 * The day the n-th complete month after `from` ends: the day utcMonthsBetween
 * starts counting it. A month too short for the day of the month ends on the
 * 1st of the next (Jan 31 + 1 month is Mar 1), because that is when
 * `DATEDIF(..., "M")` first says 1.
 */
function monthsAfter(from: Date, months: number): Date {
	const year = from.getUTCFullYear()
	const month = from.getUTCMonth() + months
	const day = from.getUTCDate()
	const daysInMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate()
	return new Date(day > daysInMonth ? Date.UTC(year, month + 1, 1) : Date.UTC(year, month, day))
}

const payoutDates = (from: Date, months: number): Date[] =>
	Array.from({ length: months }, (_, index) => monthsAfter(from, index + 1))

/**
 * The restocks shopMonths counts, as days, for a stock whose size changes over
 * time (utils/hintBooks). As many as shopMonths says, always: the count is its.
 */
export function shopPayoutDates(today: Date, end: Date, k: CalculationConstants): Date[] {
	const restockDay = addUtcDays(startOfUtcMonth(today), k.monthly_shop_restock_day - 1)
	return payoutDates(restockDay, shopMonths(today, end, k))
}

/** The payouts trainingPassMonths counts, as days: each is the day that month's pass ends. */
export function trainingPassPayoutDates(today: Date, end: Date, k: CalculationConstants): Date[] {
	const launch = trainingPassLaunch(k)
	return payoutDates(today > launch ? today : launch, trainingPassMonths(today, end, k))
}

/** What one month of the Training Pass pays (see below). */
export function trainingPassMonthly(hasPaidPass: boolean, k: CalculationConstants): TrainingPassIncome {
	return {
		freeCarats: hasPaidPass ? k.training_pass_monthly_free_carats : k.monthly_base_reward,
		paidCarats: hasPaidPass ? k.training_pass_monthly_paid_carats : 0,
		umaTickets: k.training_pass_free_uma_tickets + (hasPaidPass ? k.training_pass_paid_bonus_uma_tickets : 0),
		supportTickets: k.training_pass_free_support_tickets + (hasPaidPass ? k.training_pass_paid_bonus_support_tickets : 0),
		ssrShards: hasPaidPass ? k.training_pass_paid_ssr_shards : 0,
	}
}

/**
 * The configured Training Pass launch date as a UTC midnight instant.
 *
 * The API sends a plain `YYYY-MM-DD` calendar day. Parsing that with `new Date()`
 * would be UTC midnight anyway, but going through Date.UTC explicitly keeps this
 * correct if the field ever gains a time component.
 */
function trainingPassLaunch(k: CalculationConstants): Date {
	const [year, month, day] = k.training_pass_start_date.split("-").map(Number)
	return new Date(Date.UTC(year, month - 1, day))
}

/**
 * Daily quests + weekly login — sheet `AN42`:
 *   `CEILING(DATEDIF(today, E, "D") * (75 + 150/7), 10)`
 *
 * The CEILING is applied to the CUMULATIVE total, not per day, so it can only
 * ever add up to 9 carats to the whole projection rather than compounding.
 */
export function cumulativeDailyCarats(
	today: Date,
	end: Date,
	k: CalculationConstants
): number {
	const days = spanDays(today, end)
	if (days === 0) return 0
	return ceilToTen(days * blendedDailyRate(k))
}

/**
 * Team Trials — sheet `AO42`:
 *   `INT((E - (today - WEEKDAY(today, 2) + 1)) / 7) * rate`
 *
 * Complete weeks since the Monday of the CURRENT week, so a payout is credited
 * once the week containing it has fully elapsed. Measured from that Monday
 * rather than from today, which is why a banner a few days out can already
 * carry a payout.
 *
 * The rate comes from the user's rank row, not the constants — it is per-user.
 */
export function cumulativeTeamTrialsCarats(
	today: Date,
	end: Date,
	incomePerWeek: number
): number {
	const weeks = teamTrialsWeeks(today, end)
	return weeks > 0 ? weeks * incomePerWeek : 0
}

/**
 * Club Rank — sheet `AP42`:
 *   `DATEDIF(EOMONTH(today, -1) + 1, E, "M") * rate`
 *
 * Complete months since the 1st of the current month. Note this is NOT the old
 * "1st-of-month boundaries crossed" count: DATEDIF only completes a month when
 * the day-of-month comes round again, so measuring from the 1st is what makes
 * the two agree.
 */
export function cumulativeClubRankCarats(
	today: Date,
	end: Date,
	incomePerMonth: number
): number {
	const months = clubRankMonths(today, end)
	return months > 0 ? months * incomePerMonth : 0
}

/**
 * Misc earnings — sheet `AV42`:
 *   `DATEDIF(today + 30, E, "D") * INT(Timeline!$AW$1 / 30)`
 *
 * A flat daily approximation of gifts / career rewards, gated behind the user's
 * toggle, and only after a ramp-in counted from today. The ramp-in start is an
 * ABSOLUTE instant, which is what stops a densely-planned timeline from
 * restarting it at every banner.
 *
 * Note the daily figure is derived from a MONTHLY constant, floored — matching
 * the sheet, which stores the monthly total and divides.
 *
 * `custom` is the player's own monthly figure (custom_misc_earnings_monthly).
 * Optional, and absent or null means the site's estimate, the same shape as the
 * shop ticket counts. It replaces only the amount: the ramp-in still applies,
 * because the player's typed balance already holds what they earned lately.
 *
 * `countsCareers`: see miscEarningsEstimate.
 */
export function cumulativeMiscEarningsCarats(
	today: Date,
	end: Date,
	k: CalculationConstants,
	custom?: number | null,
	countsCareers = false
): number {
	const days = miscEarningsDays(today, end, k)
	if (days === 0) return 0
	return days * miscEarningsPerDay(custom, k, countsCareers)
}

/**
 * The site's own monthly estimate. Some of it is careers, so for a player whose
 * careers are counted by themselves (careerSettings, utils/careerExpenses) that
 * share comes off, or the same carats would be counted twice.
 */
export function miscEarningsEstimate(k: CalculationConstants, countsCareers = false): number {
	return countsCareers
		? Math.max(0, k.misc_earnings_monthly - k.misc_earnings_career_share_monthly)
		: k.misc_earnings_monthly
}

/**
 * The monthly misc earnings figure the projection uses: the player's own when
 * they set one, otherwise the admin-editable estimate. Everything that shows or
 * spends this number reads it here, so the settings blurb and the projection
 * can't disagree. Floored at 0 for a negative that slipped past the server.
 * The careers share only ever comes off the estimate: a typed figure is theirs.
 */
export function miscEarningsMonthly(
	custom: number | null | undefined,
	k: CalculationConstants,
	countsCareers = false
): number {
	return custom === null || custom === undefined
		? miscEarningsEstimate(k, countsCareers)
		: Math.max(0, custom)
}

/**
 * 50-day login campaign plus the two annual gifts — sheet `AU42`:
 *   `INT(DATEDIF(today, E, "D") / 50) * 150
 *    + (DATEDIF(date_v, E, "Y") + 1) * 500
 *    + (DATEDIF(date_w, E, "Y") + 1) * 500`
 *
 * where `date_v` / `date_w` are this year's February 14 and March 14, rolled
 * forward a year if already past. The `+ 1` is what credits the upcoming
 * occurrence: DATEDIF gives 0 complete years until the *following* one, so a
 * banner ending after the next Valentine's still counts it once.
 *
 * The gifts are universal (no toggle), as is the login campaign.
 */
export function cumulativeLoginAndGiftCarats(
	today: Date,
	end: Date,
	k: CalculationConstants
): number {
	const { cycles, valentines, whiteDays } = loginAndGiftCounts(today, end, k)
	return (
		cycles * k.fifty_day_login_carats +
		valentines * k.valentines_carats +
		whiteDays * k.white_day_carats
	)
}

export interface DailyCaratPackIncome {
	/** The daily drip — ordinary earned currency. */
	freeCarats: number
	/** The repurchase bonus — bought, so it can fund discounted pulls. */
	paidCarats: number
}

/**
 * Daily Carat Pack — sheet `AR42` (drip) and `AZ42` (repurchase bonus):
 *   `DATEDIF(MAX(today, packStart), E, "D") * 50`
 *   `INT(DATEDIF(packStart, E, "D") / 30) * 500`
 *
 * The sheet takes `packStart` from a user-entered cell (`$AL$356`). We anchor to
 * today instead, which is what that cell reduces to when left blank — its
 * default. Day 0 never pays the bonus: the pack the user holds right now is
 * assumed already counted in the paid balance they entered.
 */
export function cumulativeDailyCaratPack(
	today: Date,
	end: Date,
	k: CalculationConstants
): DailyCaratPackIncome {
	const { days, renewals } = dailyCaratPackCounts(today, end, k)
	if (days === 0) return { freeCarats: 0, paidCarats: 0 }
	return {
		freeCarats: days * k.daily_carat_pack_per_day,
		paidCarats: renewals * k.daily_carat_pack_paid_carats,
	}
}

export interface MonthlyShopTickets {
	umaTickets: number
	supportTickets: number
}

/**
 * How many of each ticket the player buys from the shop each month
 * (UserStats.shop_*_tickets_bought). null / undefined means "the default".
 */
export interface ShopTicketsBought {
	uma?: number | null
	support?: number | null
}

/**
 * One month's purchase of one ticket kind.
 *
 * Two different numbers bound it, and they are not interchangeable:
 *   - `defaultCount` is what an untouched account is assumed to buy (4, the
 *     sheet's figure). It is the answer when `bought` is null.
 *   - `max` is the most the shop sells (9). It only caps a count the player
 *     set themselves.
 *
 * The clamp lives HERE, at the read, because the server stores the count
 * unchecked against the cap on purpose (see GameStats on the backend): if an
 * editor lowers the cap, a stored 9 has to start reading as the new cap, not
 * keep paying out tickets the shop no longer sells.
 */
export function shopTicketsPerMonth(
	bought: number | null | undefined,
	defaultCount: number,
	max: number
): number {
	const wanted = bought === null || bought === undefined ? defaultCount : bought
	return Math.min(Math.max(0, wanted), max)
}

/**
 * Monthly shop bundle — sheet `BG42`:
 *   `DATEDIF(EOMONTH(today, -1) + 2, E, "M") * quantity`
 *
 * Bought with an untracked currency, so it costs no carats. Measured from the
 * restock day of the current month rather than the 1st — a banner ending on the
 * 1st would otherwise be credited a bundle the player can't buy yet. Off by
 * default.
 *
 * `bought` replaces the default purchase with what the player actually buys
 * each month. Optional, and absent means the default, so the sheet's figure is
 * what comes back unless someone has set their own count.
 */
export function cumulativeMonthlyShopTickets(
	today: Date,
	end: Date,
	k: CalculationConstants,
	bought: ShopTicketsBought = {}
): MonthlyShopTickets {
	const months = shopMonths(today, end, k)
	if (months === 0) return { umaTickets: 0, supportTickets: 0 }
	return {
		umaTickets:
			months *
			shopTicketsPerMonth(
				bought.uma,
				k.monthly_shop_uma_tickets,
				k.monthly_shop_uma_tickets_max
			),
		supportTickets:
			months *
			shopTicketsPerMonth(
				bought.support,
				k.monthly_shop_support_tickets,
				k.monthly_shop_support_tickets_max
			),
	}
}

export interface TrainingPassIncome {
	freeCarats: number
	paidCarats: number
	umaTickets: number
	supportTickets: number
	/** SSR uncap shards. Paid tier only — see the note on the carats/tickets split. */
	ssrShards: number
}

/**
 * Training Pass — sheet `AQ42` (free carats), `BA42` (paid carats), `BH42`
 * (tickets):
 *   `INT(DATEDIF(MAX(today, launch), E, "M")) * IF(paid, 1350 + 500, 500)`
 *   `INT(DATEDIF(MAX(today, launch), E, "M")) * IF(paid, 350, 0)`
 *   `INT(DATEDIF(MAX(today, launch), E, "M") * IF(paid, 4, 2))`
 *
 * The feature does not exist before its launch date, so the span is clamped
 * there and a banner ending sooner earns nothing.
 *
 * All three use ONE month count. The old engine used two different clocks — the
 * 24th for the paid tier's carats and tickets, the 1st for the free tier's
 * carats — so a free-tier account drew carats and tickets on different days.
 * The sheet does not make that distinction, and full parity follows the sheet.
 *
 * Carats are either/or (the paid reward replaces the free tier's) while tickets
 * are base + bonus (the paid pass stacks). The paid tier's total is split across
 * both balances because part of it is purchased currency.
 *
 * SSR shards are a third shape again: paid tier ONLY, with no free-tier amount
 * to stack on. They ride the same month count as everything else here, so the
 * pass never pays a shard on a different clock from its carats. The sheet does
 * not model pass shards at all, so that one has no cell reference above and a
 * parity audit will show it as ours alone rather than as a discrepancy.
 */
export function cumulativeTrainingPassIncome(
	today: Date,
	end: Date,
	hasPaidPass: boolean,
	k: CalculationConstants
): TrainingPassIncome {
	const empty = {
		freeCarats: 0,
		paidCarats: 0,
		umaTickets: 0,
		supportTickets: 0,
		ssrShards: 0,
	}
	const months = trainingPassMonths(today, end, k)
	if (months === 0) return empty

	const each = trainingPassMonthly(hasPaidPass, k)
	return {
		freeCarats: months * each.freeCarats,
		paidCarats: months * each.paidCarats,
		umaTickets: months * each.umaTickets,
		supportTickets: months * each.supportTickets,
		ssrShards: months * each.ssrShards,
	}
}
