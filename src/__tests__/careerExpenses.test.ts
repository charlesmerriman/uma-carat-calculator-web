import { describe, expect, it } from 'vitest'
import { DEFAULT_CONSTANTS } from '../constants/gameConstants'
import { averageMonthlyIncome } from '../hooks/useAverageMonthlyIncome'
import type { CareerPeriod, UserStats } from '../types'
import type { CalculationConstants } from '../types/constants'
import {
	averagePaidRaces, careerDay, careerDayName, careerExpenses, careerSettings, ordinaryDay, storedRerollsPerDay, wholeCarats,
} from '../utils/careerExpenses'
import { createIncomeProjection } from '../utils/incomeProjection'

/**
 * Two players to follow through the file. A runs 8 careers a day, 12 races in
 * each, with 8 rerolls. B runs 3 a day, 21 races in each, with none.
 */
const careers = (perDay: number, races: number, rerolls: number, extra: Partial<UserStats> = {}) => ({
	careers_enabled: true, careers_per_day: perDay, races_per_career: races, rerolls_per_day: rerolls, ...extra,
}) as UserStats
const A = careers(8, 12, 8)
const B = careers(3, 21, 0)

/** The site's constants: 144 free TP a day. And the same with none, for what the free TP changes. */
const SOME_FREE = DEFAULT_CONSTANTS
const NONE_FREE: CalculationConstants = { ...DEFAULT_CONSTANTS, career_free_tp_per_day: 0 }

const half = (start: string, end: string): CareerPeriod => ({ kind: 'tp', value: 15, start, end })
const rewards = (value: number, start: string, end: string): CareerPeriod => ({ kind: 'rewards', value, start, end })

/** The two changes that never end, as the API dates them today. */
const PACK_SALE = '2027-12-17T22:00:00Z'
const PACK_STEP = '2028-03-11T22:00:00Z'
const LASTING: CareerPeriod[] = [
	{ kind: 'reroll_pack', value: 0, start: PACK_SALE, end: null },
	{ kind: 'daily_pack_rewards', value: 100, start: PACK_STEP, end: null },
]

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

const usualDay = (stats: UserStats, k: CalculationConstants) => {
	const settings = careerSettings(stats, [])!
	return careerDay(settings, k, ordinaryDay(settings, k, [], new Date('2027-01-01T00:00:00Z')))
}

describe('one day', () => {
	const net = (stats: UserStats, k: CalculationConstants, careerTp: number, rewardPercent: number) =>
		wholeCarats(1, careerDay(careerSettings(stats, [])!, k, { careerTp, rewardPercent, rerolls: stats.rerolls_per_day! }).net)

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
		expect(usualDay(A, NONE_FREE)).toMatchObject({ spent: 160 })
		expect(usualDay(A, NONE_FREE).won).toBeCloseTo(22, 6)
		expect(usualDay(A, SOME_FREE).spent).toBe(112)
		expect(usualDay(B, SOME_FREE).spent).toBe(0)
	})

	it('spends the free TP before any carat', () => {
		expect(DEFAULT_CONSTANTS.career_free_tp_per_day).toBe(144)
		const spent = (stats: UserStats) => usualDay(stats, SOME_FREE).spent
		// 90 TP, then 180: the first 144 of either are free.
		expect([spent(careers(3, 20, 0)), spent(careers(3, 20, 3))]).toEqual([0, 12])
	})

	// Someone who rerolls in 5 of 12 careers, beside nobody's and everybody's.
	it.each([[12, 0, 72], [12, 5, 122], [12, 12, 192], [8, 8, 112]])('%i careers with %i rerolls spend %i carats', (perDay, rerolls, spent) => {
		expect(usualDay(careers(perDay, 12, rerolls), SOME_FREE).spent).toBe(spent)
	})

	it('never halves a reroll', () => {
		const settings = careerSettings(careers(12, 12, 5), [])!
		// 12 x 15 + 5 x 30 = 330 TP, 186 of it bought.
		expect(careerDay(settings, SOME_FREE, { careerTp: 15, rewardPercent: 100, rerolls: 5 }).spent).toBe(62)
	})

	it("a career's first race never pays, and one with no races wins nothing", () => {
		for (const races of [0, 1]) expect(usualDay(careers(8, races, 0), NONE_FREE).won).toBe(0)
	})
})

