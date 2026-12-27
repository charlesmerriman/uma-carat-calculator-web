/**
 * The working behind each RECURRING income part, for Admin mode's trace card
 * ("where a number comes from", notes/admin-mode-plan.md PR 16 and its
 * follow-up of 2026-12-01): "24 days x 96.43 carats, rounded up to the next
 * 10" beside the 2,320 the engine projects.
 *
 * NO SECOND CALCULATION. Every count here is the engine's own count function
 * (utils/cumulativeIncome.ts: spanDays, teamTrialsWeeks, ...) and every rate
 * the constant or rank amount the engine multiplies by. And a working is shown
 * only when its terms add up EXACTLY to the engine's part (`addsUp`, applied in
 * incomeProjection.ts), so the card can never show a sum that disagrees with
 * the row: if the engine ever changes a formula and this file is not changed
 * with it, the working disappears rather than lies.
 */

import type { CalculationConstants } from "../types/constants"
import {
	blendedDailyRate,
	clubRankMonths,
	dailyCaratPackCounts,
	loginAndGiftCounts,
	miscEarningsDays,
	miscEarningsPerDay,
	shopMonths,
	shopTicketsPerMonth,
	spanDays,
	teamTrialsWeeks,
	trainingPassMonthly,
	trainingPassMonths,
} from "./cumulativeIncome"
import { careerDayName, wholeCarats, type CareerStretch } from "./careerExpenses"
import { ceilToTen } from "./utcDates"

/** The balances a part pays into, as `IncomePart` names them. */
export type IncomeCurrency = "freeCarats" | "paidCarats" | "umaTickets" | "supportTickets" | "ssrShards"

/** One "count x amount" of a part. */
export interface IncomeTerm {
	count: number
	/** What one time is, singular and plural: ["day", "days"]. */
	unit: [string, string]
	/** What one time pays. Negative on a day whose careers cost more than they win. */
	each: number
	/** This term's own product is rounded to whole carats before it is added (utils/careerExpenses.ts `wholeCarats`). */
	rounded?: boolean
	pays: IncomeCurrency
}

export interface IncomeWorking {
	terms: IncomeTerm[]
	/** The daily carats' sum is rounded up to the next 10 (the sheet's CEILING). */
	roundedUpToTen?: boolean
	/** One plain line on where a count or rate comes from. */
	note?: string
}

/** What `recurringWorking` needs beyond the dates and constants: the account's own settings. */
export interface WorkingSettings {
	teamTrialsPerWeek: number
	clubRankPerMonth: number
	dailyCaratPack: boolean
	trainingPass: boolean
	monthlyShopTickets: boolean
	shopUmaTickets?: number | null
	shopSupportTickets?: number | null
	miscEarnings: boolean
	customMiscEarningsMonthly?: number | null
	/** The engine's own kinds of day and their counts. Empty with Careers off. */
	careerStretches?: CareerStretch[]
}

const DAYS: [string, string] = ["day", "days"]
const MONTHS: [string, string] = ["month", "months"]

