/**
 * The date the balances are from (UserStats.balances_at). The tables of Designs
 * 1 and 6 in notes/planner-dates-plan.md are the cases here: 10,000 carats typed
 * on Dec 7, a banner ending Jan 28, and only the daily login unless a case says so.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { rowBreakdown } from '../components/carat-calculator/rowBreakdown'
import type { BreakdownInputs } from '../components/carat-calculator/rowBreakdown'
import { traceFor } from '../components/carat-calculator/incomeTraces'
import { DEFAULT_CONSTANTS } from '../constants/gameConstants'
import { averageMonthlyIncome } from '../hooks/useAverageMonthlyIncome'
import { projectBannerResources } from '../hooks/useBannerResources'
import { DEFAULT_GUEST_STATS } from '../services/guestMigration'
import type { BannerUma, ChampionsMeetingRank, CountTo, IncomeLedgerRow, UserPlannedBanner, UserStats } from '../types'
import { bannerRowFigures } from '../utils/bannerRowFigures'
import { buildCaratForecast } from '../utils/caratForecast'
import { countedAt, createIncomeProjection, projectionWalkOrder } from '../utils/incomeProjection'

const DEC_7 = '2026-12-07T18:00:00Z'
const DEC_22 = '2026-12-22T18:00:00Z'
const JAN_10 = '2027-01-10T22:00:00Z'
const JAN_28 = '2027-01-28T21:59:59Z'

const openedOn = (clock: string) => vi.setSystemTime(new Date(clock))

beforeEach(() => {
	vi.useFakeTimers({ toFake: ['Date'], now: new Date(DEC_22) })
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

/** Every reader, each finding its own start the way the screen's do. */
const everyReader = (data: BreakdownInputs) => {
	const { rows, backgroundSpends, now } = projectBannerResources(data)
	const projection = createIncomeProjection({ ...data, now })
	const forecast = buildCaratForecast({
		projection, resources: rows, backgroundSpends,
		walkOrder: projectionWalkOrder(data.userPlannedBannerData, now),
		currentFreeCarats: data.userStatsData.current_carat,
		currentPaidCarats: data.userStatsData.current_paid_carat,
	})
	return { rows, now, projection, forecast }
}

const january = (extra: Partial<UserPlannedBanner> = {}) => uma(1, JAN_10, JAN_28, 0, 0, extra)
/** What the January banner's row reads. */
const reads = (balances_at: string | null, ledger: IncomeLedgerRow[] = [], extra: Partial<UserStats> = {}) =>
	projectBannerResources(inputs([january()], stats({ current_carat: 10_000, balances_at, ...extra }), ledger)).rows[0].freeCarats

describe('a balance typed on Dec 7 and never touched', () => {
	const dec12Gift = [gift('2026-12-12T22:00:00Z', 1500)]

	it.each([
		['2026-12-07T18:00:00Z', 15_170, 16_670],
		['2026-12-10T18:00:00Z', 14_730, 16_230],
		['2026-12-14T18:00:00Z', 14_340, 14_340],
		['2026-12-21T18:00:00Z', 13_670, 13_670],
	])('opened %s: drifts to %i (%i with a gift on the 12th) without a date, and stays put with one', (clock, undated, withGift) => {
		openedOn(clock)
		expect([reads(null), reads(null, dec12Gift)]).toEqual([undated, withGift])
		expect([reads(DEC_7), reads(DEC_7, dec12Gift)]).toEqual([15_170, 16_670])
	})

	it('counts careers from the date, not from the visit', () => {
		// 8 a day, 12 races, 8 rerolls: 90 carats a day, on the 52 resets from Dec 7 at 18:00 to Jan 28.
		const careers = { careers_enabled: true, careers_per_day: 8, races_per_career: 12, rerolls_per_day: 8 }
		for (const clock of ['2026-12-07T18:00:00Z', '2026-12-21T18:00:00Z']) {
			openedOn(clock)
			expect(reads(DEC_7, [], careers) - reads(DEC_7)).toBe(-52 * 90)
		}
	})

	it('counts a gift by the instant of the date, not its day', () => {
		expect(reads('2026-12-12T00:00:00Z', dec12Gift) - 10_000).toBe(6_040)
		expect(reads('2026-12-12T23:59:59Z', dec12Gift) - 10_000).toBe(4_540)
	})

	it('counts the first month of other earnings, and the packs, from the date', () => {
		expect(reads(DEC_7, [], { misc_earnings: true }) - 10_000).toBe(6_490)
		expect(reads('2026-12-21T18:00:00Z', [], { misc_earnings: true }) - 10_000).toBe(4_150)
		// Re-bought every 30 days: Jan 6 from Dec 7 (and Feb 5, too late), Jan 20 from Dec 21.
		const paid = (at: string, end: string) =>
			projectBannerResources(inputs([uma(1, DEC_7, end)], stats({ balances_at: at, daily_carat: true }))).rows[0].paidCarats
		expect([paid(DEC_7, '2027-01-07T21:59:59Z'), paid('2026-12-21T18:00:00Z', '2027-01-07T21:59:59Z')]).toEqual([500, 0])
	})
})