/**
 * The game's later changes, for two more players: 3 careers a day of 20 races
 * with 3 rerolls, and 8 of 12 races with 8. The figures come from a second
 * calculation, written from the team's words and not from this code: it walks a
 * day career by career and reroll by reroll (notes/expenses-plan.md).
 */
describe('a day after each change that never ends', () => {
	const WEEK = ['2028-05-01T00:00:00Z', '2028-05-07T23:00:00Z'] as const
	const WEEKS: Record<string, CareerPeriod[]> = {
		normal: [], 'half TP': [half(...WEEK)], '1/3 TP': [{ ...half(...WEEK), value: 10 }], double: [rewards(200, ...WEEK)],
		'half + double': [half(...WEEK), rewards(200, ...WEEK)], 'half + triple': [half(...WEEK), rewards(300, ...WEEK)],
	}
	const BEFORE_STEP = LASTING.filter(({ kind }) => kind !== 'daily_pack_rewards')
	const NEITHER = {}
	const REROLL_PACK = { reroll_pack: true }
	const DAILY = { daily_carat: true }
	const BOTH = { reroll_pack: true, daily_carat: true }

	it.each([
		// What is in force, the week, what the player buys, then spent and won for each of the two.
		['today', [], 'normal', BOTH, [12, 14.25], [112, 22]],
		['today', [], 'half TP', BOTH, [0, 14.25], [72, 22]],
		['today', [], '1/3 TP', BOTH, [0, 14.25], [58.67, 22]],
		['today', [], 'double', BOTH, [12, 28.5], [112, 44]],
		['today', [], 'half + double', BOTH, [0, 28.5], [72, 44]],
		['today', [], 'half + triple', BOTH, [0, 42.75], [72, 66]],
		['neither pack', LASTING, 'normal', NEITHER, [12, 14.25], [112, 22]],
		['neither pack', LASTING, 'half TP', NEITHER, [0, 14.25], [72, 22]],
		['the Reroll Pack', LASTING, 'normal', REROLL_PACK, [0, 14.25], [32, 22]],
		['the Reroll Pack', LASTING, 'half TP', REROLL_PACK, [0, 14.25], [0, 22]],
		['the Reroll Pack', LASTING, 'double', REROLL_PACK, [0, 28.5], [32, 44]],
		['the Daily Carat Pack before its step', BEFORE_STEP, 'normal', DAILY, [12, 14.25], [112, 22]],
		["the Daily Carat Pack's step", LASTING, 'normal', DAILY, [12, 28.5], [112, 44]],
		["the Daily Carat Pack's step", LASTING, 'half + triple', DAILY, [0, 57], [72, 88]],
		['both packs', LASTING, 'normal', BOTH, [0, 28.5], [32, 44]],
		['both packs', LASTING, 'half + double', BOTH, [0, 42.75], [0, 66]],
	])('%s, %#: %s', (_, inForce, week, buys, small, large) => {
		// One reset: May 3 2028, long after both.
		const day = (stats: UserStats) => {
			const [stretch, ...others] = careerExpenses(stats, SOME_FREE, [...WEEKS[week], ...inForce], new Date('2028-05-03T10:00:00Z'))
				.stretchesTo(new Date('2028-05-03T21:59:59Z'))
			expect(others).toEqual([])
			return stretch
		}
		for (const [stats, [spent, won]] of [[careers(3, 20, 3, buys), small], [careers(8, 12, 8, buys), large]] as const) {
			expect(day(stats).spent).toBeCloseTo(spent, 2)
			expect(day(stats).won).toBeCloseTo(won, 6)
		}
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

describe('across the days the game changes', () => {
	const DECEMBER = ['2027-12-10T18:00:00Z', '2027-12-25T21:59:59Z'] as const
	const MARCH = ['2028-03-01T18:00:00Z', '2028-03-20T21:59:59Z'] as const
	const BOTH_DATES = [DECEMBER[0], MARCH[1]] as const
	const stretches = (stats: UserStats, [now, end]: readonly [string, string]) =>
		careerExpenses(stats, SOME_FREE, LASTING, new Date(now)).stretchesTo(new Date(end)).map(({ days, carats }) => [days, carats])

	// From the second calculation, a reset at a time: the days and carats of each kind of day.
	it.each([
		['neither pack', {}, DECEMBER, [[15, 34]], [[15, -1_350]]],
		['the Reroll Pack', { reroll_pack: true }, DECEMBER, [[7, 16], [8, 114]], [[7, -630], [8, -80]]],
		['neither pack', {}, MARCH, [[19, 43]], [[19, -1_710]]],
		['the Daily Carat Pack', { daily_carat: true }, MARCH, [[10, 23], [9, 149]], [[10, -900], [9, -612]]],
		['both', { reroll_pack: true, daily_carat: true }, MARCH, [[10, 143], [9, 257]], [[10, -100], [9, 108]]],
		['both', { reroll_pack: true, daily_carat: true }, BOTH_DATES, [[7, 16], [85, 1_211], [9, 257]], [[7, -630], [85, -850], [9, 108]]],
	])('%s, %#', (_, buys, dates, small, large) => {
		expect(stretches(careers(3, 20, 3, buys), dates)).toEqual(small)
		expect(stretches(careers(8, 12, 8, buys), dates)).toEqual(large)
	})

	it('starts on the reset after the change, not before', () => {
		const daysTo = (end: string) => stretches(careers(8, 12, 8, { reroll_pack: true }), ['2027-12-16T18:00:00Z', end])
		expect(daysTo('2027-12-17T21:59:59Z')).toEqual([[1, -90]])
		expect(daysTo('2027-12-18T21:59:59Z')).toEqual([[1, -90], [1, -10]])
	})

	it('names the days so the working adds up', () => {
		const names = careerExpenses(careers(8, 12, 8, { reroll_pack: true, daily_carat: true }), SOME_FREE, LASTING, new Date(BOTH_DATES[0]))
			.stretchesTo(new Date(BOTH_DATES[1])).map((stretch) => careerDayName(stretch, SOME_FREE, true)[1])
		expect(names).toEqual(['ordinary days with 8 rerolls', 'ordinary days with free rerolls', 'days with double rewards and free rerolls'])
		expect(careerDayName({ careerTp: 15, rewardPercent: 400, rerolls: 3 }, SOME_FREE, true)[0]).toBe('day at half TP with quadruple rewards and 3 rerolls')
	})

	it("doesn't count a kind it has never heard of", () => {
		const later = [{ kind: 'something_new', value: 5, start: '2027-01-01T00:00:00Z', end: null }] as unknown as CareerPeriod[]
		const total = (periods: CareerPeriod[]) => careerExpenses(A, SOME_FREE, periods, new Date(DECEMBER[0])).caratsTo(new Date(DECEMBER[1]))
		expect(total(later)).toBe(total([]))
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
		const name = (careerTp: number, rewardPercent = 100) => careerDayName({ careerTp, rewardPercent, rerolls: 0 }, SOME_FREE)[1]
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

	it('counts one reroll per career at most, and leaves the saved number alone', () => {
		const stats = (perDay: number) => careers(perDay, 12, 5)
		expect([12, 5, 3].map((perDay) => careerSettings(stats(perDay), [])!.rerollsPerDay)).toEqual([5, 5, 3])
		expect(stats(3).rerolls_per_day).toBe(5)
	})

	it('reads settings kept from when rerolls were typed per career at the same price', () => {
		const before = (careers_per_day: number, rerolls_per_career: number) => storedRerollsPerDay({ careers_per_day, rerolls_per_career })
		expect([before(8, 1), before(8, 3), before(12, 0), before(0, 1)]).toEqual([8, 8, undefined, 0])
		// A number typed since then wins, 0 included.
		expect(storedRerollsPerDay({ careers_per_day: 8, rerolls_per_career: 1, rerolls_per_day: 0 })).toBe(0)
		expect(storedRerollsPerDay({ careers_per_day: 8 })).toBeUndefined()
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
