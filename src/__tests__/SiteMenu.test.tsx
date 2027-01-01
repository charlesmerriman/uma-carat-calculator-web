/**
 * SiteMenu — the last control in the navbar: the account, the theme, the
 * changelog and feedback in one menu, for a guest too (ProfileMenu until 2026-11-24).
 *
 * What is worth pinning: the trigger says WHO is signed in (the chosen name,
 * else the handle), the handle is still reachable from the menu when a chosen
 * name is shown, the popover idiom (aria-expanded, Escape) holds, a guest can
 * reach the theme and the links, and the Theme row opens the real picker.
 */
import { StrictMode } from 'react'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SiteMenu } from '../components/navbar/SiteMenu'
import { UmadumpPanelSlot } from '../components/umadump/UmadumpPanelSlot'
import { ThemeProvider } from '../services/ThemeProvider'
import type { Account, AccountStatus } from '../types/account'
import { addToTray, bindTray, currentTray, resetTrayForTests } from '../services/adminTray'
import { EMPTY_DRAFT } from '../components/admin/form/draft'
import { forgetMotionMode } from '../services/motionStore'

const auth = vi.hoisted(() => ({
	isLoggedIn: true,
	status: 'ready' as AccountStatus,
	account: null as Account | null,
	isSupporter: false,
	refresh: vi.fn(),
	signOut: vi.fn(),
}))
vi.mock('../services/AuthContext', () => ({ useAccount: () => auth }))
// Outside /app there is no calculator context; the menu must cope with null.
// A test that needs the planner's state sets `calculator.value`.
const calculator = vi.hoisted(() => ({ value: null as { isGuestPlanStored: boolean } | null }))
vi.mock('../services/CalculatorContext', () => ({ useCalculatorDataSafe: () => calculator.value }))

function account(overrides: Partial<Account> = {}): Account {
	return {
		username: 'user_a3f9c1',
		display_name: '',
		show_supporter_badge: true,
		avatar_url: null,
		oshis: [],
		oshi_slots: 0,
		oshi_variants: false,
		early_access: false,
		linked_providers: [{ provider: 'google', linked_at: '2026-07-02' }],
		supporter: { is_supporter: false },
		...overrides,
	}
}

function renderMenu() {
	// The real ThemeProvider, so the Theme row is tested against the real
	// picker and the real list of themes.
	return render(
		<ThemeProvider>
			<MemoryRouter>
				<SiteMenu />
			</MemoryRouter>
		</ThemeProvider>,
	)
}

const trigger = () => screen.getByRole('button', { name: /account menu/i })

// The mode nobody has to pick: the tests' own is None (test/setup.ts).
beforeEach(forgetMotionMode)

beforeEach(() => {
	auth.isLoggedIn = true
	auth.status = 'ready'
	auth.account = null
	calculator.value = null
	auth.signOut.mockReset().mockResolvedValue(undefined)
})

describe('SiteMenu trigger, signed in', () => {
	it('carries the chosen name', () => {
		auth.account = account({ display_name: 'Rhondal' })

		renderMenu()

		expect(trigger()).toHaveAttribute('title', 'Signed in as Rhondal')
		expect(within(trigger()).getByText('Rhondal')).toBeInTheDocument()
	})

	it('falls back to the handle when no name is chosen', () => {
		auth.account = account()

		renderMenu()

		expect(trigger()).toHaveAttribute('title', 'Signed in as user_a3f9c1')
		expect(within(trigger()).getByText('user_a3f9c1')).toBeInTheDocument()
	})

	it('shows no name while the account is still loading', () => {
		auth.status = 'loading'

		renderMenu()

		expect(trigger()).toHaveAttribute('title', 'Account menu')
		expect(trigger()).toHaveTextContent('')
	})
})

describe('SiteMenu popover, signed in', () => {
	it('opens with Account and Sign out, keeps the handle under a chosen name, and closes on Escape', () => {
		auth.account = account({
			display_name: 'Rhondal',
			supporter: { is_supporter: true, tier: 'Junior Class', benefits: ['ad_free'] },
		})

		renderMenu()
		expect(trigger()).toHaveAttribute('aria-expanded', 'false')
		fireEvent.click(trigger())

		expect(trigger()).toHaveAttribute('aria-expanded', 'true')
		const menu = screen.getByRole('navigation')
		expect(within(menu).getByText('Rhondal')).toBeInTheDocument()
		expect(within(menu).getByText('user_a3f9c1')).toBeInTheDocument()
		expect(within(menu).getByText('Supporter · Junior Class')).toBeInTheDocument()
		expect(screen.getByRole('link', { name: /^account$/i })).toHaveAttribute('href', '/account')
		expect(screen.getByRole('link', { name: 'Collection' }).nextElementSibling).toBe(screen.getByRole('link', { name: 'Your Posts' }))
		expect(screen.getByRole('link', { name: 'Your Posts' })).toHaveAttribute('href', '/app/posts')
		expect(screen.getByRole('button', { name: /sign out/i })).toBeInTheDocument()

		fireEvent.keyDown(document, { key: 'Escape' })
		expect(screen.queryByRole('navigation')).toBeNull()
		expect(trigger()).toHaveAttribute('aria-expanded', 'false')
	})

	it('does not repeat the handle in the menu when it is already the name', () => {
		auth.account = account()

		renderMenu()
		fireEvent.click(trigger())

		expect(within(screen.getByRole('navigation')).getAllByText('user_a3f9c1')).toHaveLength(1)
		expect(within(screen.getByRole('navigation')).getByText('Signed in')).toBeInTheDocument()
	})
})

