/**
 * PlanSwitcher: the PLANS bar above the banner sheet.
 *
 * The plan LOGIC is the provider's and is tested in
 * calculatorProviderPlans.test.tsx. These cover what only the component
 * decides: who sees it at all, which controls are offered, and that it hands
 * the right arguments to the right action.
 *
 * Both layouts (the tabs, and the narrow dropdown) are always in the DOM and a
 * container query shows one of them. jsdom applies no CSS, so both are
 * reachable here, which is what lets one file cover the two. They are told
 * apart the way a person would: the tabs live in the "Plans" navigation, the
 * dropdown is the button that says it opens the plan menu.
 */

import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { PATREON_URL } from '../constants/links'
import { PlanSwitcher } from '../components/carat-calculator/PlanSwitcher'
import { AuthContext, type AuthContextType } from '../services/AuthContext'
import { CalculatorContext } from '../services/CalculatorContext'
import { planFeedFetch } from '../services/galleryFetchCalls'
import { accountWithLimits } from '../test/accountWithLimits'
import { TestQueryProvider } from '../test/TestQueryProvider'
import type { CalculatorContextType, Plan } from '../types'

vi.mock('../services/galleryFetchCalls', async () => ({
	...(await vi.importActual<typeof import('../services/galleryFetchCalls')>('../services/galleryFetchCalls')),
	planFeedFetch: vi.fn(),
}))

const plan = (id: number, name: string, isActive = false): Plan => ({
	id,
	name,
	is_active: isActive,
	updated_at: '2026-09-17T00:00:00Z',
})

const actions = () => ({
	switchPlan: vi.fn().mockResolvedValue(true),
	createPlan: vi.fn().mockResolvedValue(true),
	renamePlan: vi.fn().mockResolvedValue(true),
	deletePlan: vi.fn().mockResolvedValue(true),
	setSeparateIncome: vi.fn().mockResolvedValue(true),
	setPlanSharing: vi.fn().mockResolvedValue(true),
	resetPlanLink: vi.fn().mockResolvedValue(true),
})

const renderSwitcher = (overrides: Partial<CalculatorContextType> = {}, auth?: AuthContextType) => {
	const value = {
		plans: [plan(1, 'Main plan', true), plan(2, 'What if')],
		activePlanId: 1,
		isPlanBusy: false,
		...actions(),
		...overrides,
	} as unknown as CalculatorContextType
	render(
		<AuthContext.Provider value={auth}>
			<CalculatorContext.Provider value={value}>
				<PlanSwitcher />
			</CalculatorContext.Provider>
		</AuthContext.Provider>
	)
	return value
}

const manyPlans = (count: number) =>
	Array.from({ length: count }, (_, index) => plan(index + 1, `Plan ${index + 1}`, index === 0))

/** The wide layout: one tab per plan, plus "New". */
const tabs = () => within(screen.getByRole('navigation', { name: 'Plans' }))
/** The "..." beside the tabs. */
const openOptions = () => userEvent.click(screen.getByRole('button', { name: /^Options for / }))
/** The narrow layout's single dropdown. */
const openDropdown = () => userEvent.click(screen.getByRole('button', { name: /open the plan menu/i }))

