/**
 * CalculatorProvider's plan actions.
 *
 * What is pinned here is ORDER, because that is where the data loss lives.
 * The server deletes every banner row a save does not name, and the rows in
 * React state are the only copy of an unsaved edit. So:
 *
 *   - an edit made in plan A must be saved TO PLAN A, by id, before plan B's
 *     rows replace it on screen;
 *   - if that save fails, nothing may move;
 *   - rows that just arrived from the server are not an edit and must not arm
 *     a save of their own;
 *   - a pending save for a plan that is being deleted must be dropped, not
 *     fired at an id that no longer exists, and one already sent must finish
 *     before the delete goes out.
 *
 * None of these throw when they break. They lose a user's banners.
 */

import { useEffect } from 'react'
import { act, render, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { toast } from 'sonner'
import { AuthContext, type AuthContextType } from '../services/AuthContext'
import { CalculatorProvider } from '../services/CalculatorProvider'
import { TestQueryProvider } from '../test/TestQueryProvider'
import { useCalculatorData } from '../services/CalculatorContext'
import {
	freshCalculatorDataFetch,
	initialCalculatorDataFetch,
	userCalculatorDataPatch,
} from '../services/calculatorFetchCalls'
import {
	planActivate,
	planCreate,
	planDelete,
	planFetch,
	planSetSeparateIncome,
} from '../services/planFetchCalls'
import { setAuthToken } from '../services/authToken'
import { clearAdminFlags, setAdminMode, setAdminView } from '../services/adminModeStore'
import { resetPreviewsForTests, setPreviews } from '../services/adminPreviewStore'
import type {
	BannerUma,
	CalculatorContextType,
	CalculatorData,
	Plan,
	UserCampaignNote,
	UserPlannedBanner,
	UserPlannedPurchase,
	UserStats,
} from '../types'

// Partial mock: the payload converters (toBannerPayload and friends) stay real,
// because what the PATCH is CALLED WITH is the thing under test.
vi.mock('../services/calculatorFetchCalls', async (importOriginal) => ({
	...(await importOriginal<typeof import('../services/calculatorFetchCalls')>()),
	initialCalculatorDataFetch: vi.fn(),
	freshCalculatorDataFetch: vi.fn(),
	userCalculatorDataPatch: vi.fn(),
}))
vi.mock('../services/planFetchCalls', () => ({
	planActivate: vi.fn(),
	planCreate: vi.fn(),
	planDelete: vi.fn(),
	planFetch: vi.fn(),
	planRename: vi.fn(),
	planSetSeparateIncome: vi.fn(),
}))
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))

const mockedInitialFetch = vi.mocked(initialCalculatorDataFetch)
const mockedFreshFetch = vi.mocked(freshCalculatorDataFetch)
const mockedPatch = vi.mocked(userCalculatorDataPatch)
const mockedActivate = vi.mocked(planActivate)
const mockedCreate = vi.mocked(planCreate)
const mockedDelete = vi.mocked(planDelete)
const mockedPlanFetch = vi.mocked(planFetch)
const mockedSetSeparateIncome = vi.mocked(planSetSeparateIncome)

const json = (body: unknown, status = 200): Response =>
	({ ok: status >= 200 && status < 300, status, json: async () => body }) as unknown as Response

const PLAN_A: Plan = { id: 1, name: 'Main plan', is_active: true, updated_at: '2026-09-17T00:00:00Z' }
const PLAN_B: Plan = { id: 2, name: 'What if', is_active: false, updated_at: '2026-09-17T00:00:00Z' }

/** A saved row. Only what toBannerPayload reads: an id, a target, two counts. */
const row = (id: number, bannerId: number, pulls: number, plan: number): UserPlannedBanner =>
	({
		id,
		plan,
		number_of_pulls: pulls,
		reserved_copies: 0,
		banner_uma: { id: bannerId } as BannerUma,
		banner_support: null,
		banner_step_up: null,
	}) as UserPlannedBanner

const ROWS_A = [row(10, 100, 50, 1)]
const ROWS_B = [row(20, 200, 75, 2)]

/** Only the field the tests look at; the provider stores the object whole. */
const STATS_B = { current_carat: 4321 } as UserStats
/** Plan B's block has one purchase; the account (plan A's block) has none. */
const PURCHASES_B: UserPlannedPurchase[] = [{ id: 30, user: 1, product: 5, quantity: 2 }]

