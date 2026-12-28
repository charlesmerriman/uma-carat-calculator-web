/**
 * What one day pays (utils/dayRewards.ts), and that the day view, the chart's
 * line, a row and its breakdown all read one number for one date.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { rowBreakdown, type BreakdownInputs } from "../components/carat-calculator/rowBreakdown"
import { DEFAULT_CONSTANTS } from "../constants/gameConstants"
import { projectBannerResources } from "../hooks/useBannerResources"
import { DEFAULT_GUEST_STATS } from "../services/guestMigration"
import type { AnniversaryEvent, ChampionsMeetingRank, ClubRank, IncomeLedgerRow, TeamTrialsRank, UserPlannedBanner, UserPlannedPurchase, UserStats } from "../types"
import { FORECAST_MAX_SAMPLES, buildCaratForecast, type CaratForecast } from "../utils/caratForecast"
import { dayRewards as listDay, incomeSource, type DayCut, type DayRewards } from "../utils/dayRewards"
import { createIncomeProjection, projectionWalkOrder, type IncomeBreakdown, type IncomePart, type IncomeProjection } from "../utils/incomeProjection"
import { LEDGER_CURRENCIES } from "../utils/incomeWindows"
import { addUtcDays, endOfUtcDay } from "../utils/utcDates"

const CLOCK = "2026-12-22T18:00:00Z"
beforeEach(() => vi.useFakeTimers({ toFake: ["Date"], now: new Date(CLOCK) }))
afterEach(() => vi.useRealTimers())

const event = (date: string, name: string, extra: Partial<IncomeLedgerRow> = {}): IncomeLedgerRow => ({
	date, kind: "event", source_id: 1, name, is_predicted: false, event_number: null, carats: 0,
	uma_tickets: 0, support_tickets: 0, ssr_shards: 0, ssr_crystals: 0, sr_shards: 0, sr_crystals: 0, ...extra,
})

// 2027-01-18 is the plan's example: one story event paying four balances, a Legend Race, and a Monday.
const LEDGER = [
	event("2026-12-24T22:00:00Z", "Gift", { carats: 1500 }),
	event("2027-01-12T21:59:59Z", "Champions Meeting", { kind: "champions_meeting", source_id: 5, event_number: 20 }),
	event("2027-01-18T22:00:00Z", "Dodgeball Deathmatch", { source_id: 2, carats: 540, uma_tickets: 2, support_tickets: 2, ssr_shards: 3 }),
	event("2027-01-18T15:00:00Z", "17th Legend Race", { source_id: 3, carats: 250, ssr_shards: 1 }),
	event("2027-01-20T22:00:00Z", "Four days", { source_id: 4, carats: 400,
		payouts: ["2027-01-20T22:00:00Z", "2027-01-21T22:00:00Z", "2027-01-22T22:00:00Z", "2027-01-23T22:00:00Z"], day_carats: [100, 100, 100, 100] }),
	event("2028-05-01T22:00:00Z", "Far", { source_id: 6, carats: 700 }),
]
const campaign = {
	id: 1, name: "Anniversary", event_type: "anniversary", start_date: "2027-01-15T22:00:00Z", main_start_date: "2027-01-15T22:00:00Z",
	products: [{ id: 7, name: "Pack", product_type: "carat_pack", usd_cost: 9.99, paid_carat_amount: 1000, webstore_multiplier: 1, opens_at: null, jp_cutoff_date: null }],
} as unknown as AnniversaryEvent

const banner = (id: number, start: string, end: string, pulls: number) => ({
	id, number_of_pulls: pulls, reserved_copies: 0,
	banner_uma: {
		id, name: `Banner ${id}`, admin_comments: "", umas: [], free_pulls: 0, is_recommended: false,
		banner_timeline: { id, name: `Banner ${id}`, start_date: start, end_date: end },
	},
}) as unknown as UserPlannedBanner

const read = (banners: UserPlannedBanner[], extra: Partial<UserStats> = {}) => {
	const data: BreakdownInputs = {
		userStatsData: {
			...DEFAULT_GUEST_STATS, current_carat: 20_000, club_rank: 1, team_trials_rank: 1, champions_meeting_rank: 1,
			include_purchases_in_projection: true, daily_carat: true, training_pass: true, misc_earnings: true, monthly_shop_tickets: true, ...extra,
		} as UserStats,
		clubRankData: [{ id: 1, name: "Club", income_amount: 3000 }] as ClubRank[],
		teamTrialsRankData: [{ id: 1, name: "TT", income_amount: 375 }] as TeamTrialsRank[],
		championsMeetingRankData: [{ id: 1, name: "CM", income_amount: 1300, uma_ticket_amount: 2, support_ticket_amount: 1, ssr_shard_amount: 5, sr_shard_amount: 3 }] as unknown as ChampionsMeetingRank[],
		leagueOfHeroesRankData: [], anniversaryEventData: [campaign],
		userPlannedPurchaseData: [{ id: 1, product: 7, quantity: 2, target_uma: null, target_support: null }] as unknown as UserPlannedPurchase[],
		incomeLedger: LEDGER, careerPeriods: [], constants: DEFAULT_CONSTANTS, userPlannedBannerData: banners,
	}
	const { rows, backgroundSpends, now } = projectBannerResources(data)
	const projection = createIncomeProjection({ ...data, now })
	const forecast = buildCaratForecast({
		projection, resources: rows, backgroundSpends, walkOrder: projectionWalkOrder(banners, now),
		currentFreeCarats: data.userStatsData.current_carat || 0, currentPaidCarats: data.userStatsData.current_paid_carat || 0,
		currentUmaTickets: data.userStatsData.uma_ticket || 0, currentSupportTickets: data.userStatsData.support_ticket || 0,
	}) as CaratForecast
	return { data, rows, now, projection, forecast }
}

const NEAR = [banner(1, "2027-01-10T22:00:00Z", "2027-01-28T21:59:59Z", 0)]
const DATED = { balances_at: "2026-12-07T18:00:00Z" }
const CAREERS = { careers_enabled: true, careers_per_day: 8, races_per_career: 12, rerolls_per_day: 8 }
const BALANCES = LEDGER_CURRENCIES.map((item) => item.key)
const dayRewards = (projection: Pick<IncomeProjection, "incomeBreakdownTo">, day: Date, cuts?: DayCut[]) => listDay(incomeSource(projection), day, cuts)
const utc = (day: string) => new Date(`${day}T12:00:00Z`)
const names = (lines: DayRewards["dated"]) => lines.map((line) => line.name)
/** What the line holds at the end of a day. */
const heldOn = (forecast: CaratForecast, day: Date) => {
	const point = forecast.points.find((p) => p.t === endOfUtcDay(day).getTime())
	if (!point) throw new Error(`no point on ${day.toISOString()}`)
	return point
}

