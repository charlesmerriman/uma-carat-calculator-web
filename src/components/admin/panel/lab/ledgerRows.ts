/**
 * The Ledger's rows (notes/data-lab-plan.md, Design 4): where each banner's
 * income comes from, one column per source.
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

import type { IncomeBreakdown, IncomePart, IncomeProjection } from "../../../../utils/incomeProjection"
import { addUtcDays } from "../../../../utils/utcDates"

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

/** What a banner needs to be a row: `BannerTimeline`'s own fields. */
export interface EndingBanner {
	id: number
	name: string
	end_date: string
	image?: string | null
}

/**
 * Every banner end still ahead, in order, one row per instant: banners that
 * end together would be the same question to the engine, so they share a row.
 */
export function bannerEnds(banners: readonly EndingBanner[], now: Date): LedgerEnd[] {
	const byInstant = new Map<number, LedgerEnd>()
	const seen = new Set<number>()
	for (const banner of banners) {
		// The uma and support banners of one window carry the same timeline.
		if (seen.has(banner.id)) continue
		seen.add(banner.id)
		const end = new Date(banner.end_date)
		if (Number.isNaN(end.getTime()) || end <= now) continue
		const held = byInstant.get(end.getTime())
		if (held) held.others.push(banner.name)
		else byInstant.set(end.getTime(), { key: `banner-${banner.id}`, end, label: banner.name, picture: banner.image || null, others: [] })
	}
	return [...byInstant.values()].sort((a, b) => a.end.getTime() - b.end.getTime())
}

/**
 * One end per day for the next `count` days. A day ends where a banner does,
 * at 21:59:59 UTC (the second before the Global server's daily reset), so a
 * banner's end is a day's end too and a window is a whole number of day rows.
 */