const calculatorData = (): CalculatorData =>
	({
		user_stats_data: { current_carat: 0 },
		club_rank_data: [],
		team_trials_rank_data: [],
		champions_meeting_rank_data: [],
		league_of_heroes_rank_data: [],
		banner_uma_data: [],
		banner_support_data: [],
		banner_step_up_data: [],
		user_planned_banner_data: ROWS_A,
		user_plans: [PLAN_A, PLAN_B],
		active_plan_id: PLAN_A.id,
		events_data: [],
		champions_meeting_data: [],
		league_of_heroes_event_data: [],
		banner_timeline_data: [],
		anniversary_event_data: [],
		scenario_data: [],
		user_planned_purchase_data: [],
		user_step_up_selection_data: [],
		income_ledger: [],
	}) as unknown as CalculatorData

// The latest context value, so a test can call the plan actions directly and
// read state back without going through the DOM. Captured in an effect, not
// during render (a component may not write to anything outside itself while
// rendering); act() flushes effects, so it is current by the time a test reads.
const latest: { current: CalculatorContextType | null } = { current: null }
const Probe = () => {
	const value = useCalculatorData()
	useEffect(() => {
		latest.current = value
	})
	return null
}
const ctx = (): CalculatorContextType => {
	if (!latest.current) throw new Error('Probe has not rendered yet')
	return latest.current
}

const renderLoaded = async (refresh = vi.fn()): Promise<void> => {
	render(
		<AuthContext.Provider value={{ isLoggedIn: true, status: 'ready', account: null, refresh } as unknown as AuthContextType}>
			<TestQueryProvider>
				<CalculatorProvider>
					<Probe />
				</CalculatorProvider>
			</TestQueryProvider>
		</AuthContext.Provider>
	)
	await waitFor(() => expect(latest.current?.isLoading).toBe(false))
}

/** Change plan A's one row, the way BannerRow's pull field does. Arms the timer. */
const editOpenPlan = async (pulls: number): Promise<void> => {
	await act(async () => {
		ctx().setUserPlannedBannerData((prev) =>
			prev.map((banner) => ({ ...banner, number_of_pulls: pulls }))
		)
	})
	expect(ctx().timerIsGoing).toBe(true)
}

beforeEach(() => {
	latest.current = null
	localStorage.clear()
	sessionStorage.clear()
	vi.clearAllMocks()
	setAuthToken('token')
	mockedInitialFetch.mockResolvedValue(json(calculatorData()))
	mockedPatch.mockResolvedValue(json({ message: 'ok' }))
	mockedActivate.mockResolvedValue(json({ ...PLAN_B, is_active: true }))
	mockedPlanFetch.mockResolvedValue(
		json({
			plan: PLAN_B,
			user_stats_data: STATS_B,
			user_planned_banner_data: ROWS_B,
			user_planned_purchase_data: PURCHASES_B,
		})
	)
})

