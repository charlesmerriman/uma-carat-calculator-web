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
 * A day's figure can be negative: a part may take carats away. It is listed
 * like any other.
 */

import { INCOME_LABELS } from "./incomeLabels"
import type { IncomePart, IncomeProjection } from "./incomeProjection"
import { LEDGER_CURRENCIES, entriesBetween, sameAmount, type LedgerCurrency } from "./incomeWindows"
import { addUtcDays, endOfUtcDay } from "./utcDates"

export type DayAmounts = Record<LedgerCurrency, number>

export interface DayLine {
	key: string
	name: string
	amounts: DayAmounts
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
	total: DayAmounts
	/** The balances something on this day pays into: the table's columns. Carats alone when nothing does. */
	balances: typeof LEDGER_CURRENCIES
}

const amountsOf = (of: (balance: LedgerCurrency) => number): DayAmounts =>
	Object.fromEntries(LEDGER_CURRENCIES.map(({ key }) => [key, of(key)])) as DayAmounts

const paysAnything = (amounts: DayAmounts) => Object.values(amounts).some((amount) => !sameAmount(amount, 0))

export function dayRewards(projection: Pick<IncomeProjection, "incomeBreakdownTo">, day: Date): DayRewards {
	const end = endOfUtcDay(day)
	const after = projection.incomeBreakdownTo(end)
	const before = projection.incomeBreakdownTo(addUtcDays(end, -1))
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
		else dated.push({ ...whole, at: end.getTime() })
	}
	dated.sort((a, b) => a.at - b.at)

	const lines = [...dated, ...regular]
	const paying = LEDGER_CURRENCIES.filter(({ key }) => lines.some((line) => !sameAmount(line.amounts[key], 0)))
	return {
		end,
		dated: dated.map(({ key, name, amounts }) => ({ key, name, amounts })),
		regular,
		total: amountsOf((balance) => after.totals[balance] - before.totals[balance]),
		balances: paying.length > 0 ? paying : LEDGER_CURRENCIES.slice(0, 1),
	}
}

const datedLines = (part: IncomePart, prior: IncomePart | undefined) =>
	entriesBetween(part, prior).map(({ key, entry, added }) => ({ key, name: entry.name, at: entry.at.getTime(), amounts: added }))
