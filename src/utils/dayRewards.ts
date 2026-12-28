/**
 * WHAT ONE DAY PAYS, for the forecast's day view: every reward and every bit of
 * regular income that lands on one UTC day.
 *
 * Which balances is the caller's `DaySource`. The Carats and Pulls views list the
 * engine's five (`incomeSource`), the Shards view SSR and SR (`shardSource`), the
 * Hint Books view the four kinds (`bookSource`). The day, the split at a banner's
 * end and the total are worked out the same way for each, here.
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

import { HINT_BOOKS, totalHintBooks, type HintBookCounts, type HintBookPayout } from "./hintBooks"
import { INCOME_LABELS } from "./incomeLabels"
import type { IncomeBreakdown, IncomePart, IncomeProjection } from "./incomeProjection"
import { LEDGER_CURRENCIES, entriesBetween, entryKey, sameAmount, type EntryBalance } from "./incomeWindows"
import type { UncapCount } from "./uncapCrystals"
import { addUtcDays, endOfUtcDay } from "./utcDates"

/** One figure per balance, by the column's key. */
export type DayAmounts = Record<string, number>

export interface DayLine {
	key: string
	name: string
	amounts: DayAmounts
}

export interface DayColumn {
	key: string
	label: string
}

/** What paid after one instant and by another. */
export interface PaidLines {
	/** What has a date of its own: events, races, campaign purchases. In the order they pay. */
	dated: DayLine[]
	/**
	 * What the engine spreads by a rule (daily carats, Team Trials, passes). Kept
	 * apart, since the day it lands on is the engine's and not the game's calendar.
	 */
	regular: DayLine[]
}