describe('CalculatorProvider plans', () => {
	it('loads the plan list and which plan the rows belong to', async () => {
		await renderLoaded()
		expect(ctx().plans.map((plan) => plan.name)).toEqual(['Main plan', 'What if'])
		expect(ctx().activePlanId).toBe(1)
		expect(ctx().userPlannedBannerData).toEqual(ROWS_A)
	})

	it('hides plans from an API that predates them', async () => {
		const old = calculatorData() as Partial<CalculatorData>
		delete old.user_plans
		delete old.active_plan_id
		mockedInitialFetch.mockResolvedValue(json(old))

		await renderLoaded()

		expect(ctx().plans).toEqual([])
		expect(ctx().activePlanId).toBeNull()
	})

	it('saves a pending edit to the plan it was made in before switching', async () => {
		await renderLoaded()
		await editOpenPlan(999)

		let worked = false
		await act(async () => {
			worked = await ctx().switchPlan(PLAN_B.id)
		})

		expect(worked).toBe(true)
		// One save, and it names plan A with plan A's edited row.
		expect(mockedPatch).toHaveBeenCalledTimes(1)
		const [planId, , banners] = mockedPatch.mock.calls[0]
		expect(planId).toBe(PLAN_A.id)
		expect(banners).toEqual([expect.objectContaining({ id: 10, number_of_pulls: 999 })])
		// And it went out BEFORE plan B was asked for.
		expect(mockedPatch.mock.invocationCallOrder[0]).toBeLessThan(
			mockedPlanFetch.mock.invocationCallOrder[0]
		)
		// Now on B, with B's rows.
		expect(ctx().activePlanId).toBe(PLAN_B.id)
		expect(ctx().userPlannedBannerData).toEqual(ROWS_B)
		expect(ctx().plans.find((plan) => plan.id === PLAN_B.id)?.is_active).toBe(true)
		expect(ctx().plans.find((plan) => plan.id === PLAN_A.id)?.is_active).toBe(false)
	})

	it('says a note was refused, asks for the new limit, and stays on the plan once', async () => {
		const refresh = vi.fn()
		mockedPatch.mockResolvedValue(json({ message: 'ok', refused_notes: { count: 1, limit: 1000 } }))
		await renderLoaded(refresh)
		await editOpenPlan(999)

		let worked = true
		await act(async () => {
			worked = await ctx().switchPlan(PLAN_B.id)
		})
		// The text is only on this screen, so the first try stays.
		expect(worked).toBe(false)
		expect(ctx().activePlanId).toBe(PLAN_A.id)
		expect(toast.error).toHaveBeenCalledWith('Saved, except a note over 1,000 characters.')
		expect(refresh).toHaveBeenCalledTimes(1)

		// Everything else is saved, so a second try goes.
		await act(async () => {
			worked = await ctx().switchPlan(PLAN_B.id)
		})
		expect(worked).toBe(true)
	})

	it('says the account has no room for another plan, and asks for its numbers again', async () => {
		const refresh = vi.fn()
		mockedCreate.mockResolvedValue(
			json({ error: 'You have 5 of 5 plans.', plans_full: { count: 5, limit: 5, highest: 60 } }, 400)
		)
		await renderLoaded(refresh)

		let worked = true
		await act(async () => {
			worked = await ctx().createPlan('One more')
		})
		expect(worked).toBe(false)
		expect(toast.error).toHaveBeenCalledTimes(1)
		render(<>{vi.mocked(toast.error).mock.calls[0][0]}</>)
		expect(document.body).toHaveTextContent('You have 5 of 5 plans. Supporters can keep up to 60. More plans on Patreon')
		expect(refresh).toHaveBeenCalledTimes(1)
	})

	it('does not arm a save for rows that just arrived from the server', async () => {
		await renderLoaded()

		await act(async () => {
			await ctx().switchPlan(PLAN_B.id)
		})

		// Nothing was pending, so nothing was flushed, and loading B's rows must
		// not count as an edit of B.
		expect(mockedPatch).not.toHaveBeenCalled()
		expect(ctx().timerIsGoing).toBe(false)
	})

	it('the next edit after a switch saves to the NEW plan', async () => {
		await renderLoaded()
		await act(async () => {
			await ctx().switchPlan(PLAN_B.id)
		})

		await editOpenPlan(5)
		await act(async () => {
			await ctx().saveNow()
		})

		expect(mockedPatch).toHaveBeenCalledTimes(1)
		const [planId, , banners] = mockedPatch.mock.calls[0]
		expect(planId).toBe(PLAN_B.id)
		expect(banners).toEqual([expect.objectContaining({ id: 20, number_of_pulls: 5 })])
	})

	it('stays put, rows and all, when the save before a switch fails', async () => {
		mockedPatch.mockResolvedValue(json({ error: 'nope' }, 500))
		await renderLoaded()
		await editOpenPlan(999)

		let worked = true
		await act(async () => {
			worked = await ctx().switchPlan(PLAN_B.id)
		})

		expect(worked).toBe(false)
		expect(mockedPlanFetch).not.toHaveBeenCalled()
		expect(mockedActivate).not.toHaveBeenCalled()
		expect(ctx().activePlanId).toBe(PLAN_A.id)
		// The unsaved edit is still on screen, not replaced and not reverted.
		expect(ctx().userPlannedBannerData[0].number_of_pulls).toBe(999)
	})

	it('clears staged rows on a switch so they cannot be added to another plan', async () => {
		await renderLoaded()
		await act(async () => {
			ctx().setStagedBanners([{ tempId: 1, number_of_pulls: 0, reserved_copies: 0 } as UserPlannedBanner])
		})

		await act(async () => {
			await ctx().switchPlan(PLAN_B.id)
		})

		expect(ctx().stagedBanners).toEqual([])
	})

	it('flushes before creating a copy, then opens the copy', async () => {
		const copy: Plan = { id: 3, name: 'Main plan copy', is_active: false, updated_at: '2026-09-17T00:00:00Z' }
		const copiedRows = [row(30, 100, 999, 3)]
		mockedCreate.mockResolvedValue(json({ plan: copy, user_planned_banner_data: copiedRows }, 201))
		mockedActivate.mockResolvedValue(json({ ...copy, is_active: true }))
		await renderLoaded()
		await editOpenPlan(999)

		await act(async () => {
			await ctx().createPlan('Main plan copy', PLAN_A.id)
		})

		// The edit reached the server before the copy was taken from it.
		expect(mockedPatch.mock.invocationCallOrder[0]).toBeLessThan(
			mockedCreate.mock.invocationCallOrder[0]
		)
		expect(mockedCreate).toHaveBeenCalledWith('Main plan copy', PLAN_A.id)
		expect(ctx().plans.map((plan) => plan.id)).toEqual([1, 2, 3])
		expect(ctx().activePlanId).toBe(3)
		expect(ctx().userPlannedBannerData).toEqual(copiedRows)
	})

	it('drops, rather than fires, a pending save for the plan being deleted', async () => {
		mockedDelete.mockResolvedValue(json({ active_plan_id: PLAN_B.id }))
		await renderLoaded()
		await editOpenPlan(999)

		await act(async () => {
			await ctx().deletePlan(PLAN_A.id)
		})

		expect(mockedPatch).not.toHaveBeenCalled()
		expect(ctx().timerIsGoing).toBe(false)
		// Landed where the server said, with that plan's rows.
		expect(ctx().plans.map((plan) => plan.id)).toEqual([PLAN_B.id])
		expect(ctx().activePlanId).toBe(PLAN_B.id)
		expect(ctx().userPlannedBannerData).toEqual(ROWS_B)
	})

	it('waits for a save already on the wire before deleting its plan', async () => {
		// The 2026-10-28 deadlock: the timer had fired, so there was nothing left
		// to drop, and the DELETE raced the PATCH on the server.
		let finishSave: (response: Response) => void = () => undefined
		mockedPatch.mockImplementation(() => new Promise<Response>((resolve) => { finishSave = resolve }))
		mockedDelete.mockResolvedValue(json({ active_plan_id: PLAN_B.id }))
		await renderLoaded()
		await editOpenPlan(999)

		let saving: Promise<void> = Promise.resolve()
		act(() => {
			saving = ctx().saveNow()
		})
		await waitFor(() => expect(mockedPatch).toHaveBeenCalledTimes(1))

		let deleting: Promise<boolean> = Promise.resolve(false)
		act(() => {
			deleting = ctx().deletePlan(PLAN_A.id)
		})
		await act(async () => {
			await new Promise((resolve) => setTimeout(resolve, 0))
		})
		expect(mockedDelete).not.toHaveBeenCalled()

		await act(async () => {
			finishSave(json({ message: 'ok' }))
			await saving
			await deleting
		})

		expect(mockedDelete).toHaveBeenCalledTimes(1)
		expect(mockedPatch.mock.invocationCallOrder[0]).toBeLessThan(
			mockedDelete.mock.invocationCallOrder[0]
		)
		expect(ctx().activePlanId).toBe(PLAN_B.id)
	})

	it('keeps the open plan and its pending edit when deleting a different plan', async () => {
		mockedDelete.mockResolvedValue(json({ active_plan_id: PLAN_A.id }))
		await renderLoaded()
		await editOpenPlan(999)

		await act(async () => {
			await ctx().deletePlan(PLAN_B.id)
		})

		// The edit to A was still wanted, so it was saved (to A), not dropped.
		expect(mockedPatch).toHaveBeenCalledTimes(1)
		expect(mockedPatch.mock.calls[0][0]).toBe(PLAN_A.id)
		expect(mockedPlanFetch).not.toHaveBeenCalled()
		expect(ctx().activePlanId).toBe(PLAN_A.id)
		expect(ctx().plans.map((plan) => plan.id)).toEqual([PLAN_A.id])
	})

	describe('separate resources', () => {
		it('a switch brings the plan\'s stats with its rows', async () => {
			await renderLoaded()
			expect(ctx().userStatsData?.current_carat).toBe(0)

			await act(async () => {
				await ctx().switchPlan(PLAN_B.id)
			})

			expect(ctx().userStatsData?.current_carat).toBe(4321)
			// Stats from the server are not an edit either.
			expect(ctx().timerIsGoing).toBe(false)
		})

		it('keeps the stats on screen when an older API sends none', async () => {
			mockedPlanFetch.mockResolvedValue(json({ plan: PLAN_B, user_planned_banner_data: ROWS_B }))
			await renderLoaded()

			await act(async () => {
				await ctx().switchPlan(PLAN_B.id)
			})

			expect(ctx().userStatsData?.current_carat).toBe(0)
			expect(ctx().userPlannedBannerData).toEqual(ROWS_B)
		})

		it('a switch brings the plan\'s purchases with its stats', async () => {
			await renderLoaded()
			expect(ctx().userPlannedPurchaseData).toEqual([])

			await act(async () => {
				await ctx().switchPlan(PLAN_B.id)
			})

			expect(ctx().userPlannedPurchaseData).toEqual(PURCHASES_B)
			// Purchases from the server are not an edit either.
			expect(ctx().timerIsGoing).toBe(false)
		})

		it('keeps the purchases on screen when an older API sends none', async () => {
			mockedInitialFetch.mockResolvedValue(
				json({ ...calculatorData(), user_planned_purchase_data: PURCHASES_B })
			)
			mockedPlanFetch.mockResolvedValue(
				json({ plan: PLAN_B, user_stats_data: STATS_B, user_planned_banner_data: ROWS_B })
			)
			await renderLoaded()

			await act(async () => {
				await ctx().switchPlan(PLAN_B.id)
			})

			expect(ctx().userPlannedPurchaseData).toEqual(PURCHASES_B)
			expect(ctx().userStatsData?.current_carat).toBe(4321)
		})

		it('flushes the pending edit BEFORE turning it on, then shows the new numbers', async () => {
			await renderLoaded()
			await editOpenPlan(999)
			mockedSetSeparateIncome.mockResolvedValue(json({ ...PLAN_A, income_profile_id: 7 }))
			mockedPlanFetch.mockResolvedValue(
				json({
					plan: { ...PLAN_A, income_profile_id: 7 },
					user_stats_data: { current_carat: 555 },
					user_planned_banner_data: ROWS_A,
				})
			)

			let worked = false
			await act(async () => {
				worked = await ctx().setSeparateIncome(PLAN_A.id, true)
			})

			expect(worked).toBe(true)
			// The save went out first: the server seeds the copy from the database.
			expect(mockedPatch).toHaveBeenCalledTimes(1)
			expect(mockedPatch.mock.invocationCallOrder[0]).toBeLessThan(
				mockedSetSeparateIncome.mock.invocationCallOrder[0]
			)
			expect(mockedSetSeparateIncome).toHaveBeenCalledWith(PLAN_A.id, true)
			expect(ctx().plans.find((plan) => plan.id === PLAN_A.id)?.income_profile_id).toBe(7)
			expect(ctx().userStatsData?.current_carat).toBe(555)
			expect(ctx().timerIsGoing).toBe(false)
		})

		it('changes nothing when the save before it fails', async () => {
			await renderLoaded()
			await editOpenPlan(999)
			mockedPatch.mockResolvedValue(json({ error: 'nope' }, 500))

			let worked = true
			await act(async () => {
				worked = await ctx().setSeparateIncome(PLAN_A.id, true)
			})

			expect(worked).toBe(false)
			expect(mockedSetSeparateIncome).not.toHaveBeenCalled()
			expect(ctx().userStatsData?.current_carat).toBe(0)
		})
	})
})

