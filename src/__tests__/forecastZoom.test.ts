/**
 * The forecast's Zoom: part of a plan (buildCaratForecast's `view`) holds the
 * same numbers as all of it, and a remembered answer (rememberIncome) is the
 * answer. Two years of plan, so the whole chart has a point every second day.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { DEFAULT_CONSTANTS } from "../constants/gameConstants"
import { projectBannerResources } from "../hooks/useBannerResources"
import { DEFAULT_GUEST_STATS } from "../services/guestMigration"
import type { ClubRank, IncomeLedgerRow, TeamTrialsRank, UserPlannedBanner, UserStats } from "../types"
import { buildCaratForecast, type CaratForecast, type ForecastView } from "../utils/caratForecast"
import { dayRewards, incomeSource } from "../utils/dayRewards"
import { createIncomeProjection, projectionWalkOrder, rememberIncome } from "../utils/incomeProjection"
import { addUtcDays, endOfUtcDay } from "../utils/utcDates"

beforeEach(() => vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-22T18:00:00Z") }))
afterEach(() => vi.useRealTimers())

const at = (iso: string) => new Date(iso).getTime()
const banner = (id: number, start: string, end: string, pulls: number) => ({
	id, number_of_pulls: pulls, reserved_copies: 0,
	banner_uma: {
		id, name: `Banner ${id}`, admin_comments: "", umas: [], free_pulls: 0, is_recommended: false,
		banner_timeline: { id, name: `Banner ${id}`, start_date: `${start}T22:00:00Z`, end_date: `${end}T21:59:59Z` },
	},
}) as unknown as UserPlannedBanner

const BANNERS = [
	banner(1, "2027-01-10", "2027-01-28", 80),
	// Runs around the next one, so its pulls come off early, on the inner one's last day.
	banner(2, "2027-05-01", "2027-06-20", 60),
	banner(3, "2027-05-10", "2027-05-25", 40),
	banner(4, "2028-11-01", "2028-11-20", 50),
]
const gift = (date: string, carats: number): IncomeLedgerRow => ({
	date, kind: "event", source_id: 1, name: "Gift", is_predicted: false, event_number: null, carats,
	uma_tickets: 1, support_tickets: 0, ssr_shards: 0, ssr_crystals: 0, sr_shards: 0, sr_crystals: 0,
})

const read = (extra: Partial<UserStats> = {}) => {
	const data = {
		userStatsData: { ...DEFAULT_GUEST_STATS, current_carat: 30_000, club_rank: 1, team_trials_rank: 1, daily_carat: true, ...extra } as UserStats,
		clubRankData: [{ id: 1, name: "Club", income_amount: 3000 }] as ClubRank[],
		teamTrialsRankData: [{ id: 1, name: "TT", income_amount: 375 }] as TeamTrialsRank[],
		championsMeetingRankData: [], leagueOfHeroesRankData: [], anniversaryEventData: [], userPlannedPurchaseData: [],
		incomeLedger: [gift("2027-01-12T22:00:00Z", 1500), gift("2027-06-01T15:00:00Z", 700)],
		careerPeriods: [], constants: DEFAULT_CONSTANTS, userPlannedBannerData: BANNERS,
	}
	const { rows, backgroundSpends, now } = projectBannerResources(data)
	const projection = createIncomeProjection({ ...data, now })
	const build = (view?: ForecastView, by = projection) => buildCaratForecast({
		projection: by, resources: rows, backgroundSpends, walkOrder: projectionWalkOrder(BANNERS, now),
		currentFreeCarats: 30_000, currentUmaTickets: 0, view,
	}) as CaratForecast
	return { rows, projection, build }
}
const days = (from: string, to: string): ForecastView => ({ from: new Date(`${from}T00:00:00Z`), to: new Date(`${to}T00:00:00Z`) })
const CAREERS = { careers_enabled: true, careers_per_day: 8, races_per_career: 12, rerolls_per_day: 8 }
const DATED = { balances_at: "2026-12-07T18:00:00Z" }

describe("part of the forecast", () => {
	it.each([["no date set", {}], ["a set balance date", DATED], ["careers counted", CAREERS]])("has a point a day, each the whole plan's number (%s)", (_, extra) => {
		const { projection, build } = read(extra)
		const whole = build()
		const part = build(days("2027-05-20", "2027-08-20"))
		// The end of the day before, then every day.
		expect(part.start).toBe(at("2027-05-19T23:59:59.999Z"))
		expect(part.end).toBe(at("2027-08-20T23:59:59.999Z"))
		for (let day = new Date(part.start); day.getTime() <= part.end; day = addUtcDays(day, 1)) {
			expect(part.points.filter((point) => point.t === day.getTime())).toHaveLength(1)
		}
		const inside = whole.points.filter((point) => point.t >= part.start && point.t <= part.end)
		expect(inside.length).toBeGreaterThan(40)
		for (const point of inside) {
			const { marker: _dot, ...numbers } = point
			const same = part.points.filter((other) => other.t === point.t).map(({ marker: _other, ...rest }) => rest)
			expect(same).toContainEqual(numbers)
		}
		// And the days in between rise by what the day view lists.
		const held = (iso: string) => part.points.find((point) => point.t === endOfUtcDay(new Date(iso)).getTime())!.value
		expect(held("2027-06-01T00:00:00Z") - held("2027-05-31T00:00:00Z")).toBeCloseTo(dayRewards(incomeSource(projection), new Date("2027-06-01T00:00:00Z")).total.freeCarats, 6)
	})

	it("still has everything spent before it taken off", () => {
		const { rows, projection, build } = read()
		const part = build(days("2027-03-01", "2027-04-01"))
		expect(part.markers).toEqual([])
		expect(rows[0].freeCaratsSpent).toBeGreaterThan(0)
		expect(part.points[0].value).toBeCloseTo(30_000 + projection.incomeTo(new Date(part.start)).freeCarats - rows[0].freeCaratsSpent, 6)
	})

	it("keeps its own banners, each dot still on its own vertex", () => {
		const { rows, build } = read()
		const part = build(days("2027-05-20", "2027-08-20"))
		expect(part.markers.map((marker) => marker.index)).toEqual([2, 1])
		part.points.forEach((point) => {
			if (point.marker !== undefined) expect(point.t).toBe(part.markers[point.marker].t)
		})
		expect(part.points.filter((point) => point.marker !== undefined)).toHaveLength(2)
		// Banner 2's drop is inside too, on banner 3's last day: joined to its dot.
		const outer = part.markers[1]
		expect(part.points[outer.chargedEarly!.point!].t).toBe(part.markers[0].t)
		expect(outer.before).toBe(rows[1].freeCarats)
	})

	it("leaves the dashed line off a dot whose drop was before the part", () => {
		const outer = read().build(days("2027-06-10", "2027-08-20")).markers[0]
		expect(outer.index).toBe(1)
		expect(outer.chargedEarly).toMatchObject({ by: 2 })
		expect(outer.chargedEarly).not.toHaveProperty("point")
	})

	it("starts where the plan does, and stops where it does, when asked for more", () => {
		const { build } = read()
		const whole = build()
		const part = build(days("2020-01-01", "2040-01-01"))
		expect(part).toEqual(whole)
		expect(build(days("2020-01-01", "2027-02-01")).start).toBe(whole.start)
	})
})

describe("rememberIncome", () => {
	it("answers as the projection does, asks it once a date, and forgets nothing but itself", () => {
		const { projection, build } = read()
		const incomeTo = vi.fn(projection.incomeTo)
		const remembered = rememberIncome({ ...projection, incomeTo })
		const view = days("2027-05-20", "2027-08-20")
		expect(build(view, remembered)).toEqual(build(view))
		const asked = incomeTo.mock.calls.length
		expect(build(view, remembered)).toEqual(build(view))
		expect(incomeTo).toHaveBeenCalledTimes(asked)
		const end = new Date("2027-06-01T23:59:59.999Z")
		expect(remembered.incomeBreakdownTo(end)).toEqual(projection.incomeBreakdownTo(end))
		expect(remembered.now).toBe(projection.now)
		// Another projection, a set balance date here, has answers of its own.
		expect(rememberIncome(read(DATED).projection).incomeTo(end).freeCarats).toBeGreaterThan(remembered.incomeTo(end).freeCarats)
	})
})