describe('what was typed, and which day it is from (Design 1)', () => {
	// 600 pulls on a banner with 120 free, 100,000 carats held on Dec 1. "Other income left
	// out" in the plan's table, so the daily login is taken off again.
	const ends = (balance: number, balances_at: string, pulls: number, freeLeft: number | null) => {
		const row = uma(1, '2026-12-01T22:00:00Z', '2026-12-25T21:59:59Z', pulls, 120, { free_pulls_left: freeLeft })
		const { rows: [result], projection } = everyReader(inputs([row], stats({ current_carat: balance, balances_at })))
		return result.freeCarats - result.freeCaratsSpent - projection.incomeTo(new Date('2026-12-25T21:59:59Z')).freeCarats
	}

	it.each([
		['all from Dec 1', 100_000, '2026-12-01T22:00:00Z', 600, null, 28_000],
		['all from Dec 8', 58_000, '2026-12-08T14:00:00Z', 250, 50, 28_000],
		['the balance from Dec 1, the pulls from Dec 8', 100_000, '2026-12-01T22:00:00Z', 250, 50, 70_000],
	] as const)('%s', (_, balance, date, pulls, freeLeft, left) => {
		expect(ends(balance, date, pulls, freeLeft)).toBe(left)
	})
})

describe('a banner that ended Dec 10 with 200 pulls planned, seen on Dec 22', () => {
	const ended = uma(1, '2026-12-01T22:00:00Z', '2026-12-10T21:59:59Z', 200)
	const later = uma(2, JAN_10, JAN_28, 10)
	const seen = (balances_at: string | null) => {
		const data = inputs([ended, later], stats({ current_carat: 50_000, balances_at }))
		const { rows, now, forecast } = everyReader(data)
		return {
			later: rows[1].freeCarats,
			passed: bannerRowFigures(ended, rows[0], { tickets: false, paid: false }, false, now).bannerHasEnded,
			dots: forecast!.markers.map((marker) => marker.index),
			breakdown: rowBreakdown(1, data, rows, now)!.sides.carats,
			own: rowBreakdown(0, data, rows, now),
		}
	}

	it.each([
		['no date', null, 53_570],
		['a date after it ended', '2026-12-14T12:00:00Z', 54_340],
	])('costs nothing with %s', (_, date, carats) => {
		const result = seen(date)
		expect(result).toMatchObject({ later: carats, passed: true, dots: [1], own: null })
		expect(result.breakdown).toMatchObject({ agrees: true, spentTotal: 0 })
	})

	it('costs its 30,000 with a date before it ended, and is an ordinary row', () => {
		const result = seen('2026-12-07T12:00:00Z')
		expect(result).toMatchObject({ later: 25_170, passed: false, dots: [0, 1] })
		expect(result.breakdown).toMatchObject({ agrees: true, spentTotal: 30_000 })
		expect(result.own!.sides.carats.agrees).toBe(true)
	})

	it('goes by the instant: a banner is over the second it closes, whatever the day', () => {
		const figures = (at: string) => bannerRowFigures(ended, projectBannerResources(inputs([ended], stats())).rows[0], { tickets: false, paid: false }, false, new Date(at))
		expect(figures('2026-12-10T21:59:59Z').bannerHasEnded).toBe(false)
		expect(figures('2026-12-10T22:00:00Z')).toMatchObject({ bannerHasEnded: true, maxPossiblePulls: 'Passed' })
	})

	it("leaves an outer banner's drop at its own end once the banner inside it is over", () => {
		const outer = uma(3, '2026-12-01T21:00:00Z', JAN_28, 20)
		const data = inputs([outer, ended], stats({ current_carat: 50_000 }))
		const { rows, forecast, now } = everyReader(data)
		expect(forecast!.markers).toHaveLength(1)
		expect(forecast!.markers[0]).toMatchObject({ index: 0, before: rows[0].freeCarats })
		expect(forecast!.markers[0].chargedEarly).toBeUndefined()
		expect(forecast!.points[0].value).toBe(50_000 + createIncomeProjection({ ...data, now }).incomeTo(new Date('2026-12-22T00:00:00Z')).freeCarats)
	})
})