describe('CalculatorProvider campaign notes', () => {
	const note = (campaign: number, text: string): UserCampaignNote => ({ anniversary_event: campaign, note: text })
	/** Campaign 7 is not in the catalogue the page draws, like one that has ended. */
	const NOTES_A = [note(1, "plan A's"), note(7, 'over')]
	const NOTES_B = [note(1, "plan B's")]
	const planB = (notes?: UserCampaignNote[]) =>
		json({
			plan: PLAN_B,
			user_stats_data: STATS_B,
			user_planned_banner_data: ROWS_B,
			user_planned_purchase_data: PURCHASES_B,
			user_campaign_note_data: notes,
		})
	const save = async () => {
		await act(async () => {
			await ctx().saveNow()
		})
		const [planId, , , , , notes] = mockedPatch.mock.calls[mockedPatch.mock.calls.length - 1]
		return { planId, notes }
	}

	beforeEach(() => {
		mockedInitialFetch.mockResolvedValue(json({ ...calculatorData(), user_campaign_note_data: NOTES_A }))
		mockedPlanFetch.mockResolvedValue(planB(NOTES_B))
	})

	it('arms a save for an edited note, and sends the whole list as loaded', async () => {
		await renderLoaded()
		await act(async () => {
			ctx().setUserCampaignNoteData((prev) => [...(prev ?? []), note(2, 'new')])
		})
		expect(ctx().timerIsGoing).toBe(true)
		expect(await save()).toEqual({ planId: PLAN_A.id, notes: [...NOTES_A, note(2, 'new')] })
	})

	it("a switch brings the plan's notes, so the next save can't write the old plan's into it", async () => {
		await renderLoaded()
		await act(async () => {
			await ctx().switchPlan(PLAN_B.id)
		})
		expect(ctx().userCampaignNoteData).toEqual(NOTES_B)
		expect(mockedPatch).not.toHaveBeenCalled()

		await editOpenPlan(5)
		expect(await save()).toEqual({ planId: PLAN_B.id, notes: NOTES_B })
	})

	it.each([
		['creating a plan', () => ctx().createPlan('What if')],
		['deleting the open plan', () => ctx().deletePlan(PLAN_A.id)],
		['turning on separate resources', () => ctx().setSeparateIncome(PLAN_A.id, true)],
	])('%s puts that plan\'s notes on screen too', async (_name, action) => {
		mockedCreate.mockResolvedValue(planB(NOTES_B))
		mockedDelete.mockResolvedValue(json({ active_plan_id: PLAN_B.id }))
		mockedSetSeparateIncome.mockResolvedValue(json(PLAN_A))
		await renderLoaded()
		await act(async () => {
			await action()
		})
		expect(ctx().userCampaignNoteData).toEqual(NOTES_B)
	})

	it("leaves notes out of the save when the plan's answer has none, never the old plan's", async () => {
		mockedPlanFetch.mockResolvedValue(planB())
		await renderLoaded()
		await act(async () => {
			await ctx().switchPlan(PLAN_B.id)
		})
		await editOpenPlan(5)
		expect(await save()).toEqual({ planId: PLAN_B.id, notes: null })
	})

	it('never sends [] to an API that did not send the key', async () => {
		mockedInitialFetch.mockResolvedValue(json(calculatorData()))
		await renderLoaded()
		expect(ctx().userCampaignNoteData).toBeNull()
		await editOpenPlan(5)
		expect(await save()).toEqual({ planId: PLAN_A.id, notes: null })
	})
})

