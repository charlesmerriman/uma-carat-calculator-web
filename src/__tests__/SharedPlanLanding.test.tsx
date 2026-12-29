/**
 * SharedPlanLanding: the card a share link opens.
 *
 * The copy itself is the provider's and is tested in
 * sharedPlanProvider.test.tsx. These cover what only the card decides: what it
 * shows from a summary of catalogue ids, that opening it copies nothing, when a
 * guest is asked before their device plan is replaced, and where it goes after.
 */

import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SharedPlanLanding } from '../components/shared-plan/SharedPlanLanding'
import { AuthContext } from '../services/AuthContext'
import { CalculatorContext } from '../services/CalculatorContext'
import { accountWithLimits } from '../test/accountWithLimits'
import { DEFAULT_GUEST_STATS } from '../services/guestMigration'
import { sharedPlanSummaryFetch } from '../services/planFetchCalls'
import type {
	BannerSupport,
	BannerUma,
	CalculatorContextType,
	Plan,
	SharedPlanSummary,
	UserPlannedBanner,
} from '../types'

vi.mock('../services/planFetchCalls', () => ({ sharedPlanSummaryFetch: vi.fn() }))
// The projection has its own tests; here it only has to reach the rows.
vi.mock('../hooks/useBannerResources', async () => {
	const { EMPTY_BANNER_RESOURCES } = await import('../hooks/bannerResources')
	return {
		useBannerProjection: ({ userPlannedBannerData }: { userPlannedBannerData: unknown[] }) => ({
			rows: userPlannedBannerData.map((_, index) => ({ ...EMPTY_BANNER_RESOURCES, maxPossiblePulls: 300 + index })),
			pullSources: { tickets: true, paid: true },
			now: new Date(),
		}),
	}
})

const mockedSummary = vi.mocked(sharedPlanSummaryFetch)

const json = (body: unknown, status = 200): Response =>
	({ ok: status >= 200 && status < 300, status, json: async () => body }) as unknown as Response

const LINK = 'AbCd1234'

const UMA_BANNER = {
	id: 100,
	name: 'Kitasan Black banner',
	umas: [{ name: 'Kitasan Black', image: '/media/kitasan.png' }],
	// Midday UTC, so the calendar date is the same in any test time zone.
	banner_timeline: { start_date: '2026-10-14T12:00:00Z', end_date: '2026-10-23T12:00:00Z' },
} as unknown as BannerUma
const SUPPORT_BANNER = {
	id: 300,
	name: 'Satono support banner',
	support_cards: [{ name: 'Satono Diamond', image: '/media/satono.png' }],
	banner_timeline: { id: 30, start_date: '2026-10-20T12:00:00Z', end_date: '2026-11-01T12:00:00Z' },
} as unknown as BannerSupport

const SUMMARY: SharedPlanSummary = {
	public_id: LINK,
	updated_at: '2026-10-11T09:30:00Z',
	copy_count: 3,
	share_stats: false,
	share_notes: true,
	row_count: 2,
	pull_count: 1200,
	step_count: 0,
	rows: [
		{ banner_uma: 100, banner_support: null, banner_step_up: null, number_of_pulls: 1000, reserved_copies: 0, note: "Spark her" },
		{ banner_uma: null, banner_support: 300, banner_step_up: null, number_of_pulls: 200, reserved_copies: 0 },
	],
}

const plan = (id: number, publicId: string): Plan => ({
	id,
	public_id: publicId,
	name: `Plan ${id}`,
	is_active: id === 1,
	updated_at: '2026-10-01T00:00:00Z',
})

const ACCOUNT = {
	plans: [plan(1, 'MainPlan')],
	activePlanId: 1,
}
const GUEST = { plans: [], activePlanId: null }

