/**
 * AuthProvider — the seam every later account feature attaches to.
 *
 * The cases here are the ones whose failure modes are silent rather than loud:
 * a guest paying for a request they never needed, a revoked token leaving a
 * signed-in shell on screen, or a token dropped in one place going unnoticed in
 * another. None of those throw; they just quietly behave wrongly, which is
 * exactly what makes them worth pinning down now rather than after Phases 1-3
 * are built on top.
 */

import { render, screen, waitFor, act } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthProvider } from '../services/AuthProvider'
import { useAccount } from '../services/AuthContext'
import { accountFetch } from '../services/accountFetchCalls'
import { userLogout } from '../services/userServices'
import { AD_FREE_BODY_CLASS, AD_FREE_STORAGE_KEY } from '../services/adFreeClass'
import { getAuthToken, setAuthToken } from '../services/authToken'
import { BEFORE_SIGN_OUT_CAP_MS, registerBeforeSignOut } from '../services/beforeSignOut'
import type { Account } from '../types/account'
import { reloadPage } from '../services/reloadPage'
import { STAFF_MARKER_KEY } from '../services/staffMarker'
import { ADMIN_MODE_KEY, resetAdminModeStoreForTests, setAdminMode } from '../services/adminModeStore'

vi.mock('../services/accountFetchCalls', () => ({ accountFetch: vi.fn() }))
vi.mock('../services/userServices', () => ({ userLogout: vi.fn() }))
vi.mock('../services/reloadPage', () => ({ reloadPage: vi.fn() }))

const mockedFetch = vi.mocked(accountFetch)
const mockedLogout = vi.mocked(userLogout)
const mockedReload = vi.mocked(reloadPage)

function accountResponse(overrides: Partial<Account> = {}, status = 200): Response {
	const body: Account = {
		username: 'user_a3f9c1',
		display_name: '',
		show_supporter_badge: true,
		avatar_url: null,
		oshis: [],
		oshi_slots: 0,
		oshi_variants: false,
		early_access: false,
		linked_providers: [],
		supporter: { is_supporter: false },
		...overrides,
	}
	return { ok: status >= 200 && status < 300, status, json: async () => body } as unknown as Response
}

/** Renders the context values as text so assertions can read them off screen. */
const Probe = () => {
	const { isLoggedIn, status, account, isSupporter, signOut } = useAccount()
	return (
		<div>
			<span data-testid="logged-in">{String(isLoggedIn)}</span>
			<span data-testid="status">{status}</span>
			<span data-testid="username">{account?.username ?? '-'}</span>
			<span data-testid="supporter">{String(isSupporter)}</span>
			<button onClick={() => void signOut()}>sign out</button>
		</div>
	)
}

const renderProvider = () =>
	render(
		<AuthProvider>
			<Probe />
		</AuthProvider>
	)

beforeEach(() => {
	localStorage.clear()
	document.body.className = ''
	mockedFetch.mockReset()
	mockedLogout.mockReset()
	mockedLogout.mockResolvedValue({ message: 'ok' })
	mockedReload.mockReset()
	resetAdminModeStoreForTests()
})