describe('race payouts under a set date', () => {
	const RANK = {
		id: 5, name: 'Gold', income_amount: 1000, uma_ticket_amount: 0, support_ticket_amount: 0, ssr_shard_amount: 0, sr_shard_amount: 0,
	} as unknown as ChampionsMeetingRank
	const cm = [gift('2026-12-12T15:00:00Z', 0, { kind: 'champions_meeting', source_id: 9 })]
	const withCm = (balances_at: string | null) => {
		const base = stats({ balances_at, champions_meeting_rank: 5 })
		const rowOf = (ledger: IncomeLedgerRow[]) => projectBannerResources({ ...inputs([january()], base, ledger), championsMeetingRankData: [RANK] }).rows[0].freeCarats
		return rowOf(cm) - rowOf([])
	}

	it('count from its exact instant, where no date still counts one paid earlier the same day', () => {
		openedOn('2026-12-12T18:00:00Z')
		expect(withCm(null)).toBe(1000)
		expect(withCm('2026-12-12T18:00:00Z')).toBe(0)
		expect(withCm('2026-12-12T14:00:00Z')).toBe(1000)
		// The next day the clock has healed itself; the dated answer never changed.
		openedOn('2026-12-13T18:00:00Z')
		expect(withCm(null)).toBe(0)
		expect(withCm('2026-12-12T18:00:00Z')).toBe(0)
		expect(withCm('2026-12-12T14:00:00Z')).toBe(1000)
	})
})

describe('every reader starts from the same date', () => {
	const ledger = [
		gift('2026-12-12T22:00:00Z', 1500),
		gift('2026-12-30T22:00:00Z', 900, { source_id: 2 }),
	]
	const plan = (balances_at: string | null) => inputs([
		uma(1, '2026-12-01T22:00:00Z', '2026-12-18T21:59:59Z', 40),
		uma(2, '2026-12-15T22:00:00Z', '2026-12-29T21:59:59Z', 30),
		january({ number_of_pulls: 20 }),
	], stats({ current_carat: 20_000, balances_at, misc_earnings: true, daily_carat: true, monthly_shop_tickets: true }), ledger)

	it('the rows, the chart, the breakdown and the trace agree on a set date', () => {
		const data = plan(DEC_7)
		const { rows, now, forecast } = everyReader(data)
		expect(now.toISOString()).toBe('2026-12-07T18:00:00.000Z')
		expect(forecast!.start).toBe(Date.parse('2026-12-07T00:00:00Z'))
		expect(forecast!.markers.map((marker) => marker.index)).toEqual([0, 1, 2])
		forecast!.markers.forEach((marker) => expect(marker.before).toBeCloseTo(rows[marker.index].freeCarats, 6))
		for (const index of [0, 1, 2]) {
			expect(rowBreakdown(index, data, rows, now)!.sides.carats).toMatchObject({ agrees: true, total: rows[index].freeCarats })
			// And left to find the start themselves.
			expect(rowBreakdown(index, data, rows)).toEqual(rowBreakdown(index, data, rows, now))
			expect(traceFor(String(index), data)).toEqual(traceFor(String(index), data, now))
		}
		expect(traceFor('0', data)!.breakdown.totals.freeCarats).toBe(rows[0].freeCarats - 20_000)
	})

	it('and read what they read on that day, tiles included', () => {
		const dated = everyReader(plan(DEC_7)).rows
		const tiles = averageMonthlyIncome(plan(DEC_7))
		openedOn(DEC_7)
		expect(dated).toEqual(everyReader(plan(null)).rows)
		expect(tiles).toEqual(averageMonthlyIncome(plan(null)))
		expect(traceFor('monthly', plan(DEC_7))).toEqual(traceFor('monthly', plan(null)))
	})

	it('no date is the clock, whether it is empty, missing, or still ahead', () => {
		const { balances_at: _none, ...missing } = plan(null).userStatsData
		const now = everyReader(plan(null)).rows
		expect(everyReader({ ...plan(null), userStatsData: missing }).rows).toEqual(now)
		expect(everyReader(plan('2099-01-01T00:00:00Z')).rows).toEqual(now)
	})
})

