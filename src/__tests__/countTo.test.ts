/**
 * A row counted to its banner's start, or to the end of its free pulls
 * (UserPlannedBanner.count_to). The two tables of Design 5 in
 * notes/planner-dates-plan.md are the cases here, so the clock is the one they
 * were worked out on: balances typed on Dec 22, 18:00 UTC.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { rowBreakdown } from '../components/carat-calculator/rowBreakdown'
import type { BreakdownInputs } from '../components/carat-calculator/rowBreakdown'
import { traceFor } from '../components/carat-calculator/incomeTraces'
import { DEFAULT_CONSTANTS } from '../constants/gameConstants'
import { projectBannerResources } from '../hooks/useBannerResources'
import { DEFAULT_GUEST_STATS } from '../services/guestMigration'
import type { BannerUma, CountTo, IncomeLedgerRow, UserPlannedBanner, UserStats } from '../types'
import { plannedCountDate } from '../utils/bannerHelpers'
import { buildCaratForecast } from '../utils/caratForecast'
import { countedAt, createIncomeProjection, projectionWalkOrder } from '../utils/incomeProjection'
import { hasRowOptions, rowCountTo } from '../utils/rowOptions'

const NOW = new Date('2026-12-22T18:00:00Z')

beforeEach(() => {
	vi.useFakeTimers({ toFake: ['Date'], now: NOW })
})
afterEach(() => {
	vi.useRealTimers()
})

/** Every income source off but the daily one, which nothing switches off. */
const stats = (extra: Partial<UserStats> = {}): UserStats => ({
	...DEFAULT_GUEST_STATS,
	daily_carat: false,
	training_pass: false,
	misc_earnings: false,
	monthly_shop_tickets: false,
	discounted_paid_pulls: false,
	full_price_paid_pulls: false,
	club_rank: null,
	team_trials_rank: null,
	champions_meeting_rank: null,
	league_of_heroes_rank: null,
	...extra,
})

const gift = (date: string, carats: number, extra: Partial<IncomeLedgerRow> = {}): IncomeLedgerRow => ({
	date, kind: 'event', source_id: 1, name: 'Gift', is_predicted: false, event_number: null, carats,
	uma_tickets: 0, support_tickets: 0, ssr_shards: 0, ssr_crystals: 0, sr_shards: 0, sr_crystals: 0, ...extra,
})

const uma = (id: number, start: string, end: string, pulls = 0, freePulls = 0, extra: Partial<UserPlannedBanner> = {}) => ({
	id, number_of_pulls: pulls, reserved_copies: 0,
	banner_uma: {
		id, name: `Banner ${id}`, admin_comments: '', umas: [], free_pulls: freePulls, is_recommended: false,
		banner_timeline: { id, name: `Banner ${id}`, start_date: start, end_date: end },
	},
	...extra,
}) as unknown as UserPlannedBanner

const inputs = (banners: UserPlannedBanner[], userStatsData: UserStats, incomeLedger: IncomeLedgerRow[] = []): BreakdownInputs => ({
	userStatsData, incomeLedger, careerPeriods: [], userPlannedBannerData: banners, constants: DEFAULT_CONSTANTS,
	clubRankData: [], teamTrialsRankData: [], championsMeetingRankData: [], leagueOfHeroesRankData: [],
	anniversaryEventData: [], userPlannedPurchaseData: [],
})

const forecastOf = (data: BreakdownInputs) => {
	const { rows, backgroundSpends } = projectBannerResources(data)
	const projection = createIncomeProjection(data)
	return {
		rows,
		forecast: buildCaratForecast({
			projection, resources: rows, backgroundSpends,
			walkOrder: projectionWalkOrder(data.userPlannedBannerData, projection.now),
			currentFreeCarats: data.userStatsData.current_carat,
			currentPaidCarats: data.userStatsData.current_paid_carat,
		})!,
	}
}

const JAN_10 = '2027-01-10T22:00:00Z'
const JAN_28 = '2027-01-28T21:59:59Z'
const COUNT_TO: (CountTo | null)[] = [null, 'start', 'free_pulls']

