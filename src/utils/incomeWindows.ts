/**
 * INCOME BETWEEN TWO DATES: what a banner's window or a single day paid, one
 * column per source. The Lab's Ledger and the forecast's day view both read it.
 *
 * NEVER A SECOND ENGINE
 * ---------------------
 * Income is a pure function of an end date (.claude/rules/income-engine.md),
 * and per-window accumulation is not to come back. The sheet the team is used
 * to is laid out per window, though. Both stay true like this:
 *
 *   1. the engine is asked once per end date (`incomeBreakdownTo(end)`), and
 *      "To this date" is its total, untouched;
 *   2. a window's figure is the SUBTRACTION of two neighbouring answers,
 *      worked out here for the eye and read back by nothing.
 *
 *   Banner  Ends    Engine's daily carats to that date   Shown as this window
 *   A       day 10  750                                  750
 *   B       day 24  1,800                                1,800 - 750 = 1,050
 *
 * So a column of windows always adds up to the engine's answer for the last
 * row, whatever the engine does inside (labLedger.test.tsx holds it to that).
 *
 * The day view is the same thing with one end per day instead of one per
 * banner, which is why both are built by `buildLedger`.
 */

import type { IncomeBreakdown, IncomeEntry, IncomePart, IncomeProjection } from "./incomeProjection"
import { addUtcDays, endOfUtcDay } from "./utcDates"

/** The balances the Ledger can show, as the engine's parts name them. */
export type LedgerCurrency = "freeCarats" | "paidCarats" | "umaTickets" | "supportTickets" | "ssrShards"

export const LEDGER_CURRENCIES: ReadonlyArray<{ key: LedgerCurrency; label: string }> = [
	{ key: "freeCarats", label: "Carats" },
	{ key: "paidCarats", label: "Paid carats" },
	{ key: "umaTickets", label: "Uma tickets" },
	{ key: "supportTickets", label: "Support tickets" },
	{ key: "ssrShards", label: "SSR shards" },
]

/** One end date the engine is asked about: a banner's end, or a day's. */
export interface LedgerEnd {
	key: string
	end: Date
	/** The banner that ends then ("" for a day). */
	label: string
	picture: string | null
	/** Other banners that end at the same instant. */
	others: string[]
}

/**
 * One end per day for the next `count` days, today's first. A day is a whole
 * UTC day (endOfUtcDay), the same one the forecast chart draws, so staff and
 * players read one number for one date. It used to end where a banner does, at
 * 21:59:59, one second before most rewards: they all sat on the day after.
 */
export function dayEnds(now: Date, count: number): LedgerEnd[] {
	return Array.from({ length: count }, (_, index) => {
		const end = endOfUtcDay(addUtcDays(now, index))
		return { key: `day-${end.toISOString().slice(0, 10)}`, end, label: "", picture: null, others: [] }
	})
}

/** One thing that paid inside a window: an event, a race at the rank, a purchase. */
export interface LedgerEntry {
	key: string
	name: string
	at: Date
	/** The ledger row's kind ("event", "champions_meeting", ...), or "purchase". */
	kind: string
	sourceId: number | null
	/** What it adds in this window, or null when the entries don't come to their cell. */
	amount: number | null
}

export interface LedgerCell {
	amount: number
	entries: LedgerEntry[]
}

export interface LedgerRow {
	end: LedgerEnd
	/** By the part's key. */
	cells: Record<string, LedgerCell>
	/** This window: `toDate` minus the row before's. */
	window: number
	/** The engine's own total for this end date. */
	toDate: number
}

export interface LedgerColumn {
	/** The engine part's key ("daily", "events", ...). */
	key: string
	kind: IncomePart["kind"]
}

export interface Ledger {
	/** The parts that pay anything in this balance, in the engine's order. */
	columns: LedgerColumn[]
	rows: LedgerRow[]
}

/** Legend Race rows share an event's id (one row per race), so the name and the instant are part of the key. */
export const entryKey = (entry: Pick<IncomeEntry, "kind" | "sourceId" | "name" | "at">) => `${entry.kind}:${entry.sourceId}:${entry.name}:${entry.at.getTime()}`

/** Money and counts are compared to the hundredth: a day's share of an event is a fraction. */
export const sameAmount = (a: number, b: number) => Math.abs(a - b) < 0.005

/** Any balance the engine's parts and entries hold: the Ledger's, and SSR crystals. */
export type EntryBalance = LedgerCurrency | "ssrCrystals"

/** An entry and what it added between two of the engine's answers, in each balance asked about. */
export interface AddedEntry<Balance extends EntryBalance> {
	key: string
	entry: IncomeEntry
	added: Record<Balance, number>
}

/**
 * The entries of one part that paid between two of the engine's answers. An
 * entry the earlier answer already held counts for what it paid since: an event
 * that pays over four days is one entry, growing. One that paid nothing into
 * `balances` is left out.
 */
export function entriesBetween<Balance extends EntryBalance>(part: IncomePart, before: IncomePart | undefined, balances: readonly Balance[]): AddedEntry<Balance>[] {
	const earlier = new Map((before?.entries ?? []).map((entry) => [entryKey(entry), entry]))
	return (part.entries ?? []).flatMap((entry) => {
		const key = entryKey(entry)
		const prior = earlier.get(key)
		const added = Object.fromEntries(
			balances.map((balance) => [balance, entry[balance] - (prior ? prior[balance] : 0)]),
		) as Record<Balance, number>
		return balances.some((balance) => !sameAmount(added[balance], 0)) ? [{ key, entry, added }] : []
	})
}

/** The entries that paid into one balance inside a window. */
function windowEntries(part: IncomePart, before: IncomePart | undefined, currency: LedgerCurrency, amount: number): LedgerEntry[] {
	const entries = entriesBetween(part, before, [currency])
		.map(({ key, entry, added }): LedgerEntry => ({ key, name: entry.name, at: entry.at, kind: entry.kind, sourceId: entry.sourceId, amount: added[currency] }))
	// Never an amount that disagrees with its cell: shown only when the entries come to it.
	const sum = entries.reduce((total, entry) => total + (entry.amount ?? 0), 0)
	return sameAmount(sum, amount) ? entries : entries.map((entry) => ({ ...entry, amount: null }))
}

/**
 * The engine's answer for each end, with each window as the difference from
 * the end before it. `ends` must be in order.
 */
export function buildLedger(
	projection: Pick<IncomeProjection, "incomeBreakdownTo">, ends: readonly LedgerEnd[], currency: LedgerCurrency,
): Ledger {
	const rows: LedgerRow[] = []
	let before: IncomeBreakdown | null = null
	for (const end of ends) {
		const breakdown = projection.incomeBreakdownTo(end.end)
		const earlier = new Map((before?.parts ?? []).map((part) => [part.key, part]))
		const cells: Record<string, LedgerCell> = {}
		for (const part of breakdown.parts) {
			const prior = earlier.get(part.key)
			const amount = part[currency] - (prior ? prior[currency] : 0)
			cells[part.key] = { amount, entries: windowEntries(part, prior, currency, amount) }
		}
		const toDate = breakdown.totals[currency]
		rows.push({ end, cells, window: toDate - (before ? before.totals[currency] : 0), toDate })
		before = breakdown
	}
	const parts = before?.parts ?? []
	const columns = parts
		.filter((part) => rows.some((row) => !sameAmount(row.cells[part.key]?.amount ?? 0, 0)))
		.map((part) => ({ key: part.key, kind: part.kind }))
	return { columns, rows }
}