describe('PlanSwitcher', () => {
	it('renders nothing for a guest, bar included', () => {
		const { container } = render(
			<CalculatorContext.Provider
				value={{ plans: [], activePlanId: null } as unknown as CalculatorContextType}
			>
				<PlanSwitcher />
			</CalculatorContext.Provider>
		)
		expect(container).toBeEmptyDOMElement()
	})

	describe('tabs', () => {
		it('shows a tab per plan and marks the open one', () => {
			renderSwitcher()
			expect(tabs().getByRole('button', { name: 'Main plan' })).toHaveAttribute('aria-current', 'true')
			expect(tabs().getByRole('button', { name: 'What if' })).not.toHaveAttribute('aria-current')
		})

		it('switches in one click', async () => {
			const value = renderSwitcher()
			await userEvent.click(tabs().getByRole('button', { name: 'What if' }))
			expect(value.switchPlan).toHaveBeenCalledWith(2)
		})

		it('keeps the open tab enabled while another plan loads, and locks the rest', () => {
			renderSwitcher({ isPlanBusy: true })
			expect(tabs().getByRole('button', { name: 'Main plan' })).toBeEnabled()
			expect(tabs().getByRole('button', { name: 'What if' })).toBeDisabled()
		})

		it('"New" goes straight to the name form, with nothing behind it to go back to', async () => {
			const value = renderSwitcher()
			await userEvent.click(tabs().getByRole('button', { name: 'New' }))
			expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument()
			await userEvent.type(screen.getByPlaceholderText('Plan name'), '  Anniversary  ')
			await userEvent.click(screen.getByRole('button', { name: 'Create' }))
			expect(value.createPlan).toHaveBeenCalledWith('Anniversary', undefined)
		})

		it('gives way to one dropdown when there are more plans than tabs', async () => {
			const value = renderSwitcher({ plans: manyPlans(60) }, accountWithLimits({ plans: 60 }))
			expect(tabs().queryByRole('button', { name: 'Plan 2' })).not.toBeInTheDocument()
			await userEvent.click(tabs().getByRole('button', { name: 'Plan: Plan 1. Choose another plan' }))
			expect(screen.getAllByRole('menuitemradio')).toHaveLength(60)
			await userEvent.click(screen.getByRole('menuitemradio', { name: 'Plan 41' }))
			expect(value.switchPlan).toHaveBeenCalledWith(41)
		})
	})

	describe('with no room for another plan', () => {
		const message = (text: string) => screen.getByText((_, node) => node?.tagName === 'P' && node.textContent?.trim() === text)
		const link = () => screen.queryByRole('link', { name: 'More plans on Patreon' })

		it('says so on "New", with the way to more', async () => {
			const value = renderSwitcher({ plans: manyPlans(5) }, accountWithLimits())
			await userEvent.click(tabs().getByRole('button', { name: 'New' }))
			expect(message('You have 5 of 5 plans. Supporters can keep up to 60. More plans on Patreon')).toBeInTheDocument()
			expect(link()).toHaveAttribute('href', PATREON_URL)
			await userEvent.click(screen.getByRole('button', { name: 'Close' }))
			expect(link()).not.toBeInTheDocument()
			expect(value.createPlan).not.toHaveBeenCalled()
		})

		it.each(['New plan', 'Duplicate this plan'])('says so on "%s" in the menu, and goes back to it', async (item) => {
			renderSwitcher({ plans: manyPlans(10) }, accountWithLimits({ plans: 10 }))
			await openDropdown()
			await userEvent.click(screen.getByRole('menuitem', { name: item }))
			expect(message('You have 10 of 10 plans. Supporters can keep up to 60. More plans on Patreon')).toBeInTheDocument()
			await userEvent.click(screen.getByRole('button', { name: 'Back' }))
			expect(screen.getByRole('menuitem', { name: item })).toBeInTheDocument()
		})

		it('has nothing to offer at the highest number', async () => {
			renderSwitcher({ plans: manyPlans(60) }, accountWithLimits({ plans: 60 }))
			await userEvent.click(tabs().getByRole('button', { name: 'New' }))
			expect(message('You have 60 of 60 plans.')).toBeInTheDocument()
			expect(link()).not.toBeInTheDocument()
		})

		it('counts every plan a pledge that ended left behind, and still switches between them', async () => {
			const value = renderSwitcher({ plans: manyPlans(12) }, accountWithLimits())
			await userEvent.click(tabs().getByRole('button', { name: 'New' }))
			expect(message('You have 12 of 5 plans. Supporters can keep up to 60. More plans on Patreon')).toBeInTheDocument()
			await openDropdown()
			await userEvent.click(screen.getByRole('menuitemradio', { name: 'Plan 12' }))
			expect(value.switchPlan).toHaveBeenCalledWith(12)
		})

		it('leaves the answer to the server until the account has loaded', async () => {
			renderSwitcher({ plans: manyPlans(5) })
			await userEvent.click(tabs().getByRole('button', { name: 'New' }))
			expect(screen.getByPlaceholderText('Plan name')).toBeInTheDocument()
		})
	})

	describe('the options menu beside the tabs', () => {
		it('offers the actions without repeating the plan list', async () => {
			renderSwitcher()
			await openOptions()
			expect(screen.getByRole('menuitem', { name: 'Rename' })).toBeInTheDocument()
			expect(screen.queryByRole('menuitemradio')).not.toBeInTheDocument()
			expect(screen.queryByRole('menuitem', { name: 'New plan' })).not.toBeInTheDocument()
		})

		it('duplicates the OPEN plan, suggesting a name', async () => {
			const value = renderSwitcher()
			await openOptions()
			await userEvent.click(screen.getByRole('menuitem', { name: 'Duplicate this plan' }))
			expect(screen.getByPlaceholderText('Plan name')).toHaveValue('Main plan copy')
			await userEvent.click(screen.getByRole('button', { name: 'Duplicate' }))
			expect(value.createPlan).toHaveBeenCalledWith('Main plan copy', 1)
		})

		it('renames the open plan', async () => {
			const value = renderSwitcher()
			await openOptions()
			await userEvent.click(screen.getByRole('menuitem', { name: 'Rename' }))
			const input = screen.getByPlaceholderText('Plan name')
			expect(input).toHaveValue('Main plan')
			await userEvent.clear(input)
			await userEvent.type(input, 'F2P')
			await userEvent.click(screen.getByRole('button', { name: 'Save' }))
			expect(value.renamePlan).toHaveBeenCalledWith(1, 'F2P')
		})

		it('"Back" from a form returns to the menu it came from', async () => {
			renderSwitcher()
			await openOptions()
			await userEvent.click(screen.getByRole('menuitem', { name: 'Rename' }))
			await userEvent.click(screen.getByRole('button', { name: 'Back' }))
			expect(screen.getByRole('menuitem', { name: 'Rename' })).toBeInTheDocument()
		})

		it('asks before deleting, and deletes the open plan', async () => {
			const value = renderSwitcher()
			await openOptions()
			await userEvent.click(screen.getByRole('menuitem', { name: 'Delete this plan' }))
			expect(value.deletePlan).not.toHaveBeenCalled()
			await userEvent.click(screen.getByRole('button', { name: 'Delete plan' }))
			expect(value.deletePlan).toHaveBeenCalledWith(1)
		})

		it('will not offer to delete the only plan', async () => {
			renderSwitcher({ plans: [plan(1, 'Main plan', true)] })
			await openOptions()
			expect(screen.getByRole('menuitem', { name: 'Delete this plan' })).toBeDisabled()
		})

		it('closes when its own button is clicked again', async () => {
			renderSwitcher()
			await openOptions()
			await openOptions()
			expect(screen.queryByRole('menu')).not.toBeInTheDocument()
		})
	})

	describe('separate resources', () => {
		it('offers it unchecked for a plan on the account\'s stats, and turns it on in one click', async () => {
			const value = renderSwitcher()
			await openOptions()
			const item = screen.getByRole('menuitemcheckbox', { name: /separate resources/i })
			expect(item).toHaveAttribute('aria-checked', 'false')
			await userEvent.click(item)
			expect(value.setSeparateIncome).toHaveBeenCalledWith(1, true)
		})

		it('shows it checked for a plan with its own stats, and asks before turning it off', async () => {
			const value = renderSwitcher({
				plans: [{ ...plan(1, 'Alt account', true), income_profile_id: 7 }, plan(2, 'What if')],
			})
			await openOptions()
			const item = screen.getByRole('menuitemcheckbox', { name: /separate resources/i })
			expect(item).toHaveAttribute('aria-checked', 'true')
			await userEvent.click(item)
			// Nothing yet: the confirmation is showing.
			expect(value.setSeparateIncome).not.toHaveBeenCalled()
			await userEvent.click(screen.getByRole('button', { name: 'Use account resources' }))
			expect(value.setSeparateIncome).toHaveBeenCalledWith(1, false)
		})

		it('marks the tab of a plan that has its own resources, and says so on hover', () => {
			renderSwitcher({
				plans: [plan(1, 'Main plan', true), { ...plan(2, 'Alt account'), income_profile_id: 7 }],
			})
			const alt = tabs().getByRole('button', { name: 'Alt account' })
			expect(within(alt).getByTestId('own-resources-marker')).toBeInTheDocument()
			expect(alt).toHaveAttribute('title', expect.stringMatching(/its own resources/))
			expect(
				within(tabs().getByRole('button', { name: 'Main plan' })).queryByTestId('own-resources-marker')
			).not.toBeInTheDocument()
		})
	})

	// The old share links (notes/pull-plan-database-plan-3.md): they keep
	// working, no new ones are made, and turning one off is all that's left.
	describe('old share links', () => {
		const shareable = (sharing: Partial<Plan> = {}): Plan => ({
			...plan(1, 'Main plan', true),
			public_id: 'AbCd1234',
			is_shared: false,
			share_stats: false,
			share_notes: false,
			copy_count: 0,
			...sharing,
		})
		const openOldLink = async (): Promise<void> => {
			await openOptions()
			await userEvent.click(screen.getByRole('menuitem', { name: /Old Share Link/ }))
		}

		it('is offered only while the plan still has a link on', async () => {
			renderSwitcher({ plans: [shareable(), plan(2, 'What if')] })
			await openOptions()
			expect(screen.queryByRole('menuitem', { name: /share link/i })).not.toBeInTheDocument()
		})

		it('is not offered by an API older than sharing', async () => {
			renderSwitcher()
			await openOptions()
			expect(screen.queryByRole('menuitem', { name: /share link/i })).not.toBeInTheDocument()
		})

		it('shows the link and the count, with no options and no reset', async () => {
			renderSwitcher({ plans: [shareable({ is_shared: true, copy_count: 3 }), plan(2, 'What if')] })
			await openOldLink()
			expect(screen.getByRole('textbox', { name: 'Share link' })).toHaveValue(`${window.location.origin}/plan/AbCd1234`)
			expect(screen.getByText('Copied 3 times.')).toBeInTheDocument()
			expect(screen.queryByRole('checkbox', { name: /Include my/ })).toBeNull()
			expect(screen.queryByRole('switch')).toBeNull()
			expect(screen.queryByRole('button', { name: 'Reset link' })).toBeNull()
		})

		it('turns the link off', async () => {
			const value = renderSwitcher({ plans: [shareable({ is_shared: true }), plan(2, 'What if')] })
			await openOldLink()
			await userEvent.click(screen.getByRole('button', { name: 'Turn off' }))
			expect(value.setPlanSharing).toHaveBeenCalledWith(1, { is_shared: false })
		})
	})

	describe('the narrow dropdown', () => {
		it('names the open plan and lists every plan with the open one ticked', async () => {
			renderSwitcher()
			expect(screen.getByRole('button', { name: /Plan: Main plan/ })).toBeInTheDocument()
			await openDropdown()
			expect(screen.getByRole('menuitemradio', { name: 'Main plan' })).toHaveAttribute('aria-checked', 'true')
			expect(screen.getByRole('menuitemradio', { name: 'What if' })).toHaveAttribute('aria-checked', 'false')
		})

		it('switches to the plan that was picked', async () => {
			const value = renderSwitcher()
			await openDropdown()
			await userEvent.click(screen.getByRole('menuitemradio', { name: 'What if' }))
			expect(value.switchPlan).toHaveBeenCalledWith(2)
		})

		it('has "New plan" in the menu, since there is no New button at this width', async () => {
			const value = renderSwitcher()
			await openDropdown()
			await userEvent.click(screen.getByRole('menuitem', { name: 'New plan' }))
			await userEvent.type(screen.getByPlaceholderText('Plan name'), 'Whale')
			await userEvent.click(screen.getByRole('button', { name: 'Create' }))
			expect(value.createPlan).toHaveBeenCalledWith('Whale', undefined)
		})
	})

	describe('Community plans', () => {
		const withAccess = (earlyAccess: boolean, overrides: Partial<CalculatorContextType> = {}) => {
			const value = {
				plans: [{ ...plan(1, 'Main plan', true), post_public_id: null }, plan(2, 'What if')],
				activePlanId: 1,
				isPlanBusy: false,
				// The post dialog reads the open plan's rows for its "Runs up to" line.
				userPlannedBannerData: [],
				scenarioData: [],
				...actions(),
				...overrides,
			} as unknown as CalculatorContextType
			const auth = {
				isLoggedIn: true, status: 'ready', isSupporter: earlyAccess, refresh: vi.fn(), signOut: vi.fn(),
				account: { display_name: 'Me', early_access: earlyAccess, oshis: [], oshi_slots: 1, oshi_uma_ids: [] },
			} as unknown as AuthContextType
			render(
				<AuthContext.Provider value={auth}>
					<CalculatorContext.Provider value={value}>
						<TestQueryProvider>
							<MemoryRouter>
								<PlanSwitcher />
							</MemoryRouter>
						</TestQueryProvider>
					</CalculatorContext.Provider>
				</AuthContext.Provider>
			)
		}

		it('offers "Share or post this plan" to any account, early access or not', async () => {
			// Open to everyone since 2026-11-30; the server still asks for a display name.
			withAccess(false)
			await openOptions()
			expect(screen.getByRole('menuitem', { name: 'Share or post this plan' })).toBeInTheDocument()
		})

		it('puts the one share item in the menu, and no Library button on the bar', async () => {
			withAccess(true)
			// The way in is the Calculator screen's own bar now (CalculatorTabs).
			expect(screen.queryByRole('link', { name: /Pull Plan Library|Library/ })).toBeNull()
			await openOptions()
			const item = screen.getByRole('menuitem', { name: 'Share or post this plan' })
			expect(within(item).queryByText(/Posted|By link|Only me|In the Library/)).toBeNull()
		})

		it.each([
			['link', 'By link'],
			['private', 'Only me'],
			['public', 'In the Library'],
		] as const)("marks a plan posted at %s with its level", async (level, mark) => {
			withAccess(true, { plans: [{ ...plan(1, 'Main plan', true), post_public_id: 'Post1234', post_visibility: level }] })
			await openOptions()
			expect(within(screen.getByRole('menuitem', { name: /Share or post this plan/ })).getByText(mark)).toBeInTheDocument()
		})

		it('says "Posted" on an API that sends no level', async () => {
			withAccess(true, { plans: [{ ...plan(1, 'Main plan', true), post_public_id: 'Post1234' }] })
			await openOptions()
			expect(within(screen.getByRole('menuitem', { name: /Share or post this plan/ })).getByText('Posted')).toBeInTheDocument()
		})

		it('hides the share item on an API without the field', async () => {
			withAccess(true, { plans: [plan(1, 'Main plan', true)] })
			await openOptions()
			expect(screen.queryByRole('menuitem', { name: /Share or post this plan/ })).toBeNull()
		})

		it('opens the dialog from the menu', async () => {
			vi.mocked(planFeedFetch).mockImplementation(() =>
				Promise.resolve(new Response(JSON.stringify({ count: 0, sort: 'top', window: 'week', limit: 20, has_more: false, results: [],
					filters: { sweat: [], strategies: [], ranges: [] } })))
			)
			withAccess(true)
			await openOptions()
			await userEvent.click(screen.getByRole('menuitem', { name: 'Share or post this plan' }))
			expect(screen.getByRole('dialog', { name: 'Share or Post This Plan' })).toBeInTheDocument()
		})
	})
})