export function dayEnds(now: Date, count: number): LedgerEnd[] {
	let first = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 21, 59, 59))
	if (first <= now) first = addUtcDays(first, 1)
	return Array.from({ length: count }, (_, index) => {
		const end = addUtcDays(first, index)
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
	/** What it adds in this window, or null when the engine doesn't split it by this balance. */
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

type PartEntry = NonNullable<IncomePart["entries"]>[number]

/** Legend Race rows share an event's id (one row per race), so the name and the instant are part of the key. */
const entryKey = (entry: PartEntry) => `${entry.kind}:${entry.sourceId}:${entry.name}:${entry.at.getTime()}`

/** An entry's amount in one balance. Entries are not split into paid carats. */
function entryAmount(entry: PartEntry, currency: LedgerCurrency): number {
	return currency === "paidCarats" ? 0 : entry[currency]
}

/** Money and counts are compared to the hundredth: a day's share of an event is a fraction. */
const same = (a: number, b: number) => Math.abs(a - b) < 0.005

/** The entries that paid between two of the engine's answers for one part. */
function windowEntries(part: IncomePart, before: IncomePart | undefined, currency: LedgerCurrency, amount: number): LedgerEntry[] {
	const earlier = new Map((before?.entries ?? []).map((entry) => [entryKey(entry), entry]))
	const entries: LedgerEntry[] = []
	for (const entry of part.entries ?? []) {
		const key = entryKey(entry)
		const prior = earlier.get(key)
		const added = entryAmount(entry, currency) - (prior ? entryAmount(prior, currency) : 0)
		// A purchase's entry holds free and paid carats as one figure, so it is
		// listed by being new in this window, without an amount of its own.
		const isNew = part.key === "purchases" && !prior && amount !== 0
		if (same(added, 0) && !isNew) continue
		entries.push({ key, name: entry.name, at: entry.at, kind: entry.kind, sourceId: entry.sourceId, amount: added })
	}
	// Never an amount that disagrees with its cell: shown only when the entries come to it.
	const sum = entries.reduce((total, entry) => total + (entry.amount ?? 0), 0)
	return same(sum, amount) ? entries : entries.map((entry) => ({ ...entry, amount: null }))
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
		.filter((part) => rows.some((row) => !same(row.cells[part.key]?.amount ?? 0, 0)))
		.map((part) => ({ key: part.key, kind: part.kind }))
	return { columns, rows }
}

function median(values: number[]): number {
	const sorted = [...values].sort((a, b) => a - b)
	const middle = Math.floor(sorted.length / 2)
	return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2
}

/** How far over its column's usual a cell is before it is marked. */
export const ODD_FACTOR = 2
/** A column needs this many paying cells before it has a "usual". */
export const ODD_LEAST = 5

/**
 * The cells far from their column's usual, as `<row key>|<column key>`: a
 * mistyped reward stands out without every row being read.
 *
 * Only the DATED columns (events, races, purchases) are judged. A recurring
 * column follows the window's length, so a long window would always be "odd".
 * The usual is the median of the cells that pay anything: most windows hold no
 * Champions Meeting, and a median of zero would mark every one that does.
 */
export function oddCells(ledger: Ledger, factor = ODD_FACTOR, least = ODD_LEAST): Set<string> {
	const odd = new Set<string>()
	for (const column of ledger.columns) {
		if (column.kind !== "dated") continue
		const paying = ledger.rows.map((row) => row.cells[column.key].amount).filter((amount) => amount > 0 && !same(amount, 0))
		if (paying.length < least) continue
		const usual = median(paying)
		for (const row of ledger.rows) {
			if (row.cells[column.key].amount > usual * factor) odd.add(`${row.end.key}|${column.key}`)
		}
	}
	return odd
}

/** How far over the usual day a day is before it is marked. */
export const ODD_DAY_FACTOR = 4

/** The days that pay far more than the usual day (the median day), by row key. */
export function oddDays(ledger: Ledger, factor = ODD_DAY_FACTOR): Set<string> {
	const usual = median(ledger.rows.map((row) => row.window))
	const odd = new Set<string>()
	if (ledger.rows.length === 0 || usual <= 0) return odd
	for (const row of ledger.rows) if (row.window > usual * factor) odd.add(row.end.key)
	return odd
}

/** A figure as the Ledger shows it: whole, grouped. Rounded for the eye only. */
/**
 * Each column's sum over the rows, and the windows' sum: the By banner view's
 * Total line (Daptrius, 2026-12-04). Windows don't overlap, so these add up to
 * everything paid between now and the last end. "To this date" has no total:
 * it is already a running one.
 */
export function ledgerTotals(ledger: Ledger): { cells: Record<string, number>; window: number } {
	const cells: Record<string, number> = {}
	for (const column of ledger.columns) {
		cells[column.key] = ledger.rows.reduce((sum, row) => sum + row.cells[column.key].amount, 0)
	}
	return { cells, window: ledger.rows.reduce((sum, row) => sum + row.window, 0) }
}

export function ledgerFigure(value: number): string {
	return Math.round(value).toLocaleString("en-US")
}

function quote(text: string): string {
	return /[",\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text
}

/**
 * The Ledger as a CSV: what the grid shows, a heading line first. `first` is
 * the first column's heading and text ("Banner" and its name, or "Day" and its date).
 */
export function ledgerCsv(
	ledger: Ledger, headings: Record<string, string>, first: { heading: string; text: (row: LedgerRow) => string },
	ends: ((row: LedgerRow) => string) | null,
): string {
	const lines = [[first.heading, ...(ends ? ["Ends"] : []), ...ledger.columns.map((column) => headings[column.key] ?? column.key), "This window", "To this date"]]
	for (const row of ledger.rows) {
		lines.push([
			first.text(row), ...(ends ? [ends(row)] : []),
			...ledger.columns.map((column) => String(Math.round(row.cells[column.key].amount))),
			String(Math.round(row.window)), String(Math.round(row.toDate)),
		])
	}
	return lines.map((line) => line.map(quote).join(",")).join("\n")
}