describe('a set date on a row that is counted to an earlier one', () => {
	const paid = { current_carat: 20_000, current_paid_carat: 3_000, discounted_paid_pulls: true }
	const running = (count_to: CountTo | null) => uma(1, '2026-12-01T22:00:00Z', '2026-12-25T21:59:59Z', 150, 120, { count_to })
	const next = january({ number_of_pulls: 10 })
	const at = (balances_at: string | null, count_to: CountTo | null) => {
		const data = inputs([running(count_to), next], stats({ ...paid, balances_at }))
		const { rows, now, forecast } = everyReader(data)
		for (const index of [0, 1]) {
			const model = rowBreakdown(index, data, rows, now)
			if (model) expect(model.sides.carats).toMatchObject({ agrees: true, total: rows[index].freeCarats })
		}
		forecast!.markers.forEach((marker) => expect(marker.before).toBeCloseTo(rows[marker.index].freeCarats, 6))
		const [entry] = projectionWalkOrder(data.userPlannedBannerData, now)
		return { row: rows[0], next: rows[1], counted: countedAt(entry).toISOString(), dots: forecast!.markers.map((marker) => marker.index) }
	}

	it('dated before the start: income up to the start, one daily paid pull', () => {
		const { row, counted } = at('2026-11-28T18:00:00Z', 'start')
		expect(counted).toBe('2026-12-01T22:00:00.000Z')
		expect(row.dailyPullsAllowed).toBe(1)
		expect(row.freeCarats).toBeGreaterThan(20_000)
	})

	it('dated after the start: what was held on that date, one daily paid pull', () => {
		const { row, counted } = at(DEC_7, 'start')
		expect(counted).toBe('2026-12-07T18:00:00.000Z')
		expect(row).toMatchObject({ freeCarats: 20_000, paidCarats: 3_000, dailyPullsAllowed: 1 })
	})

	it('dated mid-banner and counted to the end of its free pulls: income from the date to then', () => {
		const { row, counted } = at(DEC_7, 'free_pulls')
		// 120 free pulls at 10 a day: the last ten come at the reset on Dec 12.
		expect(counted).toBe('2026-12-12T15:00:00.000Z')
		// Dec 1 to Dec 12, one a day.
		expect(row.dailyPullsAllowed).toBe(12)
		const free = createIncomeProjection(inputs([], stats({ balances_at: DEC_7 }))).incomeTo(new Date(counted)).freeCarats
		expect(row.freeCarats).toBe(20_000 + free)
	})

	it('still charges it when its start was before the date and its end was not, and never when the banner was over', () => {
		openedOn('2027-01-02T18:00:00Z')
		// 70 of the 120 free pulls are out by Dec 7, so 80 to pay for: one at the
		// daily discount, the other 79 from free carats.
		for (const count_to of ['start', null] as const) expect(at(DEC_7, count_to).dots).toEqual([0, 1])
		expect(at(DEC_7, 'start').row.freeCaratsSpent).toBe(79 * 150)
		const without = projectBannerResources(inputs([next], stats({ ...paid, balances_at: DEC_7 }))).rows[0].freeCarats
		expect(without - at(DEC_7, 'start').next.freeCarats).toBe(79 * 150)
		// Over by now, with no date: its pulls are in the balance already.
		const undated = projectBannerResources(inputs([next], stats(paid))).rows[0].freeCarats
		for (const count_to of ['start', 'free_pulls', null] as const) {
			expect(at(null, count_to)).toMatchObject({ dots: [1], next: { freeCarats: undated } })
		}
	})
})

describe('daily pulls on banners outside the plan', () => {
	const other = uma(7, '2026-12-05T22:00:00Z', '2026-12-20T21:59:59Z').banner_uma as BannerUma
	const spends = (balances_at: string | null, banners: UserPlannedBanner[]) => projectBannerResources({
		...inputs(banners, stats({ current_paid_carat: 5_000, daily_pulls_other_uma_banners: true, balances_at })),
		umaBannerData: [other],
	}).backgroundSpends

	it('are taken from the date on, so one that has ended since still costs its days', () => {
		expect(spends(null, [january()])).toEqual([])
		// Dec 7 to Dec 20.
		expect(spends(DEC_7, [january()])[0]).toMatchObject({ pulls: 14, paidCarats: 700 })
	})

	it('never come off at the end of a planned banner that was over by the date', () => {
		const over = uma(3, '2026-12-05T23:00:00Z', '2026-12-08T21:59:59Z')
		const [spend] = spends('2026-12-10T12:00:00Z', [over, january()])
		expect(spend.at.toISOString()).toBe('2026-12-20T21:59:59.000Z')
	})
})
