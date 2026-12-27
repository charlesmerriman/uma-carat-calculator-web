/**
 * Who careers count for (hooks/useCareersAccess.ts): early access only, decided
 * once in CalculatorProvider and read by everything through `careerPeriods`.
 *
 * Every case below loads the same saved careers, 8 a day with 12 races and 1
 * reroll, and reads the same figures the planner draws: a banner row, the
 * monthly tiles and the row's breakdown.
 */

import { useEffect } from 'react'
import { act, render, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { projectBannerResources } from '../hooks/useBannerResources'
import { averageMonthlyIncome } from '../hooks/useAverageMonthlyIncome'
import { AuthContext, type AuthContextType } from '../services/AuthContext'
import { clearAuthToken, setAuthToken } from '../services/authToken'
import { useCalculatorData } from '../services/CalculatorContext'
import { initialCalculatorDataFetch, userCalculatorDataPatch } from '../services/calculatorFetchCalls'
import { CalculatorProvider } from '../services/CalculatorProvider'
import { TestQueryProvider } from '../test/TestQueryProvider'
import { DEFAULT_GUEST_STATS } from '../services/guestMigration'
import { writeGuestPlan } from '../services/guestPlanStore'
import type { BannerUma, CalculatorContextType, CalculatorData, UserStats } from '../types'
import { rowBreakdown } from '../components/carat-calculator/rowBreakdown'

vi.mock('../services/calculatorFetchCalls', async (importOriginal) => ({
	...(await importOriginal<typeof import('../services/calculatorFetchCalls')>()),
	initialCalculatorDataFetch: vi.fn(),
	userCalculatorDataPatch: vi.fn(),
}))
vi.mock('../services/reloadPage', () => ({ reloadPage: vi.fn() }))

const NOW = new Date('2026-12-27T18:00:00Z')
const CAREERS = { careers_enabled: true, careers_per_day: 8, races_per_career: 12, rerolls_per_career: 1 }
const banner = {
	id: 100, name: 'A banner', admin_comments: '', umas: [], free_pulls: 0, is_recommended: false,
	banner_timeline: { id: 100, name: 'A banner', start_date: '2027-01-26T22:00:00Z', end_date: '2027-02-04T21:59:59Z' },
} as unknown as BannerUma
const PERIODS = [{ kind: 'tp', value: 15, start: '2027-01-18T22:00:00Z', end: '2027-02-07T21:59:59Z' }]

/** What the game changes later, for a player who has it all switched on: 3 rerolls and both packs. */
const LATER = new Date('2027-12-10T18:00:00Z')
const EVERYTHING = { ...CAREERS, rerolls_per_career: 3, reroll_pack: true, daily_carat: true }
const LATER_PERIODS = [
	{ kind: 'tp', value: 15, start: '2028-01-18T22:00:00Z', end: '2028-02-07T21:59:59Z' },
	{ kind: 'max_rerolls', value: 3, start: '2027-12-17T22:00:00Z', end: null },
	{ kind: 'reroll_pack', value: 0, start: '2027-12-17T22:00:00Z', end: null },
	{ kind: 'daily_pack_rewards', value: 100, start: '2028-03-11T22:00:00Z', end: null },
]
const laterBanner = { ...banner, banner_timeline: { ...banner.banner_timeline, start_date: '2028-03-11T22:00:00Z', end_date: '2028-03-20T21:59:59Z' } } as BannerUma

const payload = (signedIn: boolean) => ({
	club_rank_data: [], team_trials_rank_data: [], champions_meeting_rank_data: [], league_of_heroes_rank_data: [],
	banner_uma_data: [banner], banner_support_data: [], banner_step_up_data: [], events_data: [], champions_meeting_data: [],
	league_of_heroes_event_data: [], banner_timeline_data: [], anniversary_event_data: [], scenario_data: [],
	user_planned_purchase_data: [], user_step_up_selection_data: [], income_ledger: [], career_periods: PERIODS,
	user_stats_data: signedIn ? { ...DEFAULT_GUEST_STATS, current_carat: 50_000, ...CAREERS } : null,
	user_planned_banner_data: signedIn
		? [{ id: 1, plan: 1, number_of_pulls: 0, reserved_copies: 0, banner_uma: banner, banner_support: null, banner_step_up: null }]
		: [],
	user_plans: signedIn ? [{ id: 1, name: 'Main plan', is_active: true, updated_at: '2026-12-01T00:00:00Z' }] : [],
	active_plan_id: signedIn ? 1 : null,
}) as unknown as CalculatorData

type Auth = Pick<AuthContextType, 'status' | 'account' | 'isSupporter'>
const account = (early_access: boolean, isSupporter = false): Auth =>
	({ status: 'ready', isSupporter, account: { early_access, supporter: { is_supporter: isSupporter } } }) as unknown as Auth
const GUEST: Auth = { status: 'anonymous', account: null, isSupporter: false }
const LOADING: Auth = { ...GUEST, status: 'loading' }

const latest: { current: CalculatorContextType | null; loadingSeen: boolean[] } = { current: null, loadingSeen: [] }
const Probe = () => {
	const value = useCalculatorData()
	useEffect(() => {
		latest.current = value
		latest.loadingSeen.push(value.isLoading)
	})
	return null
}
const ctx = () => latest.current!

const tree = (auth: Auth) => (
	<AuthContext.Provider value={auth as AuthContextType}>
		<TestQueryProvider><CalculatorProvider><Probe /></CalculatorProvider></TestQueryProvider>
	</AuthContext.Provider>
)
const load = async (auth: Auth) => {
	const view = render(tree(auth))
	await waitFor(() => expect(ctx().isLoading).toBe(false))
	return (next: Auth) => act(async () => view.rerender(tree(next)))
}

/** What careers do to each place a player reads: the row, the tiles, the row's breakdown. */
const figures = () => {
	const data = ctx()
	const inputs = { ...data, userStatsData: data.userStatsData!, constants: data.calculationConstants }
	const without = { ...inputs, userStatsData: { ...inputs.userStatsData, careers_enabled: false } }
	const rows = (from: typeof inputs) => projectBannerResources(from).rows
	return {
		row: rows(inputs)[0].freeCarats - rows(without)[0].freeCarats,
		tilesLower: averageMonthlyIncome(inputs).carats < averageMonthlyIncome(without).carats,
		line: rowBreakdown(0, inputs, rows(inputs), new Date())!.sides.carats.lines.find((line) => line.key === 'careers')?.amount,
	}
}
// 39 resets from Dec 28 to Feb 4: 22 ordinary days at -90, then 17 at half TP at -50.
const COUNTED = { row: -2_830, tilesLower: true, line: -2_830 }
const NOTHING = { row: 0, tilesLower: false, line: undefined }

beforeEach(() => {
	// The clock alone: the provider's own timers and promises stay real.
	vi.useFakeTimers({ toFake: ['Date'], now: NOW })
	localStorage.clear()
	latest.current = null
	latest.loadingSeen = []
	setAuthToken('token')
	vi.mocked(initialCalculatorDataFetch).mockImplementation(async () =>
		({ ok: true, status: 200, json: async () => payload(localStorage.getItem('authToken') !== null) }) as unknown as Response)
	vi.mocked(userCalculatorDataPatch).mockResolvedValue({ ok: true, status: 200, json: async () => ({}) } as unknown as Response)
})
afterEach(() => {
	vi.useRealTimers()
	clearAuthToken()
	vi.clearAllMocks()
})

describe('careers count', () => {
	it.each([
		['a supporter', account(true, true)],
		['a tester with the admin grant and no pledge', account(true, false)],
	])('for %s', async (_, auth) => {
		await load(auth)
		expect(ctx().careerPeriods).toEqual(PERIODS)
		expect(figures()).toEqual(COUNTED)
	})
})

describe('careers count for nothing', () => {
	it('for an account without early access, which keeps its saved settings', async () => {
		await load(account(false))
		expect(ctx().careerPeriods).toBeNull()
		expect(figures()).toEqual(NOTHING)
		expect(ctx().userStatsData).toMatchObject(CAREERS)
	})

	it('for a guest, even one whose device holds the settings', async () => {
		clearAuthToken()
		writeGuestPlan({ ...DEFAULT_GUEST_STATS, ...CAREERS }, [
			{ number_of_pulls: 0, reserved_copies: 0, banner_uma: 100, banner_support: null, banner_step_up: null },
		], [], [])
		await load(GUEST)
		expect(ctx().userPlannedBannerData).toHaveLength(1)
		expect(figures()).toEqual(NOTHING)
		expect(ctx().userStatsData).toMatchObject(CAREERS)
	})

	it('for an account that did not load', async () => {
		await load({ ...GUEST, status: 'error' })
		expect(figures()).toEqual(NOTHING)
	})

	it('once the access ends, with nothing wiped or saved, and again when it returns', async () => {
		const become = await load(account(true, true))
		expect(figures()).toEqual(COUNTED)
		await become(account(false))
		expect(figures()).toEqual(NOTHING)
		expect(ctx().userStatsData).toMatchObject(CAREERS)
		expect(userCalculatorDataPatch).not.toHaveBeenCalled()
		await become(account(true, true))
		expect(figures()).toEqual(COUNTED)
	})
})

describe('the changes still to come, with 3 rerolls and both packs saved', () => {
	beforeEach(() => {
		vi.setSystemTime(LATER)
		const signedIn = payload(true)
		vi.mocked(initialCalculatorDataFetch).mockResolvedValue({
			ok: true, status: 200, json: async () => ({
				...signedIn, career_periods: LATER_PERIODS, banner_uma_data: [laterBanner],
				user_stats_data: { ...signedIn.user_stats_data, ...EVERYTHING },
				user_planned_banner_data: signedIn.user_planned_banner_data!.map((row) => ({ ...row, banner_uma: laterBanner })),
			}),
		} as unknown as Response)
	})

	/** Every figure the planner draws, whole, not what careers add to it. */
	const everything = (stats: Partial<UserStats> = {}, careerPeriods = ctx().careerPeriods) => {
		const data = ctx()
		const inputs = { ...data, careerPeriods, userStatsData: { ...data.userStatsData!, ...stats }, constants: data.calculationConstants }
		const { rows } = projectBannerResources(inputs)
		return { rows, tiles: averageMonthlyIncome(inputs), breakdown: rowBreakdown(0, inputs, rows, LATER) }
	}

	it('count for early access', async () => {
		await load(account(true))
		// From the second calculation: 7 days at -90, 65 at -10, 20 at half TP at +22, then 9 at +12.
		expect(figures()).toMatchObject({ row: -630 - 650 + 440 + 108, line: -732 })
	})

	it('change no figure for an account without it: the same as one that never had careers', async () => {
		await load(account(false))
		const never = everything({ careers_enabled: false, careers_per_day: 0, races_per_career: 0, rerolls_per_career: 0, reroll_pack: false }, [])
		expect(everything()).toEqual(never)
		expect(ctx().userStatsData).toMatchObject(EVERYTHING)
	})
})

describe('while the account is still loading', () => {
	it('the planner waits, so the figures are drawn once', async () => {
		const view = render(tree(LOADING))
		await waitFor(() => expect(latest.current?.userStatsData).toBeTruthy())
		expect(ctx()).toMatchObject({ isLoading: true, careerPeriods: null })
		await act(async () => view.rerender(tree(account(true))))
		expect(ctx().isLoading).toBe(false)
		expect(figures()).toEqual(COUNTED)
		// It opened once, and a later re-read of the account never blanks it.
		await act(async () => view.rerender(tree(LOADING)))
		expect(latest.loadingSeen.slice(latest.loadingSeen.indexOf(false))).not.toContain(true)
	})

	it('nobody else waits', async () => {
		vi.mocked(initialCalculatorDataFetch).mockResolvedValue({
			ok: true, status: 200, json: async () => ({ ...payload(true), user_stats_data: { ...DEFAULT_GUEST_STATS } }),
		} as unknown as Response)
		await load(LOADING)
		expect(ctx().careerPeriods).toBeNull()
	})
})
