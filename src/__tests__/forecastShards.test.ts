/**
 * The forecast's Shards view against what the page already says: the SSR line
 * is the rows' own crystals and shards, the SR chart is the Uncap Crystals
 * panel's, and the day view lists what the two rise by.
 */
import { renderHook } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { DEFAULT_CONSTANTS } from "../constants/gameConstants"
import { projectBannerResources } from "../hooks/useBannerResources"
import { useUncapCrystals } from "../hooks/useUncapCrystals"
import { DEFAULT_GUEST_STATS } from "../services/guestMigration"
import type { ChampionsMeetingRank, IncomeLedgerRow, LeagueOfHeroesRank, UserPlannedBanner, UserStats } from "../types"
import {
	buildCaratForecast, buildPullSeries, buildShardSeries, formatCrystals, formatSsr,
	type CaratForecast, type ForecastView,
} from "../utils/caratForecast"
import { dayRewards, shardSource } from "../utils/dayRewards"
import { createIncomeProjection, projectionWalkOrder } from "../utils/incomeProjection"
import { createUncapCount } from "../utils/uncapCrystals"
import { addUtcDays, endOfUtcDay } from "../utils/utcDates"

beforeEach(() => vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-22T18:00:00Z") }))
afterEach(() => vi.useRealTimers())

const PER = DEFAULT_CONSTANTS.shards_per_crystal
const reward = (date: string, name: string, extra: Partial<IncomeLedgerRow>): IncomeLedgerRow => ({
	date, kind: "event", source_id: 1, name, is_predicted: false, event_number: null, carats: 0,
	uma_tickets: 0, support_tickets: 0, ssr_shards: 0, ssr_crystals: 0, sr_shards: 0, sr_crystals: 0, ...extra,
})
const LEDGER = [
	reward("2026-12-20T22:00:00Z", "Before now", { ssr_shards: 9, sr_shards: 9 }),
	reward("2027-01-05T22:00:00Z", "Story", { source_id: 2, ssr_shards: 14, sr_shards: 30 }),
	// Pays on the first banner's last day, after its row is counted.
	reward("2027-01-20T22:00:00Z", "Anniversary", { source_id: 3, ssr_crystals: 2, sr_crystals: 1, ssr_shards: 5 }),
	reward("2027-02-10T22:00:00Z", "Champions Meeting", { source_id: 4, kind: "champions_meeting", event_number: 21 }),
	reward("2027-03-08T22:00:00Z", "SR only", { source_id: 5, sr_shards: 45 }),
	reward("2027-04-20T15:00:00Z", "Race", { source_id: 6, ssr_shards: 3 }),
]
/** Its SSR shards on day 3 (`shards_at`), its last day on `date`. */
const LEAGUE = reward("2027-03-28T22:00:00Z", "League", { source_id: 7, kind: "league_of_heroes", event_number: 7, shards_at: "2027-03-22T22:00:00Z", tickets_at: "2027-03-23T22:00:00Z" })

const support = (id: number, start: string, end: string, copies: number, extra: Partial<UserPlannedBanner> = {}) => ({
	id, number_of_pulls: 0, reserved_copies: copies,
	banner_support: {
		id, name: `Banner ${id}`, admin_comments: "", support_cards: [], free_pulls: 0, is_recommended: false,
		banner_timeline: { id, name: `Banner ${id}`, start_date: `${start}T22:00:00Z`, end_date: `${end}T21:59:59Z` },
	},
	...extra,
}) as unknown as UserPlannedBanner

const PLAIN = [support(1, "2027-01-10", "2027-01-20", 1), support(2, "2027-02-01", "2027-02-20", 3), support(3, "2027-04-01", "2027-05-01", 0)]
// 1 runs around 2, so the engine charges it first and its crystals come off at 2's end.
const NESTED = [support(1, "2027-01-02", "2027-02-20", 2), support(2, "2027-01-10", "2027-01-20", 1), support(3, "2027-04-01", "2027-05-01", 1)]
const DATED = { balances_at: "2026-12-07T18:00:00Z" }

const read = (banners: UserPlannedBanner[], extra: Partial<UserStats> = {}, incomeLedger = LEDGER) => {
	const userStatsData = {
		...DEFAULT_GUEST_STATS, current_carat: 20_000, ssr_crystals: 1, ssr_shards: 11, sr_crystals: 2, sr_shards: 4,
		champions_meeting_rank: 1, league_of_heroes_rank: 1, training_pass: true, ...extra,
	} as UserStats
	const rank = { id: 1, name: "Rank", income_amount: 1300, uma_ticket_amount: 1, support_ticket_amount: 1, ssr_shard_amount: 6, sr_shard_amount: 17 }
	const data = {
		userStatsData, clubRankData: [], teamTrialsRankData: [],
		championsMeetingRankData: [rank] as unknown as ChampionsMeetingRank[],
		leagueOfHeroesRankData: [rank] as unknown as LeagueOfHeroesRank[],
		anniversaryEventData: [], userPlannedPurchaseData: [], incomeLedger, careerPeriods: [],
		constants: DEFAULT_CONSTANTS, userPlannedBannerData: banners,
	}
	const { rows, backgroundSpends, now } = projectBannerResources(data)
	const projection = createIncomeProjection({ ...data, now })
	const uncap = createUncapCount({ ...data, now })
	const forecastOf = (view?: ForecastView) => buildCaratForecast({
		projection, resources: rows, backgroundSpends, walkOrder: projectionWalkOrder(banners, now), currentFreeCarats: 20_000, view,
		uncap: { crystals: userStatsData.ssr_crystals, shards: userStatsData.ssr_shards, shardsPerCrystal: PER },
	}) as CaratForecast
	const forecast = forecastOf()
	const panel = (end: Date) => renderHook(() =>
		useUncapCrystals(userStatsData, incomeLedger, data.championsMeetingRankData, data.leagueOfHeroesRankData, end.toISOString(), DEFAULT_CONSTANTS)).result.current
	return { rows, projection, uncap, forecast, forecastOf, series: buildShardSeries(forecast, uncap.uncapTo, PER), panel }
}
type Read = ReturnType<typeof read>
/** Every row's crystals as one number of shards, the way the line counts them. */
const rowShards = ({ rows }: Read, index: number) => rows[index].ssrCrystals * PER + rows[index].ssrShards
const at = (day: string) => new Date(`${day}T21:59:59Z`).getTime()
const ssrAt = ({ series }: Read, t: number) => series.filter((point) => point.t === t).map((point) => point.ssrShards)

describe("the SSR line", () => {
	// From the set date on, the 9 shards of "Before now" are still to come.
	it.each([["no date set", {}, 5], ["a set balance date", DATED, 14]])("meets each row's crystals and shards and drops by what it takes (%s)", (_, extra, shards) => {
		const plan = read(PLAIN, extra)
		// Held 1 and 11, then 14 more: 2 and 5.
		expect(plan.rows[0]).toMatchObject({ ssrCrystals: 2, ssrShards: shards, reservedFunding: { crystals: 1, unfunded: 0 } })
		expect(plan.rows[1].reservedFunding.crystals).toBe(3)
		expect(plan.forecast.markers.map((marker) => marker.index)).toEqual([0, 1, 2])
		for (const { index, t, crystals } of plan.forecast.markers) {
			const taken = plan.rows[index].reservedFunding.crystals
			// Arrives by itself, then drops: a third value would be a correction.
			expect(ssrAt(plan, t)).toEqual(taken > 0 ? [rowShards(plan, index), rowShards(plan, index) - taken * PER] : [rowShards(plan, index)])
			expect(crystals).toEqual(taken > 0 ? { before: rowShards(plan, index), taken } : undefined)
		}
		expect(plan.series.flatMap((point) => (point.dot ? [point.dot.index] : []))).toEqual([0, 1])
	})

	it("takes an outer banner's crystals off at the inner one's end, and floats its dot", () => {
		const plan = read(NESTED)
		expect(plan.rows.map((row) => row.reservedFunding.crystals)).toEqual([2, 0, 1])
		const [inner, outer, last] = plan.forecast.markers
		expect([inner.index, outer.index, last.index]).toEqual([1, 0, 2])
		// The inner row has the outer one's two crystals taken off already.
		expect(ssrAt(plan, at("2027-01-20"))).toEqual([rowShards(plan, 1) + 2 * PER, rowShards(plan, 1), rowShards(plan, 1)])
		expect(outer.chargedEarly).toMatchObject({ t: at("2027-01-20"), by: 1 })
		// It took no carats, so the other views have no drop to join its dot to.
		expect(outer.chargedEarly?.point).toBeUndefined()
		expect(plan.series[outer.chargedEarly!.crystalPoint!]).toMatchObject({ t: at("2027-01-20"), ssrShards: rowShards(plan, 1) + 2 * PER })
		const dot = plan.series.find((point) => point.dot === outer)
		expect(dot?.float).toBe(rowShards(plan, 0) / PER)
		expect(dot?.ssrShards).toBe(rowShards(plan, 0) - 2 * PER)
		// And the one after both is met with no correction.
		expect(ssrAt(plan, last.t)).toEqual([rowShards(plan, 2), rowShards(plan, 2) - PER])
	})

	it("shows a row left out of the projection with what it would take, and takes nothing", () => {
		const plan = read([support(1, "2027-01-10", "2027-01-20", 1, { excluded_from_projection: true }), PLAIN[1]])
		expect(plan.forecast.markers[0]).toMatchObject({ excluded: true, crystals: { taken: 1 } })
		expect(ssrAt(plan, plan.forecast.markers[0].t)).toEqual([rowShards(plan, 0)])
		expect(ssrAt(plan, plan.forecast.markers[1].t)[0]).toBe(rowShards(plan, 1))
	})

	it("only rises on a plan that spends no crystals", () => {
		const plan = read([support(1, "2027-01-10", "2027-05-20", 0)])
		expect(plan.series.some((point) => point.dot)).toBe(false)
		plan.series.forEach((point, i) => {
			if (i > 0) expect(point.ssrShards).toBeGreaterThanOrEqual(plan.series[i - 1].ssrShards)
			const { ssrCrystals, ssrShards } = plan.panel(new Date(point.t))
			// Nothing taken, so it is the panel's SSR too, on every day.
			if (point.t > plan.forecast.start) expect(point.ssrShards).toBe(ssrCrystals * PER + ssrShards)
		})
	})

	it("agrees with the panel on a banner ending between a League of Heroes' shards and its last day", () => {
		const plan = read([support(1, "2027-03-10", "2027-03-25", 0)], {}, [...LEDGER, LEAGUE])
		const { ssrCrystals, ssrShards } = plan.panel(new Date(at("2027-03-25")))
		expect(ssrAt(plan, at("2027-03-25"))).toEqual([rowShards(plan, 0)])
		expect(rowShards(plan, 0)).toBe(ssrCrystals * PER + ssrShards)
	})

	it("has the same numbers zoomed in, and what was taken before stays taken", () => {
		const plan = read(NESTED)
		const view = plan.forecastOf({ from: new Date("2027-02-10T00:00:00Z"), to: new Date("2027-04-30T00:00:00Z") })
		const part = buildShardSeries(view, plan.uncap.uncapTo, PER)
		for (const point of part.filter((point) => point.t < at("2027-05-01"))) expect(ssrAt(plan, point.t)).toContain(point.ssrShards)
		// The drop is before the part shown: the dot stays, without its dashed line.
		expect(view.markers[0].chargedEarly).toBeDefined()
		expect(view.markers[0].chargedEarly?.crystalPoint).toBeUndefined()
	})

	it("changes nothing in the other two views", () => {
		const bare = NESTED.map((banner) => ({ ...banner, reserved_copies: 0 }))
		const settings = { pullCost: 150, fullPricePaidPulls: false, spendTickets: true }
		const drawn = (banners: UserPlannedBanner[]) => {
			const { forecast } = read(banners)
			const pulls = buildPullSeries(forecast, [], banners, settings)
			// A crystal's drop is a second vertex on the spot in these views.
			const line = forecast.points.map((p, i) => [p.t, p.value, p.paid, p.umaTickets, p.supportTickets, pulls[i].uma, pulls[i].support].join())
			return line.filter((vertex, i) => vertex !== line[i - 1])
		}
		expect(drawn(NESTED)).toEqual(drawn(bare))
	})
})

describe("the SR chart", () => {
	it.each([["no date set", {}], ["a set balance date", DATED]])("is the Uncap Crystals panel's answer on every date it draws (%s)", (_, extra) => {
		const { series, panel } = read(NESTED, extra, [...LEDGER, LEAGUE])
		for (const { t, sr, srHeight } of series) {
			expect(sr).toEqual(panel(new Date(t)))
			expect(srHeight).toBeCloseTo(sr.srCrystals + sr.srShards / 20, 10)
		}
		expect(series[series.length - 1].srHeight).toBeGreaterThan(series[0].srHeight)
	})
})

describe("the day view's shards", () => {
	it.each([["no date set", {}], ["a set balance date", DATED]])("come to what the two lines rise by, line by line (%s)", (_, extra) => {
		const plan = read([support(1, "2027-01-10", "2027-05-20", 0)], extra, [...LEDGER, LEAGUE])
		const source = shardSource(plan.projection, plan.uncap)
		const heldOn = (day: Date) => plan.series.find((point) => point.t === endOfUtcDay(day).getTime())!
		for (let offset = 1; offset <= 150; offset++) {
			const day = addUtcDays(plan.projection.today, offset)
			const list = dayRewards(source, day)
			for (const { key } of source.columns) {
				expect([...list.dated, ...list.regular].reduce((sum, line) => sum + line.amounts[key], 0), `${day.toISOString()} ${key}`).toBe(list.total[key])
			}
			const [before, after] = [heldOn(addUtcDays(day, -1)), heldOn(day)]
			expect(after.ssrShards - before.ssrShards).toBe(list.total.ssrCrystals * PER + list.total.ssrShards)
			expect(after.srHeight - before.srHeight).toBeCloseTo(list.total.srCrystals + list.total.srShards / 20, 10)
		}
	})

	it("give a League of Heroes one line, on the day its shards come", () => {
		const plan = read(PLAIN, {}, [...LEDGER, LEAGUE])
		const source = shardSource(plan.projection, plan.uncap)
		const linesOn = (day: string) => dayRewards(source, new Date(day)).dated.filter(({ name }) => name === "League")
		expect(linesOn("2027-03-22T00:00:00Z")).toMatchObject([{ amounts: { ssrShards: 6, srShards: expect.any(Number) } }])
		expect(linesOn("2027-03-22T00:00:00Z")[0].amounts.srShards).toBeGreaterThan(0)
		expect(linesOn("2027-03-28T00:00:00Z")).toEqual([])
	})

	it("name an event once, and put what pays after a banner's end under it", () => {
		const plan = read(PLAIN)
		const source = shardSource(plan.projection, plan.uncap)
		const story = dayRewards(source, new Date("2027-01-05T00:00:00Z"))
		expect(story.dated).toMatchObject([{ name: "Story", amounts: { ssrCrystals: 0, ssrShards: 14, srCrystals: 0, srShards: 30 } }])
		expect(story.balances.map(({ label }) => label)).toEqual(["SSR shards", "SR shards"])

		const day = dayRewards(source, new Date("2027-01-20T00:00:00Z"), [{ at: new Date(at("2027-01-20")), banner: "Banner 1", counted: false }])
		expect(day.dated).toEqual([])
		expect(day.after[0].lines).toMatchObject([{ name: "Anniversary", amounts: { ssrCrystals: 2, ssrShards: 5, srCrystals: 1 } }])
	})
})

describe("crystals in words", () => {
	it("leaves out a part there is none of", () => {
		expect(formatCrystals(3, 17)).toBe("3 crystals, 17 shards")
		expect(formatCrystals(1, 1)).toBe("1 crystal, 1 shard")
		expect(formatCrystals(2, 0)).toBe("2 crystals")
		expect(formatCrystals(0, 0)).toBe("0 shards")
	})
	it("says how far below zero a line is", () => {
		expect(formatSsr(77, 20)).toBe("3 crystals, 17 shards")
		expect(formatSsr(-35, 20)).toBe("Short by 1 crystal, 15 shards")
	})
})