const renderCard = (overrides: Partial<CalculatorContextType> = {}) => {
	const value = {
		umaBannerData: [UMA_BANNER],
		supportBannerData: [SUPPORT_BANNER],
		stepUpBannerData: [],
		scenarioData: [],
		anniversaryEventData: [],
		isPlanBusy: false,
		userPlannedBannerData: [],
		userPlannedPurchaseData: [],
		userStatsData: { ...DEFAULT_GUEST_STATS },
		copySharedPlan: vi.fn().mockResolvedValue(true),
		deletePlan: vi.fn().mockResolvedValue(true),
		switchPlan: vi.fn().mockResolvedValue(true),
		...ACCOUNT,
		...overrides,
	} as unknown as CalculatorContextType
	render(
		<AuthContext.Provider value={accountWithLimits()}>
			<CalculatorContext.Provider value={value}>
				<MemoryRouter initialEntries={[`/app/${LINK}`]}>
					<Routes>
						<Route path="/app/:publicId" element={<SharedPlanLanding publicId={LINK} />} />
						<Route path="/app" element={<p>The calculator</p>} />
					</Routes>
				</MemoryRouter>
			</CalculatorContext.Provider>
		</AuthContext.Provider>
	)
	return value
}

beforeEach(() => {
	vi.clearAllMocks()
	mockedSummary.mockResolvedValue(json(SUMMARY))
	// A fixed "today" between the two banners' ends, so the Kitasan row stays
	// "Passed" and the Satono row stays open. Unpinned, the Satono row passed
	// on 2026-11-01 and its "your max 301" became "Passed". Only Date is faked:
	// findBy's polling needs the real timers.
	vi.useFakeTimers({ toFake: ['Date'] })
	vi.setSystemTime(new Date('2026-10-27T12:00:00Z'))
})

afterEach(() => {
	vi.useRealTimers()
})

