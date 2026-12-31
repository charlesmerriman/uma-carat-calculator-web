/**
 * Whose CM Runs reach which figures (hooks/useProjectionLedger.ts, applied once
 * in CalculatorProvider). The amounts are raceResults.test.ts's; here, the same
 * player, balances from Dec 19 and the page opened on Dec 24, through the real
 * provider: 3,170 carats typical, 2,485 as logged.
 */

import { useEffect } from 'react'
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MemoryRouter } from 'react-router-dom'
import { PostedIncome } from '../components/community-plans/PostedIncome'
import { PlanRows } from '../components/shared-plan/PlanRows'
import { rowBreakdown } from '../components/carat-calculator/rowBreakdown'
import { averageMonthlyIncome } from '../hooks/useAverageMonthlyIncome'
import { projectBannerResources } from '../hooks/useBannerResources'
import { AuthContext, type AuthContextType } from '../services/AuthContext'
import { clearAuthToken, setAuthToken } from '../services/authToken'
import { useCalculatorData } from '../services/CalculatorContext'
import { initialCalculatorDataFetch, userCalculatorDataPatch } from '../services/calculatorFetchCalls'
import { CalculatorProvider } from '../services/CalculatorProvider'
import { DEFAULT_GUEST_STATS } from '../services/guestMigration'
import { planActivate, planFetch } from '../services/planFetchCalls'
import { useSaveRun } from '../services/pvpRunQueries'
import { CHAMPION, CM_RANKS, FINALS_MISSED, FINALS_SECOND, LOGGED_DAYS, MEETING_ID, PISCES_CUP, finalsRow } from '../test/loggedMeeting'
import { TestQueryProvider } from '../test/TestQueryProvider'
import type { BannerUma, CalculatorContextType, CalculatorData, UserStats } from '../types'
import type { PostedIncome as PostedIncomeFields } from '../types/gallery'
import type { PvpRun } from '../types/pvpRun'
import { bannerRowFigures } from '../utils/bannerRowFigures'
import { emptyContent } from '../utils/pvpRuns'

vi.mock('../services/calculatorFetchCalls', async (importOriginal) => ({
	...(await importOriginal<typeof import('../services/calculatorFetchCalls')>()),
	initialCalculatorDataFetch: vi.fn(),
	userCalculatorDataPatch: vi.fn(),
}))
vi.mock('../services/planFetchCalls', async (importOriginal) => ({
	...(await importOriginal<typeof import('../services/planFetchCalls')>()),
	planActivate: vi.fn(),
	planFetch: vi.fn(),
}))
vi.mock('../services/reloadPage', () => ({ reloadPage: vi.fn() }))

const DEC_19 = '2026-12-19T12:00:00Z'
const EXAMPLE = [...LOGGED_DAYS, FINALS_SECOND]
const banner = {
	id: 100, name: 'January banner', admin_comments: '', umas: [], free_pulls: 0, is_recommended: false,
	banner_timeline: { id: 100, name: 'January banner', start_date: '2027-01-10T22:00:00Z', end_date: '2027-01-28T21:59:59Z' },
} as unknown as BannerUma
const STATS: UserStats = { ...DEFAULT_GUEST_STATS, current_carat: 10_000, champions_meeting_rank: CHAMPION.id, balances_at: DEC_19 }
const ROWS = [{ id: 1, plan: 1, number_of_pulls: 0, reserved_copies: 0, banner_uma: banner, banner_support: null, banner_step_up: null }]
const PLANS = [
	{ id: 1, name: 'Main plan', is_active: true, updated_at: '2026-12-01T00:00:00Z', income_profile_id: null },
	{ id: 2, name: 'Second account', is_active: false, updated_at: '2026-12-01T00:00:00Z', income_profile_id: 9 },
]
const payload = (signedIn: boolean, stats: Partial<UserStats>) => ({
	club_rank_data: [], team_trials_rank_data: [], champions_meeting_rank_data: CM_RANKS, league_of_heroes_rank_data: [],
	banner_uma_data: [banner], banner_support_data: [], banner_step_up_data: [], events_data: [], champions_meeting_data: [],
	league_of_heroes_event_data: [], banner_timeline_data: [], anniversary_event_data: [], scenario_data: [],
	user_planned_purchase_data: [], user_step_up_selection_data: [], income_ledger: [PISCES_CUP],
	user_stats_data: signedIn ? { ...STATS, ...stats } : null,
	user_planned_banner_data: signedIn ? ROWS : [],
	user_plans: signedIn ? PLANS : [],
	active_plan_id: signedIn ? 1 : null,
}) as unknown as CalculatorData

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })

