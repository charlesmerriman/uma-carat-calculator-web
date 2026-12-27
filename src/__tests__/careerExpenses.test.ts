import { describe, expect, it } from 'vitest'
import { DEFAULT_CONSTANTS } from '../constants/gameConstants'
import { averageMonthlyIncome } from '../hooks/useAverageMonthlyIncome'
import type { CareerPeriod, UserStats } from '../types'
import type { CalculationConstants } from '../types/constants'
import {
	averagePaidRaces, careerDay, careerDayName, careerExpenses, careerSettings, ordinaryDay, wholeCarats,
} from '../utils/careerExpenses'
import { miscEarningsMonthly } from '../utils/cumulativeIncome'
import { createIncomeProjection } from '../utils/incomeProjection'

/**
 * Two players to follow through the file. A runs 8 careers a day, 12 races in
 * each, with 1 reroll. B runs 3 a day, 21 races in each, with none.
 */
const careers = (perDay: number, races: number, rerolls: number, extra: Partial<UserStats> = {}) => ({
	careers_enabled: true, careers_per_day: perDay, races_per_career: races, rerolls_per_career: rerolls, ...extra,
}) as UserStats
const A = careers(8, 12, 1)
const B = careers(3, 21, 0)

const withFreeTp = (career_free_tp_per_day: number): CalculationConstants => ({ ...DEFAULT_CONSTANTS, career_free_tp_per_day })
const NONE_FREE = withFreeTp(0)
const SOME_FREE = withFreeTp(144)

const half = (start: string, end: string): CareerPeriod => ({ kind: 'tp', value: 15, start, end })
const rewards = (value: number, start: string, end: string): CareerPeriod => ({ kind: 'rewards', value, start, end })

describe('races that pay on an average day, at 5% each and 20 at most', () => {
	it.each([
		[0, 0], [12, 0.6], [60, 3], [88, 4.4], [290, 14.3607], [435, 18.9574], [580, 19.9326],
	])('%i races: %f', (races, average) => {
		expect(averagePaidRaces(races, 5, 20)).toBeCloseTo(average, 4)
	})

	it('never passes the limit, even at the most the boxes take', () => {
		expect(averagePaidRaces(100 * 99, 5, 20)).toBeCloseTo(20, 9)
		expect(averagePaidRaces(100, 100, 20)).toBe(20)
		expect(averagePaidRaces(100, 0, 20)).toBe(0)
	})
})

describe('one day', () => {
	const net = (stats: UserStats, k: CalculationConstants, careerTp: number, rewardPercent: number) =>
		wholeCarats(1, careerDay(careerSettings(stats, k, [])!, k, { careerTp, rewardPercent }).net)

	// The kind of day, then A and B with no TP counted as free, then with 144 a day.
	it.each([
		['ordinary', 30, 100, -138, -15, -90, 15],
		['half TP', 15, 100, -98, 0, -50, 15],
		['double rewards', 30, 200, -116, 0, -68, 30],
		['half TP and double rewards', 15, 200, -76, 15, -28, 30],
		['half TP and triple rewards', 15, 300, -54, 30, -6, 45],
	])('%s', (_, careerTp, rewardPercent, a, b, aFree, bFree) => {
		expect([A, B].map((stats) => net(stats, NONE_FREE, careerTp, rewardPercent))).toEqual([a, b])
		expect([A, B].map((stats) => net(stats, SOME_FREE, careerTp, rewardPercent))).toEqual([aFree, bFree])
	})

	// Not 22 exactly: 88 races do pass the limit once in a very long while.
	it('says what is spent and what is won', () => {
		const day = (stats: UserStats, k: CalculationConstants) => careerDay(careerSettings(stats, k, [])!, k, ordinaryDay(k))
		expect(day(A, NONE_FREE)).toMatchObject({ spent: 160 })
		expect(day(A, NONE_FREE).won).toBeCloseTo(22, 6)
		expect(day(A, SOME_FREE).spent).toBe(112)
		expect(day(B, SOME_FREE).spent).toBe(0)
	})

	it("a career's first race never pays, and one with no races wins nothing", () => {
		for (const races of [0, 1]) expect(careerDay(careerSettings(careers(8, races, 0), NONE_FREE, [])!, NONE_FREE, ordinaryDay(NONE_FREE)).won).toBe(0)
	})
})

