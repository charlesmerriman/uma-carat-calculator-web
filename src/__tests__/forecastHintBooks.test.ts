/**
 * The forecast's Hint Books view against the Hint Books panel: on every day
 * drawn, and at a banner's end, what is held is the books typed in plus what
 * the panel says is coming by then.
 */
import { describe, expect, it } from "vitest"
import { DEFAULT_CONSTANTS } from "../constants/gameConstants"
import { projectBannerResources } from "../hooks/useBannerResources"
import { DEFAULT_GUEST_STATS } from "../services/guestMigration"
import type { HintBookStockStep, IncomeLedgerRow, UserPlannedBanner, UserStats } from "../types"
import { buildCaratForecast, type CaratForecast, type ForecastView } from "../utils/caratForecast"
import { bookSource, dayRewards } from "../utils/dayRewards"
import * as hintBooks from "../utils/hintBooks"
import { HINT_BOOKS, buildHintBookSeries, comingHintBooks, heldHintBooks, hintBookPayouts, type HintBookCounts } from "../utils/hintBooks"
import { createIncomeProjection, projectionWalkOrder } from "../utils/incomeProjection"
import { addUtcDays, endOfUtcDay, standsForUtcDay } from "../utils/utcDates"

const NOW = new Date("2026-12-31T18:00:00Z")
const K = { ...DEFAULT_CONSTANTS, monthly_shop_restock_day: 2, training_pass_start_date: "2027-03-05" }
const step = (source: HintBookStockStep["source"], start: string | null, books: number[]): HintBookStockStep => ({
	source, start,
	hint_book_amount: books[0], hint_textbook_amount: books[1], rare_hint_book_amount: books[2], rare_hint_textbook_amount: books[3],
})
const STOCK = [
	step("shop", "2025-11-11T22:00:00Z", [4, 2, 2, 1]), step("shop", "2027-04-16T22:00:00Z", [16, 8, 8, 4]),
	step("shop_rainbow", "2027-04-16T22:00:00Z", [8, 4, 4, 2]), step("shop_gold", "2026-12-06T22:00:00Z", [0, 2, 0, 0]),
	step("shop_silver", "2026-12-06T22:00:00Z", [5, 0, 0, 0]), step("shop_club", "2028-01-16T22:00:00Z", [16, 8, 16, 8]),
	step("shop_club_once", "2027-12-17T22:00:00Z", [16, 8, 16, 8]),
	step("pass_free", "2027-12-19T22:00:00Z", [6, 10, 3, 8]), step("pass_paid", null, [7, 3, 4, 2]),
	step("transfers", "2027-04-09T22:00:00Z", [1, 1, 1, 1]), step("transfers", "2028-04-09T22:00:00Z", [3, 2, 2, 1]),
	step("transfer_event", "2027-05-24T22:00:00Z", [15, 9, 9, 3]), step("monies_shop", "2028-10-05T22:00:00Z", [32, 16, 32, 16]),
	step("outing", "2027-01-18T22:00:00Z", [1, 1, 1, 1]), step("daily_race", "2028-10-05T22:00:00Z", [4, 4, 4, 4]),
]
const event = (date: string, name: string, hint_books: number[] | null): IncomeLedgerRow => ({
	date, kind: "event", hint_books, source_id: 1, name, is_predicted: true, event_number: null,
	carats: 0, uma_tickets: 0, support_tickets: 0, ssr_shards: 0, ssr_crystals: 0, sr_shards: 0, sr_crystals: 0,
})
const LEDGER = [
	event("2026-12-31T17:00:00Z", "Before now", [9, 9, 9, 9]), event("2027-01-12T22:00:00Z", "Story", [10, 6, 2, 1]),
	// Opens on a banner's last day, after it ended.
	event("2027-02-20T22:00:00Z", "Late story", [0, 4, 2, 1]), event("2028-05-02T22:00:00Z", "Far story", [8, 4, 2, 1]), event("2027-01-14T22:00:00Z", "No books", null),
]
const EVERY_SHOP = { monthly_shop_books: true, rainbow_cleat_books: true, gold_cleat_books: true, silver_cleat_books: true, club_point_books: true, training_pass: true }
const HELD = { hint_books: 40, hint_textbooks: 20, rare_hint_books: 35, rare_hint_textbooks: 0 }

const banner = (id: number, start: string, end: string) => ({
	id, number_of_pulls: 10, reserved_copies: 0,
	banner_uma: { id, name: `Banner ${id}`, umas: [], free_pulls: 0, banner_timeline: { id, name: `Banner ${id}`, start_date: `${start}T22:00:00Z`, end_date: `${end}T21:59:59Z` } },
}) as unknown as UserPlannedBanner
const NEAR = [banner(1, "2027-02-10", "2027-02-20"), banner(2, "2027-05-01", "2027-05-20")]
/** Three years: the chart draws a point every few days, not every day. */
const FAR = [...NEAR, banner(3, "2029-11-10", "2029-12-01")]

const read = (banners: UserPlannedBanner[], extra: Partial<UserStats> = {}) => {
	const userStatsData = { ...DEFAULT_GUEST_STATS, ...HELD, ...EVERY_SHOP, ...extra } as UserStats
	const data = {
		userStatsData, clubRankData: [], teamTrialsRankData: [], championsMeetingRankData: [], leagueOfHeroesRankData: [],
		anniversaryEventData: [], userPlannedPurchaseData: [], incomeLedger: LEDGER, careerPeriods: [], constants: K, userPlannedBannerData: banners, now: NOW,
	}
	const { rows, backgroundSpends } = projectBannerResources(data)
	const projection = createIncomeProjection(data)
	const forecastOf = (view?: ForecastView) => buildCaratForecast({
		projection, resources: rows, backgroundSpends, walkOrder: projectionWalkOrder(banners, projection.now), currentFreeCarats: 0, view,
	}) as CaratForecast
	const forecast = forecastOf()
	const held = heldHintBooks(userStatsData)
	const payouts = hintBookPayouts(projection.now, new Date(forecast.points[forecast.points.length - 1].t), LEDGER, STOCK, userStatsData, K)
	const panel = (end: Date) => comingHintBooks(projection.now, end, LEDGER, STOCK, userStatsData, K).map((books, i) => held[i] + books)
	return { forecast, forecastOf, held, payouts, panel, series: buildHintBookSeries(forecast.points, held, payouts) }
}

