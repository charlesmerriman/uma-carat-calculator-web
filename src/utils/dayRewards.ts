/**
 * WHAT ONE DAY PAYS, for the forecast's day view: every reward and every bit of
 * regular income that lands on one UTC day, in all five balances.
 *
 * Read off the engine, never added up a second way: its answer for the end of
 * the day, minus its answer for the end of the day before, part by part (the
 * Lab's method, utils/incomeWindows.ts). So the lines come to the day, and the
 * days come to `incomeTo`.
 *
 *   by the end of    the engine's total    that day
 *   2027/1/11        30,212
 *   2027/1/12        32,018                32,018 - 30,212 = 1,806
 *
 * A BANNER COUNTED ON THAT DAY. Its row stops at the instant it is counted to,
 * usually 21:59:59, and the day goes on for two hours in which most events pay.
 * What comes after is listed apart, under the banner's name: a third answer of
 * the engine's, for that instant, splits the day in two. So everything above
 * the split is in the row, everything under it is not, and the total is the same.
 *
 *   held at the end of 1/19             45,420
 *   1/20 pays 300 by 21:59:59           45,720   the row's Carat Est.
 *   and 540 at 22:00, after it: 840 in all
 *
 * A day's figure can be negative: a part may take carats away. It is listed
 * like any other.
 */

import { INCOME_LABELS } from "./incomeLabels"
import type { IncomeBreakdown, IncomePart, IncomeProjection } from "./incomeProjection"
import { LEDGER_CURRENCIES, entriesBetween, sameAmount, type LedgerCurrency } from "./incomeWindows"
import { addUtcDays, endOfUtcDay } from "./utcDates"

export type DayAmounts = Record<LedgerCurrency, number>

export interface DayLine {
	key: string
	name: string
	amounts: DayAmounts
}

/** A planned banner, and the instant its row is counted to. */
export interface DayCut {
	at: Date
	banner: string
	/** Counted to another date than the banner's end. */
	counted: boolean
}

/** What pays after a banner's row was counted, on the same day. */
export interface DayAfter {
	at: number
	/** Every banner counted at that instant. */
	banners: { name: string; counted: boolean }[]
	lines: DayLine[]
}

export interface DayRewards {
	/** The last instant of the day. */
	end: Date
	/** What has a date of its own: events, races, campaign purchases. In the order they pay. */
	dated: DayLine[]
	/**
	 * What the engine spreads by a rule (daily carats, Team Trials, passes). Kept
	 * apart, since the day it lands on is the engine's and not the game's calendar.
	 */
	regular: DayLine[]
	/** What pays after a row was counted that day, apart from the lists above. Mostly none. */
	after: DayAfter[]
	total: DayAmounts
	/** The balances something on this day pays into: the table's columns. Carats alone when nothing does. */
	balances: typeof LEDGER_CURRENCIES
}

const amountsOf = (of: (balance: LedgerCurrency) => number): DayAmounts =>
	Object.fromEntries(LEDGER_CURRENCIES.map(({ key }) => [key, of(key)])) as DayAmounts

const paysAnything = (amounts: DayAmounts) => Object.values(amounts).some((amount) => !sameAmount(amount, 0))

export function dayRewards(projection: Pick<IncomeProjection, "incomeBreakdownTo">, day: Date, cuts: readonly DayCut[] = []): DayRewards {
	const end = endOfUtcDay(day)
	const before = projection.incomeBreakdownTo(addUtcDays(end, -1))
	const whole = projection.incomeBreakdownTo(end)

	const during = cuts.filter(({ at }) => at > addUtcDays(end, -1) && at < end)
	const instants = [...new Set(during.map(({ at }) => at.getTime()))].sort((a, b) => a - b)
	const answers = [...instants.map((at) => projection.incomeBreakdownTo(new Date(at))), whole]
	const { dated, regular } = linesBetween(before, answers[0])
	const after = instants.flatMap((at, index): DayAfter[] => {
		const paid = linesBetween(answers[index], answers[index + 1])
		const lines = [...paid.dated, ...paid.regular]
		if (lines.length === 0) return []
		const banners = new Map(during.filter((cut) => cut.at.getTime() === at).map(({ banner, counted }) => [`${banner} ${counted}`, { name: banner, counted }]))
		return [{ at, banners: [...banners.values()], lines }]
	})

	const lines = [...dated, ...regular, ...after.flatMap((later) => later.lines)]
	const paying = LEDGER_CURRENCIES.filter(({ key }) => lines.some((line) => !sameAmount(line.amounts[key], 0)))
	return {
		end,
		dated,
		regular,
		after,
		total: amountsOf((balance) => whole.totals[balance] - before.totals[balance]),
		balances: paying.length > 0 ? paying : LEDGER_CURRENCIES.slice(0, 1),
	}
}

/** What paid between two of the engine's answers, part by part. */
function linesBetween(before: IncomeBreakdown, after: IncomeBreakdown): Pick<DayRewards, "dated" | "regular"> {
	const earlier = new Map(before.parts.map((part) => [part.key, part]))
	const dated: (DayLine & { at: number })[] = []
	const regular: DayLine[] = []
	for (const part of after.parts) {
		const prior = earlier.get(part.key)
		const paid = amountsOf((balance) => part[balance] - (prior ? prior[balance] : 0))
		const whole: DayLine = { key: part.key, name: INCOME_LABELS[part.key] ?? part.key, amounts: paid }
		if (part.kind === "recurring") {
			if (paysAnything(paid)) regular.push(whole)
			continue
		}
		const entries = datedLines(part, prior)
		// Entries that don't come to their part are never listed beside it: the part is, as one line.
		const agrees = LEDGER_CURRENCIES.every(({ key }) =>
			sameAmount(entries.reduce((sum, entry) => sum + entry.amounts[key], 0), paid[key]),
		)
		if (agrees) dated.push(...entries)
		else dated.push({ ...whole, at: Infinity })
	}
	dated.sort((a, b) => a.at - b.at)
	return { dated: dated.map(({ key, name, amounts }) => ({ key, name, amounts })), regular }
}

const datedLines = (part: IncomePart, prior: IncomePart | undefined) =>
	entriesBetween(part, prior).map(({ key, entry, added }) => ({ key, name: entry.name, at: entry.at.getTime(), amounts: added }))