describe('AuthProvider', () => {
	it('makes no request at all for a guest', async () => {
		renderProvider()

		expect(screen.getByTestId('status')).toHaveTextContent('anonymous')
		expect(screen.getByTestId('logged-in')).toHaveTextContent('false')
		// The guarantee that matters: most traffic is anonymous and must not pay
		// a round trip for a feature aimed at supporters.
		expect(mockedFetch).not.toHaveBeenCalled()
	})

	it('reports being signed in immediately, before the account arrives', () => {
		localStorage.setItem('authToken', 'a-real-token')
		// Never resolves, so this asserts the state on the very first render.
		mockedFetch.mockReturnValue(new Promise<Response>(() => {}))

		renderProvider()

		expect(screen.getByTestId('logged-in')).toHaveTextContent('true')
		expect(screen.getByTestId('status')).toHaveTextContent('loading')
	})

	it('loads the account when a token is present', async () => {
		localStorage.setItem('authToken', 'a-real-token')
		mockedFetch.mockResolvedValue(accountResponse())

		renderProvider()

		await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('ready'))
		expect(screen.getByTestId('username')).toHaveTextContent('user_a3f9c1')
	})

	it('exposes supporter status from the response', async () => {
		localStorage.setItem('authToken', 'a-real-token')
		mockedFetch.mockResolvedValue(
			accountResponse({ supporter: { is_supporter: true, tier: 'Classic Class', benefits: ['ad_free'] } })
		)

		renderProvider()

		await waitFor(() => expect(screen.getByTestId('supporter')).toHaveTextContent('true'))
	})

	it('drops a token the server rejects', async () => {
		localStorage.setItem('authToken', 'a-revoked-token')
		mockedFetch.mockResolvedValue(accountResponse({}, 401))

		renderProvider()

		// The point of /account being the source of truth: a token that has
		// stopped meaning anything must not keep rendering a signed-in shell.
		await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('anonymous'))
		expect(screen.getByTestId('logged-in')).toHaveTextContent('false')
		expect(getAuthToken()).toBeNull()
	})

	it('keeps the token when the lookup merely fails', async () => {
		localStorage.setItem('authToken', 'a-real-token')
		mockedFetch.mockRejectedValue(new Error('network down'))

		renderProvider()

		await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('error'))
		// A flaky network is not a sign-out. Discarding the token here would
		// silently log people out whenever the API hiccuped.
		expect(getAuthToken()).toBe('a-real-token')
		expect(screen.getByTestId('logged-in')).toHaveTextContent('true')
		expect(screen.getByTestId('supporter')).toHaveTextContent('false')
	})

	it('picks up a token stored after mount', async () => {
		mockedFetch.mockResolvedValue(accountResponse())
		renderProvider()

		expect(mockedFetch).not.toHaveBeenCalled()

		// What happens on the real sign-in path: socialAuth stores the token
		// through the same module, and the provider must notice without a reload.
		act(() => setAuthToken('a-real-token'))

		await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('ready'))
	})

	it('signs out locally even when the logout request fails', async () => {
		localStorage.setItem('authToken', 'a-real-token')
		mockedFetch.mockResolvedValue(accountResponse())
		mockedLogout.mockRejectedValue(new Error('offline'))

		renderProvider()
		await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('ready'))

		act(() => screen.getByRole('button', { name: 'sign out' }).click())

		// Refusing to sign out because the server could not be reached would
		// strand the user signed in on a shared machine.
		await waitFor(() => expect(screen.getByTestId('logged-in')).toHaveTextContent('false'))
		expect(getAuthToken()).toBeNull()
	})

	// The ad-free body class: Raptive's layout loads no ads while <body> carries
	// it, so it must track the server's answer and nothing else.
	describe('the ad-free body class', () => {
		it('follows ad_free on the account, and remembers it for the next load', async () => {
			localStorage.setItem('authToken', 'a-real-token')
			mockedFetch.mockResolvedValue(accountResponse({ ad_free: true }))

			renderProvider()
			await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('ready'))

			// The class is set by an effect one commit after "ready" renders, so
			// a slow runner can look before it lands: wait on the class itself.
			await waitFor(() => expect(document.body.classList.contains(AD_FREE_BODY_CLASS)).toBe(true))
			expect(localStorage.getItem(AD_FREE_STORAGE_KEY)).toBe('true')
		})

		it('comes off on sign-out, and the memory with it', async () => {
			localStorage.setItem('authToken', 'a-real-token')
			mockedFetch.mockResolvedValue(accountResponse({ ad_free: true }))

			renderProvider()
			await waitFor(() => expect(document.body.classList.contains(AD_FREE_BODY_CLASS)).toBe(true))

			act(() => screen.getByRole('button', { name: 'sign out' }).click())

			// The class follows `status`, which flips to anonymous one effect
			// after the token goes, so wait on the class itself.
			await waitFor(() => expect(document.body.classList.contains(AD_FREE_BODY_CLASS)).toBe(false))
			expect(screen.getByTestId('logged-in')).toHaveTextContent('false')
			expect(localStorage.getItem(AD_FREE_STORAGE_KEY)).toBeNull()
		})

		it('comes off when the server says the entitlement lapsed', async () => {
			// What the head-start script in index.html did from last time.
			localStorage.setItem('authToken', 'a-real-token')
			localStorage.setItem(AD_FREE_STORAGE_KEY, 'true')
			document.body.classList.add(AD_FREE_BODY_CLASS)
			mockedFetch.mockResolvedValue(accountResponse({ ad_free: false }))

			renderProvider()
			await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('ready'))

			// One effect after "ready", as above.
			await waitFor(() => expect(document.body.classList.contains(AD_FREE_BODY_CLASS)).toBe(false))
			expect(localStorage.getItem(AD_FREE_STORAGE_KEY)).toBeNull()
		})

		it('stays as the head start left it while the lookup merely fails', async () => {
			localStorage.setItem('authToken', 'a-real-token')
			localStorage.setItem(AD_FREE_STORAGE_KEY, 'true')
			document.body.classList.add(AD_FREE_BODY_CLASS)
			mockedFetch.mockRejectedValue(new Error('network down'))

			renderProvider()
			await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('error'))

			// A flaky network must not flip a supporter's page to ads.
			expect(document.body.classList.contains(AD_FREE_BODY_CLASS)).toBe(true)
			expect(localStorage.getItem(AD_FREE_STORAGE_KEY)).toBe('true')
		})
	})
})