describe("what one day pays", () => {
	it("lists an event once, with every balance it pays into", () => {
		const day = dayRewards(read(NEAR).projection, utc("2027-01-18"))
		// By the time they pay, not by the ledger's order.
		expect(names(day.dated)).toEqual(["17th Legend Race", "Dodgeball Deathmatch"])
		expect(day.dated[1].amounts).toEqual({ freeCarats: 540, paidCarats: 0, umaTickets: 2, supportTickets: 2, ssrShards: 3 })
		expect(names(day.regular)).toContain("Daily carats")
		expect(day.total.ssrShards).toBe(4)
		// The daily carat pack pays paid carats each day it is on, or the column is not there.
		expect(day.balances.map((balance) => balance.key)).toEqual(BALANCES.filter((key) => Math.abs(day.total[key]) > 0))
	})

	it("has a purchase on its day, and an event that pays over four days a share on each", () => {
		const { projection } = read(NEAR)
		expect(names(dayRewards(projection, utc("2027-01-15")).dated)).toEqual(["Anniversary: 2x Pack"])
		expect(dayRewards(projection, utc("2027-01-15")).dated[0].amounts.paidCarats).toBe(2000)
		for (const day of ["2027-01-20", "2027-01-21", "2027-01-22", "2027-01-23"]) {
			expect(dayRewards(projection, utc(day)).dated.map((line) => line.amounts.freeCarats)).toEqual([100])
		}
		expect(dayRewards(projection, utc("2027-01-24")).dated).toEqual([])
	})

	it.each([["no date set", {}], ["a set balance date", DATED], ["careers counted", CAREERS]])("adds up line by line and day by day to the engine's answer (%s)", (_, extra) => {
		const { projection } = read(NEAR, extra)
		const start = projection.incomeTo(endOfUtcDay(projection.today))
		const running = Object.fromEntries(BALANCES.map((key) => [key, start[key]]))
		for (let offset = 1; offset <= 120; offset++) {
			const at = addUtcDays(projection.today, offset)
			const day = dayRewards(projection, at)
			for (const key of BALANCES) {
				const lines = [...day.dated, ...day.regular].reduce((sum, line) => sum + line.amounts[key], 0)
				expect(lines, `${at.toISOString()} ${key}`).toBeCloseTo(day.total[key], 6)
				running[key] += day.total[key]
				expect(running[key]).toBeCloseTo(projection.incomeTo(endOfUtcDay(at))[key], 6)
			}
		}
	})

	it("lists a part that takes carats away, and one whose entries don't come to it as one line", () => {
		const part = (key: string, kind: IncomePart["kind"], freeCarats: number, entries?: IncomePart["entries"]): IncomePart =>
			({ key, kind, freeCarats, paidCarats: 0, umaTickets: 0, supportTickets: 0, ssrShards: 0, ssrCrystals: 0, entries })
		const answer = (parts: IncomePart[]): IncomeBreakdown => ({
			parts, totals: { freeCarats: parts.reduce((sum, item) => sum + item.freeCarats, 0), paidCarats: 0, usdSpent: 0, umaTickets: 0, supportTickets: 0, ssrShards: 0, ssrCrystals: 0 },
		})
		const entry = { name: "Half", at: utc("2027-01-02"), kind: "event", eventKind: null, sourceId: 1, freeCarats: 50, paidCarats: 0, umaTickets: 0, supportTickets: 0, ssrShards: 0, ssrCrystals: 0 }
		const day = dayRewards({
			incomeBreakdownTo: (end) => answer(end > utc("2027-01-02")
				? [part("daily", "recurring", 300), part("careers", "recurring", -450), part("events", "dated", 80, [entry])]
				: [part("daily", "recurring", 200), part("careers", "recurring", -200), part("events", "dated", 0, [])]),
		}, utc("2027-01-02"))
		expect(day.regular.map((line) => line.amounts.freeCarats)).toEqual([100, -250])
		expect(day.dated).toMatchObject([{ name: "Event rewards", amounts: { freeCarats: 80 } }])
		expect(day.total.freeCarats).toBe(-70)
	})
})