describe('CalculatorProvider leaves unchanged collections out of a save', () => {
	// A save's arguments: [planId, stats, banners, purchases, step-up picks].
	const sentCollections = (call: number) => {
		const [, , banners, purchases, selections] = mockedPatch.mock.calls[call]
		return { banners: banners !== null, purchases: purchases !== null, selections: selections !== null }
	}
	const everything = { banners: true, purchases: true, selections: true }
	const save = async (): Promise<void> => {
		await act(async () => {
			await ctx().saveNow()
		})
	}

	it('sends everything first, then only what changed', async () => {
		await renderLoaded()
		await editOpenPlan(5)
		await save()
		expect(sentCollections(0)).toEqual(everything)

		await editOpenPlan(6)
		await save()
		expect(sentCollections(1)).toEqual({ banners: true, purchases: false, selections: false })
	})

	it('sends everything again after a save that failed', async () => {
		await renderLoaded()
		await editOpenPlan(5)
		await save()
		mockedPatch.mockResolvedValueOnce(json({ error: 'nope' }, 500))
		await editOpenPlan(6)
		await save()

		await editOpenPlan(7)
		await save()
		expect(sentCollections(2)).toEqual(everything)
	})

	it('sends everything when saves overlap, and forgets what overlapping saves sent', async () => {
		await renderLoaded()
		await editOpenPlan(5)
		await save()

		// Save 2 hangs on the wire; save 3 starts beside it.
		let finishSecond: (response: Response) => void = () => undefined
		mockedPatch.mockImplementationOnce(() => new Promise<Response>((resolve) => { finishSecond = resolve }))
		await editOpenPlan(6)
		let second: Promise<void> = Promise.resolve()
		act(() => {
			second = ctx().saveNow()
		})
		await waitFor(() => expect(mockedPatch).toHaveBeenCalledTimes(2))
		await editOpenPlan(7)
		await save()
		expect(sentCollections(2)).toEqual(everything)

		// Save 2 lands last; it overlapped save 3, so it may not vouch for anything.
		await act(async () => {
			finishSecond(json({ message: 'ok' }))
			await second
		})
		await editOpenPlan(8)
		await save()
		expect(sentCollections(3)).toEqual(everything)
	})
})