describe('AuthProvider and Admin mode (notes/admin-mode-plan.md)', () => {
	const staff = { site_admin: { on: true, sections: ['today' as const], unlock: 'none' as const } }

	it('sets the staff marker from the server and reloads once, so the ad script goes', async () => {
		setAuthToken('staff-token')
		mockedFetch.mockResolvedValue(accountResponse(staff))
		const { unmount } = renderProvider()
		await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('ready'))
		// Set in an effect, which a busy machine runs after the status is on screen.
		await waitFor(() => expect(mockedReload).toHaveBeenCalledTimes(1))
		expect(localStorage.getItem(STAFF_MARKER_KEY)).toBe('true')
		unmount()

		// The next load finds the marker already set: no second reload.
		renderProvider()
		await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('ready'))
		expect(mockedReload).toHaveBeenCalledTimes(1)
	})

	it('never marks a player, and never reloads for one', async () => {
		setAuthToken('player-token')
		mockedFetch.mockResolvedValue(accountResponse({ site_admin: { on: false, sections: [], unlock: 'none' } }))
		renderProvider()
		await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('ready'))
		expect(localStorage.getItem(STAFF_MARKER_KEY)).toBeNull()
		expect(mockedReload).not.toHaveBeenCalled()
	})

	it('signing out clears the marker and both Admin mode switches', async () => {
		localStorage.setItem(STAFF_MARKER_KEY, 'true')
		setAuthToken('staff-token')
		setAdminMode(true)
		mockedFetch.mockResolvedValue(accountResponse(staff))
		renderProvider()
		await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('ready'))
		await act(async () => {
			screen.getByRole('button', { name: 'sign out' }).click()
		})
		await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('anonymous'))
		expect(localStorage.getItem(STAFF_MARKER_KEY)).toBeNull()
		expect(localStorage.getItem(ADMIN_MODE_KEY)).toBeNull()
		expect(getAuthToken()).toBeNull()
	})
})

// Saves that wait a moment before they are sent (the Collection grids) would
// leave after the token is gone and be refused. Sign-out runs them first
// (services/beforeSignOut.ts), and goes ahead whatever they do.
describe('AuthProvider and saves still waiting at sign-out', () => {
	let unregister = () => {}

	const signedIn = async () => {
		setAuthToken('a-real-token')
		mockedFetch.mockResolvedValue(accountResponse())
		renderProvider()
		await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('ready'))
	}

	afterEach(() => {
		unregister()
		unregister = () => {}
		vi.useRealTimers()
	})

	it('sends them first, with the token still there, then signs out', async () => {
		let answer = () => {}
		let tokenAtSave: string | null = null
		unregister = registerBeforeSignOut(() => {
			tokenAtSave = getAuthToken()
			return new Promise<void>((resolve) => (answer = resolve))
		})
		await signedIn()

		act(() => screen.getByRole('button', { name: 'sign out' }).click())
		// The save was started in the same tick as the click, token in hand.
		expect(tokenAtSave).toBe('a-real-token')
		// Until it is answered: no logout request, and still signed in.
		await act(async () => {})
		expect(mockedLogout).not.toHaveBeenCalled()
		expect(getAuthToken()).toBe('a-real-token')

		await act(async () => answer())
		await waitFor(() => expect(mockedLogout).toHaveBeenCalledTimes(1))
		await waitFor(() => expect(screen.getByTestId('logged-in')).toHaveTextContent('false'))
		expect(getAuthToken()).toBeNull()
	})

	it('does not wait past the cap for a save that never answers', async () => {
		unregister = registerBeforeSignOut(() => new Promise(() => {}))
		await signedIn()

		vi.useFakeTimers()
		act(() => screen.getByRole('button', { name: 'sign out' }).click())
		await act(async () => {
			await vi.advanceTimersByTimeAsync(BEFORE_SIGN_OUT_CAP_MS - 1)
		})
		expect(mockedLogout).not.toHaveBeenCalled()
		await act(async () => {
			await vi.advanceTimersByTimeAsync(1)
		})
		// A stuck save must not strand anyone signed in on a shared machine.
		expect(mockedLogout).toHaveBeenCalledTimes(1)
		expect(getAuthToken()).toBeNull()
		expect(screen.getByTestId('logged-in')).toHaveTextContent('false')
	})

	it('signs out when a save fails', async () => {
		unregister = registerBeforeSignOut(() => Promise.reject(new Error('refused')))
		await signedIn()
		act(() => screen.getByRole('button', { name: 'sign out' }).click())
		await waitFor(() => expect(mockedLogout).toHaveBeenCalledTimes(1))
		await waitFor(() => expect(getAuthToken()).toBeNull())
	})

	it('adds no wait with nothing waiting', async () => {
		await signedIn()
		// Time stands still from here: if sign-out waited on a timer, it would never finish.
		vi.useFakeTimers()
		await act(async () => {
			screen.getByRole('button', { name: 'sign out' }).click()
		})
		expect(mockedLogout).toHaveBeenCalledTimes(1)
		expect(getAuthToken()).toBeNull()
		// React leaves a 0 ms timer of its own behind. Once that has run there
		// is nothing counting down: no two-second cap was started.
		vi.advanceTimersByTime(0)
		expect(vi.getTimerCount()).toBe(0)
	})
})
