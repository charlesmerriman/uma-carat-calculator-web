/**
 * What the Ledger does with its rows (notes/data-lab-plan.md, Design 4): the
 * banner ends it asks about, the figures it marks, its totals and its download.
 * The rows themselves are utils/incomeWindows.ts's, since the forecast's day
 * view reads the same ones.
 */

import { sameAmount, type Ledger, type LedgerEnd, type LedgerRow } from "../../../../utils/incomeWindows"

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
		const paying = ledger.rows.map((row) => row.cells[column.key].amount).filter((amount) => amount > 0 && !sameAmount(amount, 0))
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

/**
 * Each column's sum over the rows, and the windows' sum: the By banner view's
 * Total line (the team, 2026-12-04). Windows don't overlap, so these add up to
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

/** A figure as the Ledger shows it: whole, grouped. Rounded for the eye only. */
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