describe('SharedPlanLanding', () => {
	it("lists the plan's banners from the catalogue, with what a copy carries", async () => {
		renderCard()

		expect(await screen.findByText('Kitasan Black banner')).toBeInTheDocument()
		expect(screen.getByText('Satono support banner')).toBeInTheDocument()
		expect(screen.getByText('Uma banner')).toBeInTheDocument()
		expect(screen.getByText('Support banner')).toBeInTheDocument()
		// Each row's end date comes from the catalogue, not the summary.
		expect(screen.getByText('· ends 2026/10/23')).toBeInTheDocument()
		expect(screen.getByText('· ends 2026/11/1')).toBeInTheDocument()
		expect(screen.getByAltText('Kitasan Black')).toHaveAttribute('src', '/media/kitasan.png')
		expect(
			screen.getByText('2 banners · 1,200 pulls · Updated 2026/10/11 · Copied 3 times · Includes their notes')
		).toBeInTheDocument()
		expect(mockedSummary).toHaveBeenCalledWith(LINK)
	})

	it("shows each banner's pulls, the viewer's max and a shared note", async () => {
		renderCard()

		expect(await screen.findByText('1,000 pulls · your max Passed')).toBeInTheDocument()
		expect(screen.getByText('200 pulls · your max 301')).toBeInTheDocument()
		expect(screen.getByText('Spark her')).toBeInTheDocument()
	})

	it('bands a scenario above the banner it launched with, as the calculator does', async () => {
		renderCard({
			scenarioData: [
				// Pinned to Satono's timeline by id, as a real scenario is.
				{ id: 7, name: "Project L'Arc", image: null, banner_timeline: 30, start_date: '2026-10-20T12:00:00Z' },
			],
		} as unknown as Partial<CalculatorContextType>)

		const band = await screen.findByRole('link', { name: "Project L'Arc" })
		const items = screen.getAllByRole('listitem')
		const bandItem = items.findIndex((item) => item.contains(band))
		// Between the two rows: after Kitasan's, before Satono's.
		expect(items[bandItem - 1]).toHaveTextContent('Kitasan Black banner')
		expect(items[bandItem + 1]).toHaveTextContent('Satono support banner')
		// The band takes no row's place in the projection: each max is still its own row's.
		expect(screen.getByText('200 pulls · your max 301')).toBeInTheDocument()
	})

	it('counts a step-up row in steps', async () => {
		const stepUp = { id: 500, name: 'Step-up banner', image: null, banner_timeline: { start_date: '2099-01-01T12:00:00Z', end_date: '2099-01-10T12:00:00Z' } }
		mockedSummary.mockResolvedValue(
			json({ ...SUMMARY, rows: [{ banner_uma: null, banner_support: null, banner_step_up: 500, number_of_pulls: 4, reserved_copies: 0 }] })
		)
		renderCard({ stepUpBannerData: [stepUp] } as unknown as Partial<CalculatorContextType>)

		expect(await screen.findByText('4 steps · your max 0')).toBeInTheDocument()
	})

	it('leaves the counts off on an API that sends ids alone', async () => {
		mockedSummary.mockResolvedValue(
			new Response(JSON.stringify({ ...SUMMARY, rows: [{ banner_uma: 100, banner_support: null, banner_step_up: null }] }))
		)
		renderCard()

		expect(await screen.findByText('Kitasan Black banner')).toBeInTheDocument()
		expect(screen.queryByText(/your max/i)).not.toBeInTheDocument()
	})

	it("says which date a row's max is for, only when it isn't the end", async () => {
		const [first, second] = SUMMARY.rows
		mockedSummary.mockResolvedValue(json({ ...SUMMARY, rows: [first, { ...second, count_to: 'start' }] }))
		renderCard()

		expect(await screen.findByText(/· counted to/)).toBeInTheDocument()
		expect(screen.getAllByText(/· counted to/)).toHaveLength(1)
	})

	it('copies nothing just by being opened', async () => {
		const value = renderCard()

		await screen.findByText('Kitasan Black banner')

		expect(value.copySharedPlan).not.toHaveBeenCalled()
	})

	it('says so when the link is wrong or sharing is off', async () => {
		mockedSummary.mockResolvedValue(json({ error: 'Plan not found' }, 404))
		renderCard()

		expect(await screen.findByText("This plan isn't shared, or the link is wrong.")).toBeInTheDocument()
		expect(screen.getByRole('link', { name: 'Go to the calculator' })).toHaveAttribute('href', '/app')
	})

	describe('signed in', () => {
		it('copies under the name given and opens the calculator', async () => {
			const value = renderCard()
			const field = await screen.findByLabelText('Name your copy')
			expect(field).toHaveValue('Copied plan')
			await userEvent.clear(field)
			await userEvent.type(field, 'Kitasan route')

			await userEvent.click(screen.getByRole('button', { name: 'Copy to my plans' }))

			expect(value.copySharedPlan).toHaveBeenCalledWith(LINK, { name: 'Kitasan route' })
			expect(await screen.findByText('The calculator')).toBeInTheDocument()
		})

		it('stays on the card when the copy fails', async () => {
			const value = renderCard({ copySharedPlan: vi.fn().mockResolvedValue(false) })

			await userEvent.click(await screen.findByRole('button', { name: 'Copy to my plans' }))

			expect(value.copySharedPlan).toHaveBeenCalled()
			expect(screen.queryByText('The calculator')).not.toBeInTheDocument()
		})

		it('is not offered at the plan cap', async () => {
			renderCard({
				plans: Array.from({ length: 5 }, (_, i) => plan(i + 1, `Plan000${i}`)),
			})

			expect(await screen.findByRole('button', { name: 'Copy to my plans' })).toBeDisabled()
			expect(screen.getByText(/You have 5 of 5 plans\. Supporters can keep up to 60\./)).toBeInTheDocument()
			expect(screen.getByRole('link', { name: 'More plans on Patreon' })).toBeInTheDocument()
			expect(screen.getByText('Delete one to make room.')).toBeInTheDocument()
		})

		it('says how many to delete when a pledge that ended left more than fit', async () => {
			renderCard({ plans: Array.from({ length: 12 }, (_, i) => plan(i + 1, `Plan00${i + 10}`)) })

			expect(await screen.findByText('Delete 8 to make room.')).toBeInTheDocument()
		})

		it('deletes a plan from the card at the cap, asking first', async () => {
			const value = renderCard({
				plans: Array.from({ length: 5 }, (_, i) => plan(i + 1, `Plan000${i}`)),
			})

			await userEvent.click(await screen.findByRole('button', { name: 'Delete Plan 3' }))
			expect(value.deletePlan).not.toHaveBeenCalled()

			await userEvent.click(screen.getByRole('button', { name: 'Yes, delete' }))
			expect(value.deletePlan).toHaveBeenCalledWith(3)
		})

		it("offers to open the owner's own plan instead", async () => {
			const value = renderCard({ plans: [plan(1, 'MainPlan'), plan(2, LINK)] })

			await userEvent.click(await screen.findByRole('button', { name: 'Open it' }))

			expect(value.switchPlan).toHaveBeenCalledWith(2)
			expect(await screen.findByText('The calculator')).toBeInTheDocument()
		})
	})

	describe('as a guest', () => {
		it('copies straight away onto an empty device', async () => {
			const value = renderCard(GUEST)

			expect(screen.queryByLabelText('Name your copy')).not.toBeInTheDocument()
			await userEvent.click(await screen.findByRole('button', { name: 'Copy to this device' }))

			expect(value.copySharedPlan).toHaveBeenCalledWith(LINK, { includeStats: false })
			expect(await screen.findByText('The calculator')).toBeInTheDocument()
		})

		it('asks before replacing a plan already on the device', async () => {
			const value = renderCard({
				...GUEST,
				userPlannedBannerData: [{ tempId: 1 } as unknown as UserPlannedBanner],
			})

			await userEvent.click(await screen.findByRole('button', { name: 'Copy to this device' }))

			expect(screen.getByText('Replace the plan on this device?')).toBeInTheDocument()
			expect(screen.getByText('Your banners here will be replaced.')).toBeInTheDocument()
			expect(value.copySharedPlan).not.toHaveBeenCalled()

			await userEvent.click(screen.getByRole('button', { name: 'Replace it' }))

			expect(value.copySharedPlan).toHaveBeenCalledWith(LINK, { includeStats: false })
		})

		describe('when the owner shared their stats', () => {
			const ownStats = { ...DEFAULT_GUEST_STATS, current_carat: 1500 }
			beforeEach(() => {
				mockedSummary.mockResolvedValue(json({ ...SUMMARY, share_stats: true }))
			})

			it("keeps the guest's own unless they tick the box", async () => {
				// No rows, and the guest's carats are not touched: nothing to ask.
				const value = renderCard({ ...GUEST, userStatsData: ownStats })

				const box = await screen.findByRole('checkbox', { name: /Use their resources/ })
				expect(box).not.toBeChecked()
				await userEvent.click(screen.getByRole('button', { name: 'Copy to this device' }))

				expect(screen.queryByText('Replace the plan on this device?')).not.toBeInTheDocument()
				expect(value.copySharedPlan).toHaveBeenCalledWith(LINK, { includeStats: false })
			})

			it('takes them when ticked, after asking about the guest\'s own', async () => {
				const value = renderCard({ ...GUEST, userStatsData: ownStats })

				await userEvent.click(await screen.findByRole('checkbox', { name: /Use their resources/ }))
				await userEvent.click(screen.getByRole('button', { name: 'Copy to this device' }))

				expect(screen.getByText('Your banners, carats and purchases here will be replaced.')).toBeInTheDocument()
				expect(value.copySharedPlan).not.toHaveBeenCalled()
				await userEvent.click(screen.getByRole('button', { name: 'Replace it' }))
				expect(value.copySharedPlan).toHaveBeenCalledWith(LINK, { includeStats: true })
			})

			it('offers no box to an account, whose copy keeps them on that plan alone', async () => {
				renderCard()
				// Stated instead, since the account copy takes them.
				expect(await screen.findByText(/Includes their resources and notes/)).toBeInTheDocument()
				expect(screen.queryByRole('checkbox', { name: /Use their resources/ })).not.toBeInTheDocument()
			})
		})
	})
})