describe('a banner ending Feb 10, from balances typed on Dec 27 at 18:00 UTC', () => {
	const now = new Date('2026-12-27T18:00:00Z')
	const end = new Date('2027-02-10T21:59:59Z')
	const holidays = [
		half('2026-11-21T22:00:00Z', '2027-01-06T21:59:59Z'),
		rewards(200, '2026-11-21T22:00:00Z', '2027-01-06T21:59:59Z'),
	]
	const january = ['2027-01-18T22:00:00Z', '2027-02-07T21:59:59Z'] as const
	const halfOnly = [...holidays, half(...january)]
	const halfAndDouble = [...halfOnly, rewards(200, ...january)]

	it('is 45 days of three kinds', () => {
		const days = careerExpenses(A, NONE_FREE, halfOnly, now).stretchesTo(end)
		expect(days.map((stretch) => [stretch.days, careerDayName(stretch, NONE_FREE)[1], stretch.carats])).toEqual([
			[15, 'ordinary days', -2_070],
			[20, 'days at half TP', -1_960],
			[10, 'days at half TP with double rewards', -760],
		])
	})

	it.each([
		['no free TP, January at half TP', NONE_FREE, halfOnly, -4_790, -75],
		['no free TP, January with double rewards too', NONE_FREE, halfAndDouble, -4_350, 225],
		['144 free TP, January at half TP', SOME_FREE, halfOnly, -2_630, 825],
		['144 free TP, January with double rewards too', SOME_FREE, halfAndDouble, -2_190, 1_125],
	])('%s', (_, k, periods, a, b) => {
		expect([A, B].map((stats) => careerExpenses(stats, k, periods, now).caratsTo(end))).toEqual([a, b])
	})

	it('can be lower for a later date, and higher', () => {
		const feb20 = new Date('2027-02-20T21:59:59Z')
		const later = (stats: UserStats, k: CalculationConstants) => {
			const { caratsTo } = careerExpenses(stats, k, halfOnly, now)
			return caratsTo(feb20) - caratsTo(end)
		}
		expect([later(A, NONE_FREE), later(B, SOME_FREE)]).toEqual([-1_380, 150])
	})
})

describe('which days count', () => {
	const daysTo = (now: string, end: string, periods: CareerPeriod[] = []) =>
		careerExpenses(A, NONE_FREE, periods, new Date(now)).stretchesTo(new Date(end))
			.map(({ days, careerTp, rewardPercent }) => [days, careerTp, rewardPercent])

	it('counts the daily resets, 15:00 UTC, from the balances to the date', () => {
		expect(daysTo('2026-12-27T14:59:59Z', '2026-12-28T14:59:59Z')).toEqual([[1, 30, 100]])
		expect(daysTo('2026-12-27T15:00:00Z', '2026-12-28T15:00:00Z')).toEqual([[2, 30, 100]])
		expect(daysTo('2026-12-27T15:00:01Z', '2026-12-28T14:59:59Z')).toEqual([])
		expect(daysTo('2026-12-27T18:00:00Z', '2026-12-20T18:00:00Z')).toEqual([])
	})

	it('counts days inside two periods of a kind once: 30 and 30 that share 5 are 55', () => {
		const periods = [
			half('2027-03-01T00:00:00Z', '2027-03-30T23:00:00Z'),
			half('2027-03-26T00:00:00Z', '2027-04-24T23:00:00Z'),
		]
		expect(daysTo('2027-02-28T18:00:00Z', '2027-04-24T21:59:59Z', periods)).toEqual([[55, 15, 100]])
	})

	it('gives the better of two that overlap', () => {
		const month = ['2027-03-01T00:00:00Z', '2027-03-30T23:00:00Z'] as const
		const periods = [rewards(300, '2027-03-10T00:00:00Z', '2027-03-12T23:00:00Z'), rewards(200, ...month), half(...month), { ...half(...month), value: 10 }]
		expect(daysTo('2027-02-28T18:00:00Z', '2027-03-30T21:59:59Z', periods)).toEqual([[27, 10, 200], [3, 10, 300]])
	})

	it('reads a balance date in the past, inside a period that is over', () => {
		expect(daysTo('2026-12-01T00:00:00Z', '2026-12-12T00:00:00Z', [half('2026-11-20T22:00:00Z', '2026-12-06T21:59:59Z')]))
			.toEqual([[5, 30, 100], [6, 15, 100]])
	})
})