const latest: { current: CalculatorContextType | null; save: ReturnType<typeof useSaveRun>['save'] | null } = { current: null, save: null }
const Probe = () => {
	const value = useCalculatorData()
	const { save } = useSaveRun({ kind: 'cm', id: MEETING_ID }, vi.fn())
	useEffect(() => {
		latest.current = value
		latest.save = save
	})
	return null
}
const ctx = () => latest.current!

let runs: PvpRun[] = []
const fetchMock = vi.fn()
const asked = () => fetchMock.mock.calls.filter(([url, init]) => String(url).endsWith('/pvp-runs') && init.method === 'GET').length

const load = async (signedIn: boolean, stats: Partial<UserStats> = {}, others = false) => {
	vi.mocked(initialCalculatorDataFetch).mockImplementation(async () => json(payload(signedIn, stats)))
	const auth = { isLoggedIn: signedIn, status: signedIn ? 'ready' : 'anonymous', account: null, isSupporter: false } as unknown as AuthContextType
	render(
		<AuthContext.Provider value={auth}>
			<TestQueryProvider>
				<CalculatorProvider>
					<Probe />
					{others && <OtherPeoplesPlans />}
				</CalculatorProvider>
			</TestQueryProvider>
		</AuthContext.Provider>
	)
	await waitFor(() => expect(ctx().isLoading).toBe(false))
	// Whatever a load asks for has been answered by now.
	await act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)) })
}

/** The meeting as each reader has it: the row over a plan with nothing picked, and the breakdown's own line. */
const meeting = () => {
	const data = ctx()
	const inputs = { ...data, userStatsData: data.userStatsData!, constants: data.calculationConstants }
	const rows = projectBannerResources(inputs).rows
	const plain = projectBannerResources({ ...inputs, incomeLedger: [] }).rows
	return {
		row: rows[0].freeCarats - plain[0].freeCarats,
		breakdown: rowBreakdown(0, inputs, rows, new Date())!.sides.carats.lines.find((line) => line.key === 'champions_meeting')?.amount,
		tiles: averageMonthlyIncome(inputs).carats - averageMonthlyIncome({ ...inputs, incomeLedger: [] }).carats,
	}
}
// The tiles are a month of the same, over their five-month window.
const TYPICAL = { row: 3170, breakdown: 3170, tiles: 3170 / 5 }
const AS_LOGGED = { row: 2485, breakdown: 2485, tiles: 2485 / 5 }

const POSTED: PostedIncomeFields = {
	club_rank: null, team_trials_rank: null, champions_meeting_rank: CHAMPION.id, league_of_heroes_rank: null,
	daily_carat: false, training_pass: false, misc_earnings: false, custom_misc_earnings_monthly: null,
	monthly_shop_tickets: false, shop_uma_tickets_bought: null, shop_support_tickets_bought: null,
}
const OtherPeoplesPlans = () =>
	useCalculatorData().isLoading ? null : (
		<MemoryRouter>
			<PlanRows rows={[{ banner_uma: 100, banner_support: null, banner_step_up: null, number_of_pulls: 10, reserved_copies: 0 }]} />
			<PostedIncome income={POSTED} authorName="Someone" />
		</MemoryRouter>
	)
const others = () => ({
	// The row ends in its two figures, Pulls then Your max.
	max: Number(screen.getByText('January banner').closest('li')!.lastElementChild!.lastElementChild!.textContent),
	income: within(screen.getByRole('region', { name: "Someone's Income" })).getByText('Carats').parentElement!.textContent,
})