describe('CalculatorProvider with an admin preview open (notes/admin-mode-plan.md, PR 13)', () => {
	it('hands out the previewed value only while Admin view is on, and never arms a save', async () => {
		mockedInitialFetch.mockResolvedValue(json({
			...calculatorData(),
			banner_uma_data: [{ id: 40, name: 'Kitasan banner', free_pulls: 0, umas: [] } as unknown as BannerUma],
		}))
		await renderLoaded()
		const owner = Symbol('form')
		try {
			act(() => {
				setAdminMode(true)
				setAdminView(true)
				setPreviews(owner, [{ resource: 'banneruma', id: 40, values: { free_pulls: 10 } }])
			})
			expect(ctx().umaBannerData[0].free_pulls).toBe(10)
			expect(ctx().timerIsGoing).toBe(false)
			act(() => setAdminView(false))
			expect(ctx().umaBannerData[0].free_pulls).toBe(0)
			expect(mockedPatch).not.toHaveBeenCalled()
		} finally {
			act(() => {
				resetPreviewsForTests()
				clearAdminFlags()
			})
		}
	})
})

describe('CalculatorProvider refreshCatalogue (Admin mode, notes/admin-mode-plan.md)', () => {
	it('swaps in the new catalogue and leaves the plan alone, with no save armed', async () => {
		await renderLoaded()
		const fresh = {
			...calculatorData(),
			banner_uma_data: [{ id: 999 } as BannerUma],
			// What the server says of the plan is NOT taken: the tab's plan stands.
			user_planned_banner_data: [],
			user_stats_data: { current_carat: 99999 },
		}
		mockedFreshFetch.mockResolvedValue(json(fresh))
		await act(async () => {
			await ctx().refreshCatalogue()
		})
		expect(ctx().umaBannerData.map((banner) => banner.id)).toEqual([999])
		expect(ctx().userPlannedBannerData).toEqual(ROWS_A)
		expect(ctx().userStatsData).toEqual({ current_carat: 0 })
		expect(ctx().timerIsGoing).toBe(false)
		expect(mockedPatch).not.toHaveBeenCalled()
	})
})

