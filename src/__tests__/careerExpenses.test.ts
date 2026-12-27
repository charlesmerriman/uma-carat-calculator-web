import { describe, expect, it } from 'vitest'
import { DEFAULT_CONSTANTS } from '../constants/gameConstants'
import { averageMonthlyIncome } from '../hooks/useAverageMonthlyIncome'
import type { CareerPeriod, UserStats } from '../types'
import type { CalculationConstants } from '../types/constants'
import {
	averagePaidRaces, careerDay, careerDayName, careerExpenses, careerSettings, ordinaryDay, wholeCarats,
} from '../utils/careerExpenses'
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

/** The site's constants: 144 free TP a day. And the same with none, for what the free TP changes. */
const SOME_FREE = DEFAULT_CONSTANTS
const NONE_FREE: CalculationConstants = { ...DEFAULT_CONSTANTS, career_free_tp_per_day: 0 }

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

	it('spends the free TP before any carat', () => {
		expect(DEFAULT_CONSTANTS.career_free_tp_per_day).toBe(144)
		const spent = (stats: UserStats) => careerDay(careerSettings(stats, SOME_FREE, [])!, SOME_FREE, ordinaryDay(SOME_FREE)).spent
		// 90 TP, then 180: the first 144 of either are free.
		expect([spent(careers(3, 20, 0)), spent(careers(3, 20, 1))]).toEqual([0, 12])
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

	it('names a day by how much of the TP it takes', () => {
		const name = (careerTp: number, rewardPercent = 100) => careerDayName({ careerTp, rewardPercent }, SOME_FREE)[1]
		expect([name(30), name(15), name(10), name(10, 200), name(20)]).toEqual([
			'ordinary days', 'days at half TP', 'days at 1/3 TP', 'days at 1/3 TP with double rewards', 'days at 20 TP',
		])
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

describe('misc earnings', () => {
	const now = new Date('2027-01-01T00:00:00Z')
	const inputs = (stats: UserStats) => ({
		clubRankData: [], teamTrialsRankData: [], championsMeetingRankData: [], leagueOfHeroesRankData: [], incomeLedger: [],
		careerPeriods: [], constants: { ...DEFAULT_CONSTANTS, misc_earnings_monthly: 2_700 }, userStatsData: { ...stats, misc_earnings: true },
	})

	it('are paid in full beside careers: none of the estimate is careers', () => {
		const misc = (stats: UserStats) =>
			createIncomeProjection({ ...inputs(stats), anniversaryEventData: [], userPlannedPurchaseData: [], now })
				.incomeBreakdownTo(new Date('2027-05-01T00:00:00Z')).parts.find((part) => part.key === 'misc_earnings')!
		// 120 days, the first 30 paying nothing.
		expect(misc(A)).toEqual(misc({ ...A, careers_enabled: false }))
		expect(misc(A).freeCarats).toBe(90 * 90)
		// The tiles count them the same way: careers are the only difference.
		const tiles = (stats: UserStats) => averageMonthlyIncome(inputs(stats), now).carats
		expect(tiles(A)).toBeLessThan(tiles({ ...A, careers_enabled: false }))
	})
})
