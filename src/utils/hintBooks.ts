/**
 * Hint books: how many are coming by a banner's end, and how many of the ones
 * held can be spent now (the Hint Books panel, notes/hint-books-plan.md).
 *
 * The four kinds are counted apart, never as one total: nothing in the game
 * swaps one for another, and it is usually the rare ones that run short.
 *
 * Books come from three places. Events pay them as a lump on their first day.
 * The Friend Point shop and the Training Pass pay them once a month, and HOW
 * MANY changes over time (`hint_book_stock_data`), so each payout looks up the
 * step in force that day instead of multiplying one number by a month count.
 */

import type { CalculationConstants, HintBookStockStep, IncomeLedgerRow, UserStats } from "../types"
import { shopPayoutDates, trainingPassPayoutDates } from "./cumulativeIncome"
import { eventPaysInWindow, parseLedger } from "./incomeLedger"
import { addUtcDays, startOfUtcDay } from "./utcDates"

/** One figure per kind: Book, Textbook, Rare Book, Rare Textbook. */
export type HintBookCounts = [number, number, number, number]

/** The four kinds in the order every list of four uses, the ledger's included. */
export const HINT_BOOKS = [
	{ label: "Book", icon: "/item_icon_00160.png", held: "hint_books", stock: "hint_book_amount", perUma: "hint_books_per_uma" },
	{ label: "Textbook", icon: "/item_icon_00161.png", held: "hint_textbooks", stock: "hint_textbook_amount", perUma: "hint_textbooks_per_uma" },
	{ label: "Rare Book", icon: "/item_icon_00162.png", held: "rare_hint_books", stock: "rare_hint_book_amount", perUma: "rare_hint_books_per_uma" },
	{ label: "Rare Textbook", icon: "/item_icon_00163.png", held: "rare_hint_textbooks", stock: "rare_hint_textbook_amount", perUma: "rare_hint_textbooks_per_uma" },
] as const

const countEach = (count: (kind: (typeof HINT_BOOKS)[number], index: number) => number): HintBookCounts =>
	HINT_BOOKS.map(count) as HintBookCounts

/** What the player holds. A plan older than the fields holds none. */
export const heldHintBooks = (stats: UserStats): HintBookCounts => countEach((kind) => stats[kind.held] ?? 0)

/** What every hint of `umas` umas costs. */
export const neededHintBooks = (umas: number, k: CalculationConstants): HintBookCounts =>
	countEach((kind) => umas * k[kind.perUma])

/**
 * The books paid from `now` until `end`, both included.
 *
 * `now` is where the projection starts (utils/projectionAnchor), not the clock:
 * the books held are counted from the same day as every other balance. An event
 * that opened before it is in the held number already.
 *
 * Worked example, the shop alone, Dec 26 to May 20 with the stock raised about
 * Apr 14: four restocks (Jan, Feb, Mar, Apr 2) of 4 / 2 / 2 / 1 and one (May 2)
 * of 16 / 8 / 8 / 4 are 32 / 16 / 16 / 8.
 */
export function comingHintBooks(
	now: Date,
	end: Date,
	ledger: IncomeLedgerRow[],
	stock: HintBookStockStep[],
	stats: UserStats,
	k: CalculationConstants
): HintBookCounts {
	const today = startOfUtcDay(now)
	const total: HintBookCounts = [0, 0, 0, 0]
	const add = (books: readonly number[]) => books.forEach((amount, index) => (total[index] += amount))

	for (const row of parseLedger(ledger.filter((row) => row.hint_books))) {
		if (eventPaysInWindow(row, now, end)) add(row.hint_books!)
	}

	// Default ON, like every projection switch: only an explicit false is off.
	if (stats.monthly_shop_books !== false) {
		for (const day of shopPayoutDates(today, end, k)) add(stockOn(stock, "shop", day))
	}

	// A payout is the pass that ENDS that day, and a new amount starts with a new
	// pass. So a step that starts as this pass ends is the next one's.
	for (const day of trainingPassPayoutDates(today, end, k)) {
		const lastDay = addUtcDays(day, -1)
		add(stockOn(stock, "pass_free", lastDay))
		if (stats.training_pass) add(stockOn(stock, "pass_paid", lastDay))
	}

	return total
}

/** The step of one source in force at `at`, as four counts. None yet is none. */
function stockOn(stock: HintBookStockStep[], source: HintBookStockStep["source"], at: Date): HintBookCounts {
	const started = (step: HintBookStockStep) => (step.start === null ? -Infinity : new Date(step.start).getTime())
	let current: HintBookStockStep | null = null
	for (const step of stock) {
		if (step.source !== source || started(step) > at.getTime()) continue
		if (current === null || started(step) >= started(current)) current = step
	}
	return countEach((kind) => current?.[kind.stock] ?? 0)
}

export interface HintBookAnswer {
	/** Can be used today and the goal is still met. Never more than is held. */
	spendNow: number
	/** Missing even if every book held is kept. 0 when the goal can be met. */
	short: number
}

/**
 * One kind's answer. What the coming books don't cover has to be kept from the
 * held ones; the rest is free to spend.
 *
 *   held  coming  needed    to keep   answer
 *   40    68      60        0         spend 40
 *   35    20      48        28        spend 7
 *   10    10      24        14        short 4
 */
export function hintBookGoal(held: number, coming: number, needed: number): HintBookAnswer {
	const toKeep = Math.max(0, needed - coming)
	return { spendNow: Math.max(0, held - toKeep), short: Math.max(0, toKeep - held) }
}