describe('CalculatorProvider and the marked umas', () => {
	const save = async () => {
		await act(async () => {
			await ctx().saveNow()
		})
		const call = mockedPatch.mock.calls[mockedPatch.mock.calls.length - 1]
		return { planId: call[0], marks: call[7] }
	}

	it("sends the account's list, and keeps it when another plan opens", async () => {
		mockedInitialFetch.mockResolvedValue(json({ ...calculatorData(), user_legend_race_mark_data: [20] }))
		mockedPlanFetch.mockResolvedValue(json({ plan: PLAN_B, user_planned_banner_data: ROWS_B }))
		await renderLoaded()
		await act(async () => ctx().setUserLegendRaceMarkData?.((ids) => [...(ids ?? []), 21]))
		expect(await save()).toEqual({ planId: PLAN_A.id, marks: [20, 21] })

		await act(async () => {
			await ctx().switchPlan(PLAN_B.id)
		})
		expect(ctx().userLegendRaceMarkData).toEqual([20, 21])
	})

	it('never sends [] to an API that did not send the key', async () => {
		mockedInitialFetch.mockResolvedValue(json(calculatorData()))
		await renderLoaded()
		await editOpenPlan(5)
		expect(await save()).toEqual({ planId: PLAN_A.id, marks: null })
	})
})