const OWN_ROW = { id: 9, plan: 1, number_of_pulls: 10, reserved_copies: 0, banner_uma: banner, banner_support: null, banner_step_up: null }
const ownRow = (incomeLedger: CalculatorContextType['incomeLedger']) =>
	projectBannerResources({ ...ctx(), incomeLedger, userStatsData: ctx().userStatsData!, constants: ctx().calculationConstants, userPlannedBannerData: [OWN_ROW] })
/** The same row in the reader's own plan: what its Max Pulls says. */
const copied = (incomeLedger = ctx().incomeLedger) => {
	const { rows, pullSources, now } = ownRow(incomeLedger)
	return bannerRowFigures(OWN_ROW, rows[0], pullSources, false, now).maxPossiblePulls
}
/** By hand: what the row has without the meeting, and this much from it, at 150 carats a pull. */
const maxWith = (carats: number, tickets: number) => {
	const [plain] = ownRow([]).rows
	return Math.floor((plain.freeCarats + carats) / 150) + plain.umaTickets + tickets
}

beforeEach(() => {
	vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-24T12:00:00Z') })
	localStorage.clear()
	latest.current = null
	runs = EXAMPLE
	setAuthToken('token')
	fetchMock.mockImplementation(async (url: string, init: RequestInit) => (init.method === 'GET' && url.endsWith('/pvp-runs') ? json(runs) : json({})))
	vi.stubGlobal('fetch', fetchMock)
	vi.mocked(userCalculatorDataPatch).mockImplementation(async () => json({}))
	vi.mocked(planActivate).mockImplementation(async () => json({}))
})
afterEach(() => {
	vi.useRealTimers()
	vi.unstubAllGlobals()
	fetchMock.mockReset()
	clearAuthToken()
})

describe('a player with the results logged', () => {
	it('has them in the row, its breakdown and the tiles, from one request', async () => {
		await load(true)
		expect(meeting()).toEqual(AS_LOGGED)
		expect(asked()).toBe(1)
		// The ledger as served never changes, and nothing is saved.
		expect(ctx().fullIncomeLedger).toEqual([PISCES_CUP])
		expect(ctx().timerIsGoing).toBe(false)
	})

	it('keeps the typical amounts on a plan with separate resources, and has them again back on the main one', async () => {
		await load(true)
		const switchTo = async (plan: number) => {
			vi.mocked(planFetch).mockImplementation(async () => json({ plan: PLANS[plan - 1], user_stats_data: STATS, user_planned_banner_data: ROWS, user_planned_purchase_data: [] }))
			await act(async () => { await ctx().switchPlan(plan) })
			expect(ctx().activePlanId).toBe(plan)
		}
		await switchTo(2)
		expect(meeting()).toEqual(TYPICAL)
		await switchTo(1)
		expect(meeting()).toEqual(AS_LOGGED)
	})

	it('keeps the typical amounts when the runs do not load', async () => {
		fetchMock.mockImplementation(async () => json({}, 500))
		await load(true)
		expect(asked()).toBe(1)
		expect(meeting()).toEqual(TYPICAL)
	})

	it('has a save made in CM Runs at once, without another request', async () => {
		runs = [...LOGGED_DAYS, finalsRow()]
		await load(true)
		expect(meeting().row).toBe(3185)
		await act(async () => {
			latest.save!({ stage: 'final' }, () => ({ ...emptyContent(), finals_league: 'graded', round_two_group: 'A', missed_finals: true }))
			await new Promise((resolve) => setTimeout(resolve, 20))
		})
		expect(meeting()).toMatchObject({ row: 685, breakdown: 685 })
		expect(asked()).toBe(1)
	})

	it('leaves them out while the save is refused', async () => {
		await load(true)
		fetchMock.mockImplementation(async (_url: string, init: RequestInit) => (init.method === 'GET' ? json(runs) : json({ error: 'No' }, 400)))
		await act(async () => {
			latest.save!({ stage: 'final' }, () => ({ ...emptyContent(), missed_finals: true }))
			await new Promise((resolve) => setTimeout(resolve, 20))
		})
		expect(meeting()).toEqual(AS_LOGGED)
	})

	it('asks again when a save lands while the runs are still loading', async () => {
		let answerFirst: (response: Response) => void = () => {}
		fetchMock.mockImplementationOnce(() => new Promise<Response>((resolve) => { answerFirst = resolve }))
		await load(true)
		expect(meeting()).toEqual(TYPICAL)
		const after = [...LOGGED_DAYS, finalsRow({ missed_finals: true })]
		await act(async () => {
			latest.save!({ stage: 'final' }, () => ({ ...emptyContent(), finals_league: 'graded', round_two_group: 'A', missed_finals: true }))
			runs = after
			await new Promise((resolve) => setTimeout(resolve, 20))
			answerFirst(json(EXAMPLE))
			await new Promise((resolve) => setTimeout(resolve, 20))
		})
		expect(asked()).toBe(2)
		expect(meeting().row).toBe(685)
	})
})