/** The balances a day view lists, and how to ask what was paid into them. */
export interface DaySource {
	columns: readonly DayColumn[]
	linesBetween: (from: Date, to: Date) => PaidLines
	/** All of it, in each balance. */
	totalBetween: (from: Date, to: Date) => DayAmounts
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

export interface DayRewards extends PaidLines {
	/** The last instant of the day. */
	end: Date
	/** What pays after a row was counted that day, apart from the lists above. Mostly none. */
	after: DayAfter[]
	total: DayAmounts
	/** The balances something on this day pays into: the table's columns. The first alone when nothing does. */
	balances: readonly DayColumn[]
}

export function dayRewards(source: DaySource, day: Date, cuts: readonly DayCut[] = []): DayRewards {
	const end = endOfUtcDay(day)
	const start = addUtcDays(end, -1)

	const during = cuts.filter(({ at }) => at > start && at < end)
	const instants = [...new Set(during.map(({ at }) => at.getTime()))].sort((a, b) => a - b)
	const stops = [...instants.map((at) => new Date(at)), end]
	const { dated, regular } = source.linesBetween(start, stops[0])
	const after = instants.flatMap((at, index): DayAfter[] => {
		const paid = source.linesBetween(stops[index], stops[index + 1])
		const lines = [...paid.dated, ...paid.regular]
		if (lines.length === 0) return []
		const banners = new Map(during.filter((cut) => cut.at.getTime() === at).map(({ banner, counted }) => [`${banner} ${counted}`, { name: banner, counted }]))
		return [{ at, banners: [...banners.values()], lines }]
	})

	const lines = [...dated, ...regular, ...after.flatMap((later) => later.lines)]
	const paying = source.columns.filter(({ key }) => lines.some((line) => !sameAmount(line.amounts[key], 0)))
	return {
		end,
		dated,
		regular,
		after,
		total: source.totalBetween(start, end),
		balances: paying.length > 0 ? paying : source.columns.slice(0, 1),
	}
}

const LEDGER_KEYS = LEDGER_CURRENCIES.map(({ key }) => key)

/** The engine's own balances: what the Carats and Pulls views list. */
export const incomeSource = ({ incomeBreakdownTo }: Pick<IncomeProjection, "incomeBreakdownTo">): DaySource => ({
	columns: LEDGER_CURRENCIES,
	linesBetween: (from, to) => inOrder(partLines(incomeBreakdownTo(from), incomeBreakdownTo(to), LEDGER_KEYS)),
	totalBetween: (from, to) => {
		const [before, whole] = [incomeBreakdownTo(from).totals, incomeBreakdownTo(to).totals]
		return Object.fromEntries(LEDGER_KEYS.map((key) => [key, whole[key] - before[key]]))
	},
})

const SSR_KEYS = ["ssrCrystals", "ssrShards"] as const

/**
 * The Shards view's four: SSR as the rows count it, SR as the Uncap Crystals
 * panel does, each from what its line is drawn from. An event that pays both is
 * one line. A League of Heroes is two, on two days (utils/uncapCrystals).
 */
export const shardSource = (
	{ incomeBreakdownTo }: Pick<IncomeProjection, "incomeBreakdownTo">,
	{ srPaidBetween }: Pick<UncapCount, "srPaidBetween">,
): DaySource => ({
	columns: [
		{ key: "ssrCrystals", label: "SSR crystals" },
		{ key: "ssrShards", label: "SSR shards" },
		{ key: "srCrystals", label: "SR crystals" },
		{ key: "srShards", label: "SR shards" },
	],
	linesBetween: (from, to) => {
		const { dated, regular } = partLines(incomeBreakdownTo(from), incomeBreakdownTo(to), SSR_KEYS)
		const lines = new Map(dated.map((line) => [line.key, { ...line, amounts: { ...line.amounts, srCrystals: 0, srShards: 0 } }]))
		for (const { row, srCrystals, srShards } of srPaidBetween(from, to)) {
			const at = new Date(row.date)
			const key = entryKey({ kind: row.kind, sourceId: row.source_id, name: row.name, at })
			const amounts = { ssrCrystals: 0, ssrShards: 0, ...lines.get(key)?.amounts, srCrystals, srShards }
			lines.set(key, { key, name: row.name, at: at.getTime(), amounts })
		}
		return inOrder({
			dated: [...lines.values()],
			regular: regular.map((line) => ({ ...line, amounts: { ...line.amounts, srCrystals: 0, srShards: 0 } })),
		})
	},
	totalBetween: (from, to) => {
		const [before, whole] = [incomeBreakdownTo(from).totals, incomeBreakdownTo(to).totals]
		const sr = srPaidBetween(from, to)
		return {
			ssrCrystals: whole.ssrCrystals - before.ssrCrystals,
			ssrShards: whole.ssrShards - before.ssrShards,
			srCrystals: sr.reduce((sum, paid) => sum + paid.srCrystals, 0),
			srShards: sr.reduce((sum, paid) => sum + paid.srShards, 0),
		}
	},
})

const bookAmounts = (books: HintBookCounts): DayAmounts => Object.fromEntries(HINT_BOOKS.map(({ held }, index) => [held, books[index]]))

/** The Hint Books view's four, off the list of payouts its lines are drawn from (utils/hintBooks). */
export const bookSource = (payouts: readonly HintBookPayout[]): DaySource => {
	const paidBetween = (from: Date, to: Date) =>
		payouts.filter(({ at }) => at > from && at <= to).sort((a, b) => a.at.getTime() - b.at.getTime())
	const line = ({ at, name, books }: HintBookPayout): DayLine => ({ key: `${name}-${at.getTime()}`, name, amounts: bookAmounts(books) })
	return {
		columns: HINT_BOOKS.map(({ held, label }) => ({ key: held, label })),
		linesBetween: (from, to) => {
			const paid = paidBetween(from, to)
			return { dated: paid.filter(({ regular }) => !regular).map(line), regular: paid.filter(({ regular }) => regular).map(line) }
		},
		totalBetween: (from, to) => bookAmounts(totalHintBooks(paidBetween(from, to))),
	}
}

interface DatedLine extends DayLine {
	at: number
}

const inOrder = ({ dated, regular }: { dated: DatedLine[]; regular: DayLine[] }): PaidLines => ({
	dated: [...dated].sort((a, b) => a.at - b.at).map(({ key, name, amounts }) => ({ key, name, amounts })),
	regular,
})

/** What paid between two of the engine's answers, part by part, in the balances asked about. */
function partLines(before: IncomeBreakdown, after: IncomeBreakdown, keys: readonly EntryBalance[]): { dated: DatedLine[]; regular: DayLine[] } {
	const earlier = new Map(before.parts.map((part) => [part.key, part]))
	const dated: DatedLine[] = []
	const regular: DayLine[] = []
	for (const part of after.parts) {
		const prior = earlier.get(part.key)
		const paid = Object.fromEntries(keys.map((key) => [key, part[key] - (prior ? prior[key] : 0)]))
		const whole: DayLine = { key: part.key, name: INCOME_LABELS[part.key] ?? part.key, amounts: paid }
		if (part.kind === "recurring") {
			if (keys.some((key) => !sameAmount(paid[key], 0))) regular.push(whole)
			continue
		}
		const entries = datedLines(part, prior, keys)
		// Entries that don't come to their part are never listed beside it: the part is, as one line.
		const agrees = keys.every((key) => sameAmount(entries.reduce((sum, entry) => sum + entry.amounts[key], 0), paid[key]))
		if (agrees) dated.push(...entries)
		else dated.push({ ...whole, at: Infinity })
	}
	return { dated, regular }
}

const datedLines = (part: IncomePart, prior: IncomePart | undefined, keys: readonly EntryBalance[]): DatedLine[] =>
	entriesBetween(part, prior, keys).map(({ key, entry, added }) => ({ key, name: entry.name, at: entry.at.getTime(), amounts: added }))
