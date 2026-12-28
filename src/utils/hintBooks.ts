/**
 * Hint books: how many are coming by a banner's end, and how many of the ones
 * held can be spent now (the Hint Books panel, notes/hint-books-plan.md).
 *
 * The four kinds are counted apart, never as one total: nothing in the game
 * swaps one for another, and it is usually the rare ones that run short.
 *
 * Events pay their books as a lump on their first day. Everything else is in
 * `hint_book_stock_data`: the monthly shops, the Training Pass and the weekly
 * transfers pay again and again, and HOW MANY changes over time, so each payout
 * looks up the step in force that day instead of multiplying one number by a
 * count; the one-offs pay on their own day.
 */

import type { CalculationConstants, HintBookOneOff, HintBookStockStep, IncomeLedgerRow, UserStats } from "../types"
import { shopPayoutDates, trainingPassPayoutDates, transferPayoutDates } from "./cumulativeIncome"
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

/**
 * The monthly shops with hint books, by the game's own names. Cleats and Club
 * Points buy other things too, so those four count only for a player who says
 * they clear them. `once` is a lot the shop sells one time only.
 */
export const HINT_BOOK_SHOPS: readonly {
	stat: "monthly_shop_books" | "rainbow_cleat_books" | "gold_cleat_books" | "silver_cleat_books" | "club_point_books"
	source: HintBookStockStep["source"]
	once?: HintBookOneOff
	label: string
	startsOn: boolean
}[] = [
	{ stat: "monthly_shop_books", source: "shop", label: "Friend Point Exchange", startsOn: true },
	{ stat: "rainbow_cleat_books", source: "shop_rainbow", label: "Rainbow Cleat Exchange", startsOn: false },
	{ stat: "gold_cleat_books", source: "shop_gold", label: "Gold Cleat Exchange", startsOn: false },
	{ stat: "silver_cleat_books", source: "shop_silver", label: "Silver Cleat Exchange", startsOn: false },
	{ stat: "club_point_books", source: "shop_club", once: "shop_club_once", label: "Club Point Exchange", startsOn: false },
]

/** Does the player buy every hint book this shop sells? */
export const clearsShop = (stats: UserStats, shop: (typeof HINT_BOOK_SHOPS)[number]): boolean =>
	stats[shop.stat] ?? shop.startsOn

/** The one-offs that take no choice: nothing else is given up for them. */
const ONE_OFFS: readonly HintBookOneOff[] = ["transfer_event", "monies_shop", "outing", "daily_race"]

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

	const addOnce = (source: HintBookOneOff) => {
		for (const row of stock) {
			if (row.source !== source || row.start === null) continue
			const day = new Date(row.start)
			if (day >= now && day <= end) add(booksOf(row))
		}
	}

	const restocks = shopPayoutDates(today, end, k)
	for (const shop of HINT_BOOK_SHOPS) {
		if (!clearsShop(stats, shop)) continue
		for (const day of restocks) add(stockOn(stock, shop.source, day))
		if (shop.once) addOnce(shop.once)
	}
	ONE_OFFS.forEach(addOnce)

	// The first requests come the day transfers start, then new ones every Monday.
	const transfers = stock.filter((step) => step.source === "transfers" && step.start !== null)
	if (transfers.length > 0) {
		const first = new Date(Math.min(...transfers.map((step) => new Date(step.start!).getTime())))
		if (first >= now && first <= end) add(stockOn(stock, "transfers", first))
		for (const day of transferPayoutDates(first > today ? startOfUtcDay(first) : today, end)) add(stockOn(stock, "transfers", day))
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

const booksOf = (step: HintBookStockStep): HintBookCounts => countEach((kind) => step[kind.stock])

/** The step of one source in force at `at`, as four counts. None yet is none. */
function stockOn(stock: HintBookStockStep[], source: HintBookStockStep["source"], at: Date): HintBookCounts {
	const started = (step: HintBookStockStep) => (step.start === null ? -Infinity : new Date(step.start).getTime())
	let current: HintBookStockStep | null = null
	for (const step of stock) {
		if (step.source !== source || started(step) > at.getTime()) continue
		if (current === null || started(step) >= started(current)) current = step
	}
	return current ? booksOf(current) : [0, 0, 0, 0]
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