describe('nothing moves', () => {
	it('for a player who never logged a run', async () => {
		runs = []
		await load(true)
		expect(meeting()).toEqual(TYPICAL)
		// The same array, so nothing after it is worked out again.
		expect(ctx().incomeLedger).toBe(ctx().fullIncomeLedger)
	})

	it('for a guest, and nothing is asked', async () => {
		clearAuthToken()
		await load(false)
		expect(fetchMock).not.toHaveBeenCalled()
		expect(ctx().incomeLedger).toBe(ctx().fullIncomeLedger)
	})

	it('for a player whose balances are from now, and nothing is asked: the meeting is over', async () => {
		await load(true, { balances_at: null })
		expect(fetchMock).not.toHaveBeenCalled()
		expect(meeting()).toEqual({ row: 0, breakdown: undefined, tiles: 0 })
	})
})

describe("someone else's plan", () => {
	const open = async (logged: PvpRun[], signedIn = true, stats: Partial<UserStats> = {}) => {
		cleanup()
		latest.current = null
		fetchMock.mockClear()
		runs = logged
		await load(signedIn, stats, true)
	}

	it("counts the reader's own logged results in Your max, as the row does once it is in their plan", async () => {
		await open([])
		expect(others().max).toBe(maxWith(3170, 5))
		expect(others().max).toBe(copied())
		// 2nd in the Finals: 685 carats and a ticket fewer.
		await open(EXAMPLE)
		expect(others().max).toBe(maxWith(3170 - 685, 4))
		expect(others().max).toBe(copied())
		// The calculator's own request answered it.
		expect(asked()).toBe(1)
		await open([...LOGGED_DAYS, FINALS_MISSED])
		expect(others().max).toBe(maxWith(685, 0))
		expect(others().max).toBe(copied())
	})

	it('asks for no runs when no started meeting still pays, as the calculator', async () => {
		await open(EXAMPLE, true, { balances_at: null })
		expect(fetchMock).not.toHaveBeenCalled()
		expect(others().max).toBe(copied())
	})

	it('keeps the typical amounts for a reader on separate resources', async () => {
		await open(EXAMPLE)
		vi.mocked(planFetch).mockImplementation(async () => json({ plan: PLANS[1], user_stats_data: STATS, user_planned_banner_data: ROWS, user_planned_purchase_data: [] }))
		await act(async () => { await ctx().switchPlan(2) })
		expect(others().max).toBe(maxWith(3170, 5))
	})

	it('moves nothing for a guest, and asks for nothing', async () => {
		clearAuthToken()
		await open(EXAMPLE, false)
		expect(fetchMock).not.toHaveBeenCalled()
		expect(others().max).toBe(copied(ctx().fullIncomeLedger))
	})

	it("keeps an author's posted income on the finish they posted", async () => {
		// During the meeting: an author's income has no balance date, and from today it still counts the Finals.
		vi.setSystemTime(new Date('2026-12-22T12:00:00Z'))
		await open([])
		const without = others()
		await open([...LOGGED_DAYS, FINALS_MISSED])
		// The reader's own figures did move, so this isn't a page that never got them.
		expect(others().max).toBeLessThan(without.max)
		expect(others().income).toBe(without.income)
	})
})