describe("the four lines", () => {
	it.each([["a near plan", NEAR, {}], ["three years", FAR, {}], ["a set balance date", NEAR, { balances_at: "2026-12-07T18:00:00Z" }]])(
		"are held plus the panel's Coming on every day drawn (%s)", (_, banners, extra) => {
			const plan = read(banners, extra)
			expect(plan.series.length).toBeGreaterThan(100)
			for (const { t, books } of plan.series) expect([new Date(t), books]).toEqual([new Date(t), plan.panel(new Date(t))])
			// The last point holds every payout there is.
			expect(plan.series.at(-1)?.books).not.toEqual(plan.held)
		})

	it("come to the panel's number at a banner's end too, before what the same evening pays", () => {
		const { held, payouts, panel, series } = read(NEAR)
		for (const { banner_uma } of NEAR) {
			const end = new Date(banner_uma!.banner_timeline.end_date!)
			const by = hintBooks.totalHintBooks(payouts.filter(({ at }) => at <= end))
			expect(held.map((books, i) => books + by[i])).toEqual(panel(end))
		}
		const evening = endOfUtcDay(new Date("2027-02-20T00:00:00Z")).getTime()
		const ended = panel(new Date("2027-02-20T21:59:59Z"))
		expect(series.find(({ t }) => t === evening)?.books).toEqual([0, 4, 2, 1].map((books, i) => ended[i] + books))
	})

	it("have one point a day, none of them a banner's end", () => {
		const { forecast, series } = read(NEAR)
		expect(series.map(({ t }) => t)).toEqual([...new Set(forecast.points.map(({ t }) => t))].filter((t) => standsForUtcDay(new Date(t))))
		expect(series.length).toBeLessThan(forecast.points.length)
	})

	it("read the same zoomed in", () => {
		const { forecastOf, held, payouts, panel } = read(FAR)
		const part = forecastOf({ from: new Date("2028-04-01T00:00:00Z"), to: new Date("2028-05-31T00:00:00Z") })
		const series = buildHintBookSeries(part.points, held, payouts)
		expect(series).toHaveLength(62)
		for (const { t, books } of series) expect(books).toEqual(panel(new Date(t)))
	})

	it("follow each shop's switch", () => {
		const all = read(FAR)
		for (const shop of hintBooks.HINT_BOOK_SHOPS) {
			const without = read(FAR, { [shop.stat]: false })
			const last = (plan: typeof all): HintBookCounts => plan.series.at(-1)!.books
			expect([shop.stat, last(without)]).not.toEqual([shop.stat, last(all)])
			expect(last(without)).toEqual(without.panel(new Date(without.series.at(-1)!.t)))
		}
	})

})

describe("a day's list", () => {
	const amounts = (books: number[]) => Object.fromEntries(HINT_BOOKS.map(({ held }, i) => [held, books[i]]))

	it("comes to what the lines rise by, every day", () => {
		const { payouts, panel } = read(NEAR)
		const source = bookSource(payouts)
		for (let day = new Date("2027-01-01T00:00:00Z"); day < new Date("2027-06-18T00:00:00Z"); day = addUtcDays(day, 1)) {
			const listed = dayRewards(source, day)
			const before = panel(endOfUtcDay(addUtcDays(day, -1)))
			expect(listed.total).toEqual(amounts(panel(endOfUtcDay(day)).map((books, i) => books - before[i])))
			for (const { held } of HINT_BOOKS) {
				expect([...listed.dated, ...listed.regular].reduce((sum, line) => sum + line.amounts[held], 0)).toBe(listed.total[held])
			}
		}
	})

	it("names each source, and splits at a banner's end", () => {
		const source = bookSource(read(NEAR).payouts)
		const names = (day: string) => {
			const { dated, regular } = dayRewards(source, new Date(day))
			return { dated: dated.map(({ name }) => name), regular: regular.map(({ name }) => name) }
		}
		expect(names("2027-01-02")).toEqual({ dated: [], regular: ["Friend Point Exchange", "Gold Cleat Exchange", "Silver Cleat Exchange"] })
		expect(names("2027-01-18")).toEqual({ dated: ["Uma Outing"], regular: [] })
		expect(names("2027-04-05")).toEqual({ dated: [], regular: ["Training pass"] })
		expect(names("2027-05-24")).toEqual({ dated: ["Limited transfer event"], regular: ["Transfer requests"] })
		const split = dayRewards(source, new Date("2027-02-20"), [{ at: new Date("2027-02-20T21:59:59Z"), banner: "Banner 1", counted: false }])
		expect(split.dated).toEqual([])
		expect(split.after.map(({ lines }) => lines.map(({ name }) => name))).toEqual([["Late story"]])
	})

	it("adds the paid pass to the free one on one line", () => {
		const { regular } = dayRewards(bookSource(read(FAR).payouts), new Date("2028-01-05"))
		expect(regular).toMatchObject([{ name: "Training pass", amounts: amounts([13, 13, 7, 10]) }])
	})
})