describe('what a row has earned by the date it is counted to', () => {
	const ledger = [
		gift(JAN_10, 3300),
		gift(JAN_10, 2160, {
			source_id: 2, name: 'Story event', event_kind: 'story', day_carats: [540, 540, 540, 540],
			payouts: [JAN_10, '2027-01-11T15:00:00Z', '2027-01-12T15:00:00Z', '2027-01-13T15:00:00Z'],
		}),
		gift('2027-01-22T22:00:00Z', 1500, { source_id: 3 }),
	]
	const row = (count_to?: CountTo | null) => uma(1, JAN_10, JAN_28, 0, 120, { count_to })

	it.each([
		['start', '2027-01-10T22:00:00.000Z', 5_680],
		['free_pulls', '2027-01-21T15:00:00.000Z', 8_360],
		[null, '2027-01-28T21:59:59.000Z', 10_530],
		[undefined, '2027-01-28T21:59:59.000Z', 10_530],
	] as const)('counted to %s: %s, %i carats', (countTo, date, carats) => {
		const data = inputs([row(countTo)], stats(), ledger)
		expect(countedAt(projectionWalkOrder(data.userPlannedBannerData, NOW)[0]).toISOString()).toBe(date)
		expect(projectBannerResources(data).rows[0].freeCarats).toBe(carats)
	})

	it('counts the gift that comes with the banner, which one second earlier has not', () => {
		const projection = createIncomeProjection({ ...inputs([], stats(), ledger), now: NOW })
		expect(projection.incomeTo(new Date('2027-01-10T21:59:59Z')).freeCarats).toBe(1_840)
		expect(projection.incomeTo(new Date(JAN_10)).freeCarats).toBe(5_680)
	})

	it.each(COUNT_TO)('gives the row, the chart, the breakdown and the trace one number (%s)', (countTo) => {
		const data = inputs([row(countTo), uma(2, '2027-01-30T22:00:00Z', '2027-02-10T21:59:59Z', 10)], stats({ current_carat: 5000 }), ledger)
		const { rows, forecast } = forecastOf(data)
		expect(forecast.markers[0].before).toBe(rows[0].freeCarats)
		expect(forecast.markers[0].t).toBe(countedAt(projectionWalkOrder(data.userPlannedBannerData, NOW)[0]).getTime())
		for (const index of [0, 1]) {
			expect(rowBreakdown(index, data, rows, NOW)!.sides.carats).toMatchObject({ agrees: true, total: rows[index].freeCarats })
		}
		expect(traceFor('0', data, NOW)!.breakdown.totals.freeCarats).toBe(rows[0].freeCarats - 5000)
		expect(traceFor('0', data, NOW)!.end).toBe(rowBreakdown(0, data, rows, NOW)!.end)
	})
})

describe('what counting a row to its start does to the rows around it', () => {
	const ledger = [gift('2027-01-22T22:00:00Z', 1500)]
	const plan = (a: CountTo | null, b: CountTo | null) => inputs([
		uma(1, JAN_10, JAN_28, 200, 0, { count_to: a }),
		uma(2, '2027-01-12T22:00:00Z', '2027-02-01T21:59:59Z', 20, 0, { count_to: b }),
	], stats({ current_carat: 30_000 }), ledger)

	it.each([
		[null, null, 35_070, 233, 5_460, 36],
		['start', null, 31_840, 212, 5_460, 36],
		[null, 'start', 35_070, 233, 2_030, 13],
		['start', 'start', 31_840, 212, 2_030, 13],
	] as const)('A to %s, B to %s: A %i (max %i), B %i (max %i)', (a, b, aCarats, aMax, bCarats, bMax) => {
		const [rowA, rowB] = projectBannerResources(plan(a, b)).rows
		expect([rowA.freeCarats, rowA.maxPossiblePulls]).toEqual([aCarats, aMax])
		expect([rowB.freeCarats, rowB.maxPossiblePulls]).toEqual([bCarats, bMax])
	})

	it("takes A's pulls off the chart at B's dot when only B is counted to its start", () => {
		const { forecast } = forecastOf(plan(null, 'start'))
		const [b, a] = forecast.markers
		expect([b.index, new Date(b.t).toISOString(), b.before, b.after]).toEqual([1, '2027-01-12T22:00:00.000Z', 2_030, -970])
		expect(a.chargedEarly).toMatchObject({ t: b.t, by: 1 })
		// B's instant reads A's drop, then B's dot on the line, then B's own drop.
		expect(forecast.points.filter((point) => point.t === b.t).map((point) => point.value).slice(-2)).toEqual([2_030, -970])
	})
})