describe('SiteMenu, the rows everyone gets', () => {
	it('links the changelog and feedback, and leaves About and FAQ to the footer', () => {
		auth.account = account()

		renderMenu()
		fireEvent.click(trigger())

		for (const [name, href] of [['Changelog', '/changelog'], ['Feedback', '/feedback']]) {
			expect(screen.getByRole('link', { name })).toHaveAttribute('href', href)
		}
		for (const name of ['About', 'FAQ']) expect(screen.queryByRole('link', { name })).toBeNull()
	})

	it('opens the theme picker under the Theme row, and keeps the menu open after a pick', () => {
		auth.account = account()

		renderMenu()
		fireEvent.click(trigger())
		const themeRow = screen.getByRole('button', { name: /^theme/i })
		expect(themeRow).toHaveAttribute('aria-expanded', 'false')
		// Folded away until asked for: the menu opens short.
		expect(screen.queryByRole('button', { name: 'Switch to Dark theme' })).toBeNull()

		fireEvent.click(themeRow)
		expect(themeRow).toHaveAttribute('aria-expanded', 'true')
		fireEvent.click(screen.getByRole('button', { name: 'Switch to Dark theme' }))

		// The row names the theme now in use, and the menu is still there to
		// change it again.
		expect(screen.getByRole('navigation')).toBeInTheDocument()
		expect(themeRow).toHaveTextContent('Dark')
		expect(screen.getByRole('button', { name: 'Switch to Dark theme' })).toHaveAttribute('aria-pressed', 'true')
	})
})

describe('SiteMenu for a guest', () => {
	const guestTrigger = () => screen.getByRole('button', { name: 'Menu' })

	beforeEach(() => {
		auth.isLoggedIn = false
	})

	it('is a plain menu button that opens on signing in, the theme and the links', () => {
		renderMenu()
		expect(screen.queryByRole('button', { name: /account menu/i })).toBeNull()
		fireEvent.click(guestTrigger())

		expect(screen.getByRole('link', { name: /sign in to sync/i })).toHaveAttribute('href', '/login')
		expect(screen.getByRole('button', { name: /^theme/i })).toBeInTheDocument()
		expect(screen.getByRole('link', { name: 'Changelog' })).toHaveAttribute('href', '/changelog')
		expect(screen.queryByRole('link', { name: 'FAQ' })).toBeNull()
		// Nothing that belongs to an account.
		expect(screen.queryByRole('link', { name: /^account$/i })).toBeNull()
		expect(screen.queryByRole('link', { name: /collection/i })).toBeNull()
		expect(screen.queryByRole('link', { name: 'Your Posts' })).toBeNull()
		expect(screen.queryByRole('button', { name: /sign out/i })).toBeNull()
	})

	it('says where the plan is kept, in the words the bar\'s tooltip uses', () => {
		calculator.value = { isGuestPlanStored: true }
		renderMenu()
		fireEvent.click(guestTrigger())
		// "In this browser" is the whole claim: never just "saved".
		expect(screen.getByRole('link', { name: /sign in to sync/i })).toHaveTextContent('Your plan is saved in this browser.')
	})

	it('says so when this browser is not keeping the plan', () => {
		calculator.value = { isGuestPlanStored: false }
		renderMenu()
		fireEvent.click(guestTrigger())
		expect(screen.getByRole('link', { name: /sign in to sync/i })).toHaveTextContent("This browser isn't saving your plan.")
	})

	it('closes on Escape and hands focus back to the button', () => {
		renderMenu()
		fireEvent.click(guestTrigger())
		fireEvent.keyDown(document, { key: 'Escape' })
		expect(screen.queryByRole('navigation')).toBeNull()
		expect(guestTrigger()).toHaveFocus()
	})
})