describe("one number for one date", () => {
	it.each([["no date set", {}], ["a set balance date", DATED], ["careers counted", CAREERS]])("the chart rises by what the day view says (%s)", (_, extra) => {
		const { projection, forecast } = read(NEAR, extra)
		for (let offset = 1; offset <= 50; offset++) {
			const at = addUtcDays(projection.today, offset)
			const day = dayRewards(projection, at).total
			const now = heldOn(forecast, at)
			const before = heldOn(forecast, addUtcDays(at, -1))
			expect(now.value - before.value, at.toISOString()).toBeCloseTo(day.freeCarats, 6)
			expect(now.paid - before.paid).toBeCloseTo(day.paidCarats, 6)
			expect(now.umaTickets - before.umaTickets).toBeCloseTo(day.umaTickets, 6)
			expect(now.supportTickets - before.supportTickets).toBeCloseTo(day.supportTickets, 6)
		}
	})

	it("a step of three days holds three days", () => {
		const { projection, forecast } = read([banner(1, "2029-05-01T22:00:00Z", "2029-05-20T21:59:59Z", 0)])
		const [, first, second] = forecast.points
		expect(second.t - first.t).toBe(3 * 86_400_000)
		expect(forecast.points.length).toBeLessThanOrEqual(FORECAST_MAX_SAMPLES + 10)
		const days = [1, 2, 3].map((offset) => dayRewards(projection, addUtcDays(new Date(first.t), offset)).total.freeCarats)
		expect(second.value - first.value).toBeCloseTo(days[0] + days[1] + days[2], 6)
	})

	// A banner's last day: its row is read at 21:59:59, the day ends two hours later, and its pulls come off between.
	it.each([["no date set", {}], ["a set balance date", DATED]])("a row, its breakdown, its dot and the days around it agree (%s)", (_, extra) => {
		const banners = [banner(1, "2027-01-02T22:00:00Z", "2027-01-18T21:59:59Z", 60), banner(2, "2027-01-18T22:00:00Z", "2027-02-01T21:59:59Z", 60)]
		const { data, rows, now, projection, forecast } = read(banners, extra)
		forecast.markers.forEach((dot) => {
			const card = rowBreakdown(dot.index, data, rows, now)?.sides.carats
			expect(card?.agrees).toBe(true)
			expect(card?.total).toBe(rows[dot.index].freeCarats)
			expect(dot.before).toBe(rows[dot.index].freeCarats)

			const lastDay = new Date(dot.t)
			const spent = rows[dot.index].freeCaratsSpent
			expect(spent).toBeGreaterThan(0)
			const paid = dayRewards(projection, lastDay).total.freeCarats
			const eve = heldOn(forecast, addUtcDays(lastDay, -1)).value
			expect(heldOn(forecast, lastDay).value).toBeCloseTo(eve + paid - spent, 6)
			// What the row leaves out of its own last day: whatever pays after 21:59:59.
			const afterTheEnd = projection.incomeTo(endOfUtcDay(lastDay)).freeCarats - projection.incomeTo(lastDay).freeCarats
			expect(eve + paid - afterTheEnd).toBeCloseTo(dot.before, 6)
		})
		// The Dodgeball event pays at 22:00 on the first banner's last day: on that day's list, not in its row.
		const last = new Date(forecast.markers[0].t)
		expect(projection.incomeTo(endOfUtcDay(last)).freeCarats - projection.incomeTo(last).freeCarats).toBe(540)
	})

	// The row stops at 21:59:59; the day's list goes on, and says which lines came after.
	it.each([["no date set", {}], ["a set balance date", DATED], ["careers counted", CAREERS]])("what is listed before a banner's end is what its row counts (%s)", (_, extra) => {
		const { projection, forecast, rows } = read([banner(1, "2027-01-02T22:00:00Z", "2027-01-18T21:59:59Z", 0)], extra)
		const dot = forecast.markers[0]
		const cut: DayCut = { at: new Date(dot.t), banner: "Banner 1", counted: false }
		const day = dayRewards(projection, cut.at, [cut])
		expect(day.after).toHaveLength(1)
		expect(day.after[0].banners).toEqual([{ name: "Banner 1", counted: false }])
		expect(names(day.after[0].lines)).toEqual(["Dodgeball Deathmatch"])
		expect(names(day.dated)).toEqual(["17th Legend Race"])

		const before = [...day.dated, ...day.regular].reduce((sum, line) => sum + line.amounts.freeCarats, 0)
		const eve = heldOn(forecast, addUtcDays(cut.at, -1)).value
		expect(eve + before).toBeCloseTo(rows[dot.index].freeCarats, 6)
		// Splitting the day moves lines, and no figure.
		const whole = dayRewards(projection, cut.at)
		expect(day.total).toEqual(whole.total)
		expect(day.balances).toEqual(whole.balances)
		expect(whole.after).toEqual([])
		expect(before + 540).toBeCloseTo(whole.total.freeCarats, 6)
	})

	it("splits the day only at rows counted inside it, and only where something pays after them", () => {
		const { projection } = read(NEAR)
		const cut = (at: string, banner: string, counted = false): DayCut => ({ at: new Date(at), banner, counted })
		const cuts = [
			cut("2027-01-18T21:59:59Z", "B"), cut("2027-01-18T12:00:00Z", "A", true), cut("2027-01-18T21:59:59Z", "C"), cut("2027-01-18T21:59:59Z", "B"),
			cut("2027-01-18T22:30:00Z", "Late"), cut("2027-01-17T21:59:59Z", "Eve"),
		]
		const day = dayRewards(projection, utc("2027-01-18"), cuts)
		expect(day.dated).toEqual([])
		expect(day.after.map((later) => [later.banners.map((item) => item.name), names(later.lines)])).toEqual([[["A"], ["17th Legend Race"]], [["B", "C"], ["Dodgeball Deathmatch"]]])
	})
})