/** Each recurring part's working, keyed as `IncomePart.key`. A part switched off has none. */
export function recurringWorking(
	today: Date,
	end: Date,
	k: CalculationConstants,
	settings: WorkingSettings
): Record<string, IncomeWorking> {
	const out: Record<string, IncomeWorking> = {
		daily: {
			terms: [{ count: spanDays(today, end), unit: DAYS, each: blendedDailyRate(k), pays: "freeCarats" }],
			roundedUpToTen: true,
			note: `${k.daily_base_carats} a day plus ${k.weekly_bonus_carats} a week, spread over 7 days`,
		},
		team_trials: {
			terms: [{ count: teamTrialsWeeks(today, end), unit: ["week", "weeks"], each: settings.teamTrialsPerWeek, pays: "freeCarats" }],
			note: "Full weeks counted from this week's Monday",
		},
		club_rank: {
			terms: [{ count: clubRankMonths(today, end), unit: MONTHS, each: settings.clubRankPerMonth, pays: "freeCarats" }],
			note: "Full months counted from the 1st of this month",
		},
	}

	const gifts = loginAndGiftCounts(today, end, k)
	out.login_and_gifts = {
		terms: [
			{ count: gifts.cycles, unit: [`login campaign of ${k.fifty_day_login_cycle_days} days`, `login campaigns of ${k.fifty_day_login_cycle_days} days`], each: k.fifty_day_login_carats, pays: "freeCarats" },
			{ count: gifts.valentines, unit: ["Valentine's Day gift", "Valentine's Day gifts"], each: k.valentines_carats, pays: "freeCarats" },
			{ count: gifts.whiteDays, unit: ["White Day gift", "White Day gifts"], each: k.white_day_carats, pays: "freeCarats" },
		],
	}

	if (settings.miscEarnings) {
		out.misc_earnings = {
			terms: [{ count: miscEarningsDays(today, end, k), unit: DAYS, each: miscEarningsPerDay(settings.customMiscEarningsMonthly, k), pays: "freeCarats" }],
			note: `Counted from ${k.misc_earnings_delay_days} days from today`,
		}
	}

	if (settings.careerStretches?.length) {
		const rerollsDiffer = new Set(settings.careerStretches.map((stretch) => stretch.rerolls)).size > 1
		out.careers = {
			terms: settings.careerStretches.map((stretch) => ({
				count: stretch.days, unit: careerDayName(stretch, k, rerollsDiffer), each: stretch.net, rounded: true, pays: "freeCarats" as const,
			})),
			note: "Carats won in races less TP refills and rerolls",
		}
	}

	if (settings.dailyCaratPack) {
		const pack = dailyCaratPackCounts(today, end, k)
		out.daily_carat_pack = {
			terms: [
				{ count: pack.days, unit: DAYS, each: k.daily_carat_pack_per_day, pays: "freeCarats" },
				{ count: pack.renewals, unit: [`renewal every ${k.daily_carat_pack_cycle_days} days`, `renewals every ${k.daily_carat_pack_cycle_days} days`], each: k.daily_carat_pack_paid_carats, pays: "paidCarats" },
			],
		}
	}

	// The pass always pays something (the free tier), so it always has a working.
	const passMonths = trainingPassMonths(today, end, k)
	const pass = trainingPassMonthly(settings.trainingPass, k)
	out.training_pass = {
		terms: (["freeCarats", "paidCarats", "umaTickets", "supportTickets", "ssrShards"] as const).map((pays) => ({
			count: passMonths, unit: MONTHS, each: pass[pays], pays,
		})),
		note: settings.trainingPass ? "The paid pass" : "The free tier",
	}

	if (settings.monthlyShopTickets) {
		const months = shopMonths(today, end, k)
		out.shop_tickets = {
			terms: [
				{ count: months, unit: MONTHS, each: shopTicketsPerMonth(settings.shopUmaTickets, k.monthly_shop_uma_tickets, k.monthly_shop_uma_tickets_max), pays: "umaTickets" },
				{ count: months, unit: MONTHS, each: shopTicketsPerMonth(settings.shopSupportTickets, k.monthly_shop_support_tickets, k.monthly_shop_support_tickets_max), pays: "supportTickets" },
			],
			note: `Counted from the shop's restock on day ${k.monthly_shop_restock_day} of the month`,
		}
	}

	return out
}

/** A working's sum in one balance, before the rounding up to 10. */
export function rawSum(working: IncomeWorking, pays: IncomeCurrency): number {
	return working.terms.reduce((sum, term) => (term.pays === pays ? sum + (term.rounded ? wholeCarats(term.count, term.each) : term.count * term.each) : sum), 0)
}

/** True when the working's terms come to exactly what the engine's part says, in every balance. */
export function addsUp(working: IncomeWorking, part: Record<IncomeCurrency, number>): boolean {
	return (["freeCarats", "paidCarats", "umaTickets", "supportTickets", "ssrShards"] as const).every((pays) => {
		const raw = rawSum(working, pays)
		// The engine rounds only a positive daily sum; nothing to round is 0.
		const sum = working.roundedUpToTen && pays === "freeCarats" && raw > 0 ? ceilToTen(raw) : raw
		return sum === part[pays]
	})
}