describe('SiteMenu sign-out with unpublished admin changes (notes/admin-mode-plan.md, PR 14)', () => {
	it('asks before dropping them, and keeps them when the answer is no', () => {
		auth.account = account()
		bindTray('user_tray')
		addToTray({ resource: 'uma', id: 1, label: 'Kitasan Black', body: { fields: { name: 'x' } }, draft: EMPTY_DRAFT, pictures: {}, previews: [] })
		const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
		try {
			renderMenu()
			fireEvent.click(trigger())
			fireEvent.click(screen.getByRole('button', { name: /sign out/i }))
			expect(confirm).toHaveBeenCalledWith('Sign out and drop 1 unpublished admin change?')
			expect(auth.signOut).not.toHaveBeenCalled()
			expect(currentTray()).toHaveLength(1)
		} finally {
			confirm.mockRestore()
			resetTrayForTests()
		}
	})
})

// The umadump folder watch's row (components/umadump/UmadumpMenuRow.tsx).
describe('SiteMenu, the Umadump row', () => {
	// A link to /app elsewhere, a button that opens the panel inside /app.
	const row = () => screen.queryByRole('link', { name: /Umadump/ }) ?? screen.queryByRole('button', { name: /Umadump/ })
	const browser = window as unknown as Record<string, unknown>
	beforeEach(() => {
		browser.showDirectoryPicker = vi.fn()
		auth.account = account()
	})
	afterEach(() => {
		delete browser.showDirectoryPicker
	})

	it('is drawn only where the watch can work: signed in, in a browser that reads folders', () => {
		const { unmount } = renderMenu()
		fireEvent.click(trigger())
		expect(row()).toBeInTheDocument()
		unmount()

		delete browser.showDirectoryPicker
		const firefox = renderMenu()
		fireEvent.click(trigger())
		expect(row()).toBeNull()
		firefox.unmount()

		browser.showDirectoryPicker = vi.fn()
		auth.isLoggedIn = false
		auth.status = 'anonymous'
		auth.account = null
		renderMenu()
		fireEvent.click(screen.getByRole('button', { name: /menu/i }))
		expect(row()).toBeNull()
	})

	it('leads into the calculator from a page the watch does not run on', () => {
		renderMenu()
		fireEvent.click(trigger())
		expect(row()).toHaveAttribute('href', '/app')
	})

	it('has the panel open on arrival, through StrictMode mounting its frame twice', async () => {
		const outside = renderMenu()
		fireEvent.click(trigger())
		fireEvent.click(row() as HTMLElement)
		outside.unmount()
		render(
			<StrictMode>
				<MemoryRouter>
					<UmadumpPanelSlot />
				</MemoryRouter>
			</StrictMode>,
		)
		const panel = await screen.findByRole('complementary', { name: 'Umadump' })
		fireEvent.click(within(panel).getByRole('button', { name: 'Close umadump' }))
	})

	it('opens the panel inside /app, and closing it hands the focus back to the menu', async () => {
		render(
			<ThemeProvider>
				<MemoryRouter>
					<SiteMenu />
					<UmadumpPanelSlot />
				</MemoryRouter>
			</ThemeProvider>,
		)
		fireEvent.click(trigger())
		fireEvent.click(row() as HTMLElement)
		expect(row()).toBeNull()
		const panel = await screen.findByRole('complementary', { name: 'Umadump' })
		await waitFor(() => expect(within(panel).getByRole('heading', { name: 'Umadump' })).toHaveFocus())
		fireEvent.keyDown(within(panel).getByRole('heading'), { key: 'Escape' })
		await waitFor(() => expect(screen.queryByRole('complementary', { name: 'Umadump' })).toBeNull())
		expect(trigger()).toHaveFocus()
	})
})

describe('the Animations row', () => {
	afterEach(() => {
		localStorage.clear()
		document.documentElement.removeAttribute('data-motion')
	})

	it.each([true, false])('sets how much of the site moves, and the menu stays open (signed in: %s)', (signedIn) => {
		auth.isLoggedIn = signedIn
		renderMenu()
		fireEvent.click(screen.getByRole('button', { name: signedIn ? /account menu/i : /^menu$/i }))
		const row = within(screen.getByRole('group', { name: 'Animations' }))
		expect(row.getAllByRole('button').map((button) => button.textContent)).toEqual(['None', 'Normal', 'Max'])
		expect(row.getByRole('button', { name: 'Normal' })).toHaveAttribute('aria-pressed', 'true')

		fireEvent.click(row.getByRole('button', { name: 'Max' }))

		expect(row.getByRole('button', { name: 'Max' })).toHaveAttribute('aria-pressed', 'true')
		expect(document.documentElement).toHaveAttribute('data-motion', 'max')
		expect(screen.getByText('Theme')).toBeInTheDocument()
	})
})