describe('when there is nothing to count', () => {
	const total = (stats: UserStats, periods: CareerPeriod[] | null = []) =>
		careerExpenses(stats, NONE_FREE, periods, new Date('2027-01-01T00:00:00Z')).caratsTo(new Date('2027-02-01T00:00:00Z'))

	it('is 0 switched off, with no careers a day, and on an API without the settings', () => {
		expect([total({ ...A, careers_enabled: false }), total(careers(0, 12, 1)), total({} as UserStats)]).toEqual([0, 0, 0])
	})

	it('is 0 with careers closed to the visitor, whatever is saved', () => {
		expect(total(A)).toBeLessThan(0)
		expect(total(A, null)).toBe(0)
	})

	it('reads no more rerolls than the game allows, and leaves the saved count alone', () => {
		const many = careers(8, 12, 3)
		expect(careerSettings(many, NONE_FREE, [])?.rerollsPerCareer).toBe(1)
		expect(careerSettings(many, { ...NONE_FREE, career_max_rerolls: 3 }, [])?.rerollsPerCareer).toBe(3)
		expect(many.rerolls_per_career).toBe(3)
	})
})

describe("the careers in the site's misc earnings estimate", () => {
	const k: CalculationConstants = { ...DEFAULT_CONSTANTS, misc_earnings_monthly: 2_700, misc_earnings_career_share_monthly: 900 }
	const now = new Date('2027-01-01T00:00:00Z')
	const end = new Date('2027-05-01T00:00:00Z')
	const ranks = { clubRankData: [], teamTrialsRankData: [], championsMeetingRankData: [], leagueOfHeroesRankData: [], incomeLedger: [], careerPeriods: [] as CareerPeriod[] | null }
	const misc = (stats: UserStats, careerPeriods: CareerPeriod[] | null = []) =>
		createIncomeProjection({ ...ranks, careerPeriods, anniversaryEventData: [], userPlannedPurchaseData: [], constants: k, now, userStatsData: { ...stats, misc_earnings: true } })
			.incomeBreakdownTo(end).parts.find((part) => part.key === 'misc_earnings')!

	it('come off only while careers are counted, and never off a number the player typed', () => {
		const usual = misc({ ...A, careers_enabled: false }).freeCarats
		expect(misc(A).freeCarats).toBe((usual / 90) * 60)
		expect(misc(careers(0, 0, 0)).freeCarats).toBe(usual)
		expect(misc({ ...A, custom_misc_earnings_monthly: 2_700 }).freeCarats).toBe(usual)
		// Nor while careers are closed to the visitor.
		expect(misc(A, null).freeCarats).toBe(usual)
		// Admin mode's working follows it.
		expect(misc(A).working?.terms[0].each).toBe(60)
	})

	it('never goes below 0', () => {
		expect(miscEarningsMonthly(null, { ...k, misc_earnings_career_share_monthly: 9_000 }, true)).toBe(0)
	})

	it('come off the monthly tiles as well', () => {
		const tiles = (share: number) => averageMonthlyIncome({
			...ranks, constants: { ...k, misc_earnings_career_share_monthly: share }, userStatsData: { ...A, misc_earnings: true },
		}, now).carats
		expect(tiles(900)).toBeLessThan(tiles(0))
	})
})