describe('the daily paid pulls of a counted row', () => {
	const paidStats = stats({ current_carat: 50_000, current_paid_carat: 3_000, discounted_paid_pulls: true })
	const only = (extra: Partial<UserPlannedBanner>) =>
		projectBannerResources(inputs([uma(1, '2027-01-04T22:00:00Z', JAN_28, 100, 0, extra)], paidStats)).rows[0]

	it.each([
		[null, null, 1_250, 11_250, 25],
		['start', null, 50, 14_850, 1],
		// A number on the row wins over the date, and the box still counts to the window.
		['start', 18, 900, 12_300, 18],
		['start', 40, 1_250, 11_250, 25],
		['start', 0, 0, 15_000, 0],
	] as const)('counted to %s with a limit of %s: %i paid, %i free', (count_to, daily_pulls_to_use, paid, free, pulls) => {
		expect(only({ count_to, daily_pulls_to_use })).toMatchObject({
			paidCaratsSpent: paid, freeCaratsSpent: free, dailyPullsAllowed: pulls, dailyPullDays: 25,
		})
	})

	it('is one for each day up to the last free pulls', () => {
		const [row] = projectBannerResources(inputs([uma(1, JAN_10, JAN_28, 300, 120, { count_to: 'free_pulls' })], paidStats)).rows
		// Jan 10 to Jan 21. The 120 free pulls all count.
		expect(row.dailyPullsAllowed).toBe(12)
		expect(row.maxPullBreakdown.freePulls).toBe(120)
	})
})

describe('a counted date that has passed, or does not exist', () => {
	it('shows what is held now on a running banner, with one daily pull for its start', () => {
		const running = uma(1, '2026-12-15T22:00:00Z', JAN_28, 10, 0, { count_to: 'start' })
		const data = inputs([running], stats({ current_carat: 9_000, current_paid_carat: 500, discounted_paid_pulls: true }))
		const { rows, forecast } = forecastOf(data)
		expect(rows[0]).toMatchObject({ freeCarats: 9_000, dailyPullsAllowed: 1, dailyPullDays: 45 })
		expect(forecast.markers[0].t).toBe(NOW.getTime())
		expect(plannedCountDate(running)!.toISOString()).toBe('2026-12-15T22:00:00.000Z')
	})

	it('leaves an ended banner in the past', () => {
		const ended = uma(1, '2026-12-01T22:00:00Z', '2026-12-10T21:59:59Z', 10, 0, { count_to: 'start' })
		const [entry] = projectionWalkOrder([ended], NOW)
		expect(countedAt(entry)).toEqual(entry.endDate)
		expect(rowBreakdown(0, inputs([ended], stats()), projectBannerResources(inputs([ended], stats())).rows, NOW)).toBeNull()
	})

	it('reads "free_pulls" as the end on a banner with none, and on a step-up', () => {
		const none = uma(1, JAN_10, JAN_28, 0, 0, { count_to: 'free_pulls' })
		const { banner_uma, ...rest } = none
		const stepUp = { ...rest, banner_step_up: { ...(banner_uma as BannerUma), banner_count: 3, max_steps: 15 } } as unknown as UserPlannedBanner
		for (const row of [none, stepUp]) {
			expect([rowCountTo(row), plannedCountDate(row), hasRowOptions(row)]).toEqual([null, null, false])
		}
		expect(plannedCountDate({ ...stepUp, count_to: 'start' })!.toISOString()).toBe('2027-01-10T22:00:00.000Z')
		expect(hasRowOptions({ ...none, count_to: 'start' })).toBe(true)
	})

	it('goes by the free pulls the banner gives, not the ones the player has left', () => {
		const row = uma(1, JAN_10, JAN_28, 0, 120, { count_to: 'free_pulls', free_pulls_left: 10 })
		expect(plannedCountDate(row)!.toISOString()).toBe('2027-01-21T15:00:00.000Z')
	})
})

describe('daily pulls on banners outside the plan, beside a counted row', () => {
	it('come off the chart by the date of the next row, and still reach its real end', () => {
		const other = uma(7, '2027-01-08T22:00:00Z', '2027-01-20T21:59:59Z').banner_uma as BannerUma
		const spendOf = (count_to: CountTo | null) =>
			projectBannerResources({
				...inputs([uma(1, JAN_10, JAN_28, 0, 0, { count_to })], stats({ current_paid_carat: 5_000, daily_pulls_other_uma_banners: true })),
				umaBannerData: [other],
			}).backgroundSpends[0]
		expect([spendOf(null).pulls, spendOf(null).at.toISOString()]).toEqual([13, '2027-01-20T21:59:59.000Z'])
		expect([spendOf('start').pulls, spendOf('start').at.toISOString()]).toEqual([13, '2027-01-10T22:00:00.000Z'])
	})
})
