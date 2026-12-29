/**
 * AccountPage — the four states it can be in, and the two things it can DO.
 *
 * The disconnect guard is the case worth pinning: the server refuses to remove
 * the last sign-in method, and the page should make that refusal unsurprising
 * rather than let someone click into a 400.
 */
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { toast } from 'sonner'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AccountPage } from '../components/account/AccountPage'
import { startAccountLink, unlinkProvider } from '../services/accountLinking'
import { accountDelete, accountPatch } from '../services/accountFetchCalls'
import { umasFetch } from '../services/umasFetchCalls'
import { galleryMyPosts, galleryOwnList, galleryPostSave, galleryPostTakeDown, galleryVote } from '../services/galleryFetchCalls'
import { TestQueryProvider } from '../test/TestQueryProvider'
import { getAuthToken, setAuthToken } from '../services/authToken'
import type { Account, AccountStatus } from '../types/account'

vi.mock('../services/accountLinking', () => ({
	startAccountLink: vi.fn(),
	unlinkProvider: vi.fn(),
}))
vi.mock('../services/accountFetchCalls', () => ({ accountDelete: vi.fn(), accountPatch: vi.fn() }))
vi.mock('../services/umasFetchCalls', () => ({ umasFetch: vi.fn() }))
vi.mock('../services/galleryFetchCalls', () => ({
	galleryMyPosts: vi.fn(),
	galleryPostTakeDown: vi.fn(),
	galleryOwnList: vi.fn(),
	galleryPostSave: vi.fn(),
	galleryVote: vi.fn(),
	galleryShareUrl: (id: string) => `https://site.example/post/${id}`,
}))
// Navbar and Footer pull in contexts this page does not need under test.
vi.mock('../components/navbar/Navbar', () => ({ Navbar: () => <nav /> }))
vi.mock('../components/footer/Footer', () => ({ Footer: () => null }))
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))

const auth = vi.hoisted(() => ({
	isLoggedIn: false,
	status: 'anonymous' as AccountStatus,
	account: null as Account | null,
	isSupporter: false,
	refresh: vi.fn(),
	signOut: vi.fn(),
}))
// The real module, so AuthContext itself exists (useOshiIds reads it for the
// favorite frame); only useAccount is replaced.
vi.mock('../services/AuthContext', async () => ({
	...(await vi.importActual<typeof import('../services/AuthContext')>('../services/AuthContext')),
	useAccount: () => auth,
}))

const mockedStart = vi.mocked(startAccountLink)
const mockedUnlink = vi.mocked(unlinkProvider)
const mockedDelete = vi.mocked(accountDelete)
const mockedPatch = vi.mocked(accountPatch)
const mockedUmas = vi.mocked(umasFetch)
const mockedMyPosts = vi.mocked(galleryMyPosts)
const mockedTakeDown = vi.mocked(galleryPostTakeDown)
const mockedOwnList = vi.mocked(galleryOwnList)
const mockedSave = vi.mocked(galleryPostSave)
const mockedVote = vi.mocked(galleryVote)
const mockedToast = vi.mocked(toast)

function account(overrides: Partial<Account> = {}): Account {
	return {
		username: 'user_a3f9c1',
		display_name: '',
		show_supporter_badge: true,
		avatar_url: null,
		oshis: [],
		// The free slot: every account may hold one favorite.
		oshi_slots: 1,
		oshi_variants: false,
		early_access: false,
		linked_providers: [{ provider: 'google', linked_at: '2026-07-02' }],
		supporter: { is_supporter: false },
		...overrides,
	}
}

/**
 * A umasFetch that behaves like the real fetch about its AbortSignal: it settles
 * with the response on the next tick unless the signal is aborted first, in which
 * case it rejects with an AbortError. A mock that ignored the signal hid a bug where
 * the picker aborted its own request and showed a spinner forever.
 */
function abortableUmas(res: Response) {
	return (signal?: AbortSignal): Promise<Response> =>
		new Promise((resolve, reject) => {
			const abort = () => reject(new DOMException('aborted', 'AbortError'))
			if (signal?.aborted) return abort()
			signal?.addEventListener('abort', abort)
			setTimeout(() => resolve(res), 0)
		})
}

/** A Response-shaped stub: the fetch modules hand back the raw Response. */
function response(status: number, body: unknown = {}): Response {
	return { ok: status < 400, status, json: async () => body } as unknown as Response
}

const UMAS = [
	{ id: 7, name: 'Special Week', image: 'https://cdn.example/umas/special-week.png', is_variant: false },
	{ id: 9, name: 'Gold Ship', image: 'https://cdn.example/umas/gold-ship.png', is_variant: false },
	{ id: 10, name: 'Gold Ship (Summer)', image: 'https://cdn.example/umas/gold-ship-summer.png', is_variant: true },
]

function signedIn(acct: Account) {
	auth.isLoggedIn = true
	auth.status = 'ready'
	auth.account = acct
}

function renderPage(path = '/account') {
	return render(
		<MemoryRouter initialEntries={[path]}>
			<TestQueryProvider>
				<AccountPage />
			</TestQueryProvider>
		</MemoryRouter>,
	)
}

beforeEach(() => {
	mockedMyPosts.mockReset().mockResolvedValue(response(200, []))
	mockedTakeDown.mockReset()
	mockedOwnList.mockReset()
	mockedSave.mockReset()
	mockedVote.mockReset()
	auth.isLoggedIn = false
	auth.status = 'anonymous'
	auth.account = null
	auth.refresh.mockReset()
	auth.signOut.mockReset().mockResolvedValue(undefined)
	mockedStart.mockReset()
	mockedUnlink.mockReset()
	mockedDelete.mockReset()
	mockedPatch.mockReset()
	mockedUmas.mockReset()
	mockedToast.success.mockReset()
	mockedToast.error.mockReset()
	localStorage.clear()
})

describe('AccountPage states', () => {
	it('invites a guest to sign in instead of redirecting', () => {
		renderPage()

		expect(screen.getByText(/not signed in/i)).toBeInTheDocument()
		expect(screen.getByRole('link', { name: /^sign in$/i })).toHaveAttribute('href', '/login')
		expect(screen.queryByText(/sign-in methods/i)).toBeNull()
	})

	it('shows a loading state while the account is in flight', () => {
		auth.isLoggedIn = true
		auth.status = 'loading'

		renderPage()

		expect(screen.getByRole('status')).toBeInTheDocument()
	})

	it('offers a retry when the account failed to load', () => {
		auth.isLoggedIn = true
		auth.status = 'error'

		renderPage()

		fireEvent.click(screen.getByRole('button', { name: /retry/i }))
		expect(auth.refresh).toHaveBeenCalled()
	})
})

describe('AccountPage sign-in methods', () => {
	it('lists every provider, connected or not, with the link date formatted', () => {
		signedIn(account())

		renderPage()

		expect(screen.getByText('Connected 2026/7/2')).toBeInTheDocument()
		expect(screen.getAllByText('Not connected')).toHaveLength(2)
		expect(screen.getAllByRole('button', { name: /^connect$/i })).toHaveLength(2)
	})

	it('disables Disconnect on the only sign-in method', () => {
		signedIn(account())

		renderPage()

		const disconnect = screen.getByRole('button', { name: /disconnect/i })
		expect(disconnect).toBeDisabled()
		expect(disconnect).toHaveAttribute('title', expect.stringMatching(/only way to sign in/i))
	})

	it('starts a link for the provider whose Connect was clicked', () => {
		signedIn(account())
		mockedStart.mockReturnValue(new Promise(() => {}))

		renderPage()
		const [discordConnect] = screen.getAllByRole('button', { name: /^connect$/i })
		fireEvent.click(discordConnect)

		expect(mockedStart).toHaveBeenCalledWith('discord')
	})

	it('unlinks and re-reads the account when a second method is disconnected', async () => {
		signedIn(
			account({
				linked_providers: [
					{ provider: 'google', linked_at: '2026-07-02' },
					{ provider: 'patreon', linked_at: '2026-09-08' },
				],
			}),
		)
		mockedUnlink.mockResolvedValue(undefined)

		renderPage()
		const [, patreonDisconnect] = screen.getAllByRole('button', { name: /^disconnect$/i })
		fireEvent.click(patreonDisconnect)

		await waitFor(() => expect(mockedUnlink).toHaveBeenCalledWith('patreon'))
		await waitFor(() => expect(auth.refresh).toHaveBeenCalled())
	})
})

describe('AccountPage supporter block', () => {
	it('shows the tier and named benefits for a supporter', () => {
		signedIn(
			account({
				linked_providers: [
					{ provider: 'google', linked_at: '2026-07-02' },
					{ provider: 'patreon', linked_at: '2026-09-08' },
				],
				supporter: { is_supporter: true, tier: 'Junior Class', benefits: ['ad_free', 'longer_comments', 'more_plans', 'more_saved_posts', 'unknown_key'] },
			}),
		)

		renderPage()

		expect(screen.getAllByText('Junior Class').length).toBeGreaterThan(0)
		for (const label of ['Ad-free browsing', 'Longer comments', 'More plans', 'More saved posts']) {
			expect(screen.getByText(label)).toBeInTheDocument()
		}
		// A key with no label is not shown raw.
		expect(screen.queryByText(/unknown_key/)).toBeNull()
	})

	it('explains the daily sync when Patreon is connected but not pledging', () => {
		signedIn(
			account({
				linked_providers: [
					{ provider: 'google', linked_at: '2026-07-02' },
					{ provider: 'patreon', linked_at: '2026-09-08' },
				],
			}),
		)

		renderPage()

		expect(screen.getByText(/don't see an active pledge/i)).toBeInTheDocument()
	})

	it('offers to connect Patreon when it is not linked', () => {
		signedIn(account())
		mockedStart.mockReturnValue(new Promise(() => {}))

		renderPage()
		fireEvent.click(screen.getByRole('button', { name: /connect patreon/i }))

		expect(mockedStart).toHaveBeenCalledWith('patreon')
	})
})

describe('AccountPage display name', () => {
	it('shows the chosen name in the header with the handle beneath it', () => {
		signedIn(account({ display_name: 'Rhondal' }))

		renderPage()

		expect(screen.getByText('Rhondal')).toBeInTheDocument()
		// Once in the header, once in the display-name blurb.
		expect(screen.getAllByText('user_a3f9c1').length).toBeGreaterThanOrEqual(2)
	})

	it('saves a trimmed name and re-reads the account', async () => {
		signedIn(account())
		mockedPatch.mockResolvedValue(response(200))

		renderPage()
		const save = screen.getByRole('button', { name: /^save$/i })
		expect(save).toBeDisabled()
		fireEvent.change(screen.getByRole('textbox', { name: /display name/i }), {
			target: { value: '  Rhondal  ' },
		})
		expect(save).toBeEnabled()
		fireEvent.click(save)

		await waitFor(() => expect(mockedPatch).toHaveBeenCalledWith({ display_name: 'Rhondal' }))
		await waitFor(() => expect(auth.refresh).toHaveBeenCalled())
		expect(mockedToast.success).toHaveBeenCalledWith('Display name saved.')
	})

	it('clears the name by saving it blank', async () => {
		signedIn(account({ display_name: 'Rhondal' }))
		mockedPatch.mockResolvedValue(response(200))

		renderPage()
		fireEvent.change(screen.getByRole('textbox', { name: /display name/i }), { target: { value: '' } })
		fireEvent.click(screen.getByRole('button', { name: /^save$/i }))

		await waitFor(() => expect(mockedPatch).toHaveBeenCalledWith({ display_name: '' }))
		expect(mockedToast.success).toHaveBeenCalledWith('Display name cleared.')
	})

	it("shows the server's reason when the name is refused, and does not re-read", async () => {
		signedIn(account())
		const reason = "That name has characters that can't be shown."
		mockedPatch.mockResolvedValue(response(400, { display_name: [reason] }))

		renderPage()
		fireEvent.change(screen.getByRole('textbox', { name: /display name/i }), { target: { value: 'bad' } })
		fireEvent.click(screen.getByRole('button', { name: /^save$/i }))

		await waitFor(() => expect(mockedToast.error).toHaveBeenCalledWith(reason))
		expect(auth.refresh).not.toHaveBeenCalled()
	})
})

describe('AccountPage oshis', () => {
	const SPECIAL_WEEK = { position: 0, id: 7, name: 'Special Week', image: UMAS[0].image }
	const GOLD_SHIP = { position: 1, id: 9, name: 'Gold Ship', image: UMAS[1].image }

	it('offers a free account one tile and the Patreon link for more', () => {
		signedIn(account())

		renderPage()

		expect(screen.getByText(/free accounts get one/i)).toBeInTheDocument()
		expect(screen.getAllByRole('button', { name: /^pick/i })).toHaveLength(1)
		expect(screen.getByRole('button', { name: /pick your picture/i })).toBeInTheDocument()
		expect(screen.getByRole('link', { name: /more slots on patreon/i })).toHaveAttribute(
			'href',
			expect.stringContaining('patreon.com'),
		)
	})

	it('offers a creator, who has the most slots already, nothing on Patreon', () => {
		signedIn(account({ content_creator: true, oshi_slots: 7, oshi_variants: true }))

		renderPage()

		expect(screen.getByText('Content Creator')).toBeInTheDocument()
		expect(screen.getByText(/you can pick 7/i)).toBeInTheDocument()
		expect(screen.queryByRole('link', { name: /more slots on patreon/i })).toBeNull()
	})

	it("doesn't credit a paying creator's slots to the tier", () => {
		signedIn(account({
			content_creator: true, oshi_slots: 7, supporter: { is_supporter: true, tier: 'Junior Class', benefits: [] },
		}))

		renderPage()

		expect(screen.getByText('Junior Class')).toBeInTheDocument()
		expect(screen.getByText('Content Creator')).toBeInTheDocument()
		expect(screen.getByText(/you can pick 7/i)).toBeInTheDocument()
		expect(screen.queryByText(/your tier covers/i)).toBeNull()
	})

	it('shows the channel field to a creator and nobody else', () => {
		signedIn(account())
		const { unmount } = renderPage()
		expect(screen.queryByLabelText(/youtube or twitch channel/i)).toBeNull()
		unmount()

		signedIn(account({ content_creator: true, channel: { platform: 'twitch', label: 'somename', url: 'https://www.twitch.tv/somename' } }))
		renderPage()
		expect(screen.getByLabelText(/youtube or twitch channel/i)).toHaveValue('https://www.twitch.tv/somename')
	})

	it("saves a creator's channel and shows the address the server kept", async () => {
		signedIn(account({ content_creator: true, channel: null }))
		mockedPatch.mockResolvedValue(response(200, { channel: { platform: 'youtube', label: '@SomeName', url: 'https://www.youtube.com/@SomeName' } }))

		renderPage()
		const field = screen.getByLabelText(/youtube or twitch channel/i)
		fireEvent.change(field, { target: { value: ' m.youtube.com/@SomeName/videos ' } })
		fireEvent.submit(field.closest('form')!)

		await waitFor(() => expect(mockedToast.success).toHaveBeenCalledWith('Channel saved.'))
		expect(mockedPatch).toHaveBeenCalledWith({ channel_url: 'm.youtube.com/@SomeName/videos' })
		expect(field).toHaveValue('https://www.youtube.com/@SomeName')
		expect(auth.refresh).toHaveBeenCalled()
	})

	it('removes a channel that is cleared', async () => {
		signedIn(account({ content_creator: true, channel: { platform: 'twitch', label: 'somename', url: 'https://www.twitch.tv/somename' } }))
		mockedPatch.mockResolvedValue(response(200, { channel: null }))

		renderPage()
		const field = screen.getByLabelText(/youtube or twitch channel/i)
		fireEvent.change(field, { target: { value: '' } })
		fireEvent.submit(field.closest('form')!)

		await waitFor(() => expect(mockedToast.success).toHaveBeenCalledWith('Channel removed.'))
		expect(mockedPatch).toHaveBeenCalledWith({ channel_url: '' })
	})

	it("says why a channel was refused and keeps what was typed", async () => {
		signedIn(account({ content_creator: true, channel: null }))
		mockedPatch.mockResolvedValue(response(400, { channel_url: ['Use your YouTube or Twitch channel link, like youtube.com/@name or twitch.tv/name.'] }))

		renderPage()
		const field = screen.getByLabelText(/youtube or twitch channel/i)
		fireEvent.change(field, { target: { value: 'linktr.ee/somename' } })
		fireEvent.submit(field.closest('form')!)

		await waitFor(() => expect(mockedToast.error).toHaveBeenCalledWith(
			'Use your YouTube or Twitch channel link, like youtube.com/@name or twitch.tv/name.'))
		expect(field).toHaveValue('linktr.ee/somename')
	})

	it('lets a free account pick its picture from /umas and saves the list', async () => {
		signedIn(account())
		mockedUmas.mockImplementation(abortableUmas(response(200, UMAS)))
		mockedPatch.mockResolvedValue(response(200))

		renderPage()
		expect(screen.getByText('Your favorite uma musume')).toBeInTheDocument()
		fireEvent.click(screen.getByRole('button', { name: /pick your picture/i }))
		const dialog = await screen.findByRole('dialog', { name: /choose a favorite/i })
		fireEvent.click(await within(dialog).findByRole('button', { name: /^gold ship$/i }))

		await waitFor(() => expect(mockedPatch).toHaveBeenCalledWith({ oshis: [9] }))
		await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
		expect(mockedToast.success).toHaveBeenCalledWith('Your picture is now Gold Ship.')
		expect(auth.refresh).toHaveBeenCalled()
	})

	it('appends to a later slot and disables umas already picked', async () => {
		signedIn(account({
			oshi_slots: 3,
			oshis: [SPECIAL_WEEK],
			avatar_url: SPECIAL_WEEK.image,
			supporter: { is_supporter: true, tier: 'Junior Class', benefits: ['oshi'] },
		}))
		mockedUmas.mockImplementation(abortableUmas(response(200, UMAS)))
		mockedPatch.mockResolvedValue(response(200))

		renderPage()
		expect(screen.getByText(/your tier covers 3\./i)).toBeInTheDocument()
		expect(screen.getByText(/your picture is special week/i)).toBeInTheDocument()
		// ONE add tile for the two unfilled slots, saying how many are left; it is
		// not "your picture".
		const add = screen.getByRole('button', { name: /^add a favorite/i })
		expect(add).toHaveTextContent('2 slots left')
		expect(screen.queryByRole('button', { name: /pick your picture/i })).toBeNull()
		fireEvent.click(add)
		const dialog = await screen.findByRole('dialog')
		expect(await within(dialog).findByRole('button', { name: /special week/i })).toBeDisabled()
		fireEvent.click(within(dialog).getByRole('button', { name: /^gold ship$/i }))

		await waitFor(() => expect(mockedPatch).toHaveBeenCalledWith({ oshis: [7, 9] }))
		expect(mockedToast.success).toHaveBeenCalledWith('Gold Ship added to your favorites.')
	})

	it('makes a later favorite the picture by moving it first', async () => {
		signedIn(account({ oshi_slots: 3, oshis: [SPECIAL_WEEK, GOLD_SHIP], avatar_url: SPECIAL_WEEK.image }))
		mockedPatch.mockResolvedValue(response(200))

		renderPage()
		// The first oshi already is the picture, so only the second offers it.
		expect(screen.queryByRole('button', { name: /make special week your picture/i })).toBeNull()
		fireEvent.click(screen.getByRole('button', { name: /make gold ship your picture/i }))

		await waitFor(() => expect(mockedPatch).toHaveBeenCalledWith({ oshis: [9, 7] }))
		expect(mockedToast.success).toHaveBeenCalledWith('Your picture is now Gold Ship.')
	})

	it('removes a favorite by saving the list without it', async () => {
		signedIn(account({ oshi_slots: 3, oshis: [SPECIAL_WEEK, GOLD_SHIP], avatar_url: SPECIAL_WEEK.image }))
		mockedPatch.mockResolvedValue(response(200))

		renderPage()
		fireEvent.click(screen.getByRole('button', { name: /remove special week/i }))

		await waitFor(() => expect(mockedPatch).toHaveBeenCalledWith({ oshis: [9] }))
		expect(mockedToast.success).toHaveBeenCalledWith('Special Week removed from your favorites.')
	})

	it('replaces the picture in place through Change, marking the current tile', async () => {
		signedIn(account({ oshi_slots: 1, oshis: [SPECIAL_WEEK], avatar_url: SPECIAL_WEEK.image }))
		mockedUmas.mockImplementation(abortableUmas(response(200, UMAS)))
		mockedPatch.mockResolvedValue(response(200))

		renderPage()
		fireEvent.click(screen.getByRole('button', { name: /change special week/i }))
		const dialog = await screen.findByRole('dialog')
		expect(await within(dialog).findByRole('button', { name: /special week/i })).toHaveAttribute(
			'aria-pressed',
			'true',
		)
		fireEvent.change(within(dialog).getByRole('searchbox'), { target: { value: 'gold' } })
		expect(within(dialog).queryByRole('button', { name: /special week/i })).toBeNull()
		fireEvent.click(within(dialog).getByRole('button', { name: /^gold ship$/i }))

		await waitFor(() => expect(mockedPatch).toHaveBeenCalledWith({ oshis: [9] }))
	})

	it('locks costume variants for a free account and opens them for a supporter', async () => {
		signedIn(account())
		mockedUmas.mockImplementation(abortableUmas(response(200, UMAS)))

		const { unmount } = renderPage()
		fireEvent.click(screen.getByRole('button', { name: /pick your picture/i }))
		let dialog = await screen.findByRole('dialog')
		expect(await within(dialog).findByRole('button', { name: /gold ship \(summer\)/i })).toBeDisabled()
		expect(within(dialog).getByText(/supporters only/i)).toBeInTheDocument()
		expect(within(dialog).getByRole('button', { name: /^gold ship$/i })).toBeEnabled()
		unmount()

		signedIn(account({ oshi_slots: 3, oshi_variants: true, supporter: { is_supporter: true, tier: 'Junior Class', benefits: ['oshi'] } }))
		renderPage()
		fireEvent.click(screen.getByRole('button', { name: /pick your picture/i }))
		dialog = await screen.findByRole('dialog')
		expect(await within(dialog).findByRole('button', { name: /gold ship \(summer\)/i })).toBeEnabled()
		expect(within(dialog).queryByText(/supporters only/i)).toBeNull()
	})

	it('keeps the picker open when the server refuses the pick', async () => {
		signedIn(account({ oshi_slots: 1 }))
		mockedUmas.mockImplementation(abortableUmas(response(200, UMAS)))
		mockedPatch.mockResolvedValue(response(400, { oshis: ['Your tier covers 3 favorites.'] }))

		renderPage()
		fireEvent.click(screen.getByRole('button', { name: /pick your picture/i }))
		const dialog = await screen.findByRole('dialog')
		fireEvent.click(await within(dialog).findByRole('button', { name: /^gold ship$/i }))

		await waitFor(() => expect(mockedToast.error).toHaveBeenCalledWith('Your tier covers 3 favorites.'))
		expect(screen.getByRole('dialog')).toBeInTheDocument()
		expect(auth.refresh).not.toHaveBeenCalled()
	})

	it('keeps a lapsed supporter\'s picture and greys the rest: kept, removable, not changeable', () => {
		// A lapse leaves the free slot, so the first pick stays the picture.
		signedIn(account({ oshi_slots: 1, oshis: [SPECIAL_WEEK, GOLD_SHIP], avatar_url: SPECIAL_WEEK.image }))

		renderPage()

		expect(screen.getByText(/greyed ones are kept/i)).toBeInTheDocument()
		expect(screen.getByText(/your picture is special week/i)).toBeInTheDocument()
		expect(screen.getAllByText(/not covered/i)).toHaveLength(1)
		expect(screen.getByRole('button', { name: /change special week/i })).toBeInTheDocument()
		expect(screen.queryByRole('button', { name: /change gold ship/i })).toBeNull()
		expect(screen.queryByRole('button', { name: /make .* your picture/i })).toBeNull()
		expect(screen.getByRole('button', { name: /remove gold ship/i })).toBeInTheDocument()
		expect(screen.getByRole('link', { name: /renew on patreon/i })).toBeInTheDocument()
	})

	it('greys out what a downgrade stopped covering and offers no Change on it', () => {
		signedIn(account({
			oshi_slots: 3,
			oshis: [SPECIAL_WEEK, GOLD_SHIP, { position: 2, id: 11, name: 'Haru Urara', image: '' }, { position: 3, id: 12, name: 'Rice Shower', image: '' }],
			avatar_url: SPECIAL_WEEK.image,
			supporter: { is_supporter: true, tier: 'Junior Class', benefits: ['oshi'] },
		}))

		renderPage()

		expect(screen.getByText(/greyed ones are kept/i)).toBeInTheDocument()
		expect(screen.getByText(/not covered/i)).toBeInTheDocument()
		expect(screen.getByRole('button', { name: /change special week/i })).toBeInTheDocument()
		expect(screen.queryByRole('button', { name: /change rice shower/i })).toBeNull()
		expect(screen.getByRole('button', { name: /remove rice shower/i })).toBeInTheDocument()
		// A supporter is not sent to Patreon for more.
		expect(screen.queryByRole('link', { name: /patreon/i })).toBeNull()
	})
})

describe('AccountPage sign out', () => {
	it('signs out through the provider and leaves for the home page', async () => {
		signedIn(account())
		const assign = vi.fn()
		Object.defineProperty(window, 'location', {
			configurable: true,
			value: { ...window.location, assign },
		})

		renderPage()
		fireEvent.click(screen.getByRole('button', { name: /sign out/i }))

		await waitFor(() => expect(auth.signOut).toHaveBeenCalled())
		await waitFor(() => expect(assign).toHaveBeenCalledWith('/'))
	})
})

describe('AccountPage delete account', () => {
	function stubLocation() {
		const assign = vi.fn()
		Object.defineProperty(window, 'location', {
			configurable: true,
			value: { ...window.location, assign },
		})
		return assign
	}

	it('arms the button only once the phrase is typed', () => {
		signedIn(account())

		renderPage()
		const button = screen.getByRole('button', { name: /delete my account/i })
		expect(button).toBeDisabled()

		fireEvent.change(screen.getByRole('textbox', { name: /to confirm/i }), { target: { value: 'delet' } })
		expect(button).toBeDisabled()

		fireEvent.change(screen.getByRole('textbox', { name: /to confirm/i }), { target: { value: ' Delete ' } })
		expect(button).toBeEnabled()
	})

	it('deletes, forgets the token and leaves for the home page', async () => {
		signedIn(account())
		setAuthToken('T0K3N')
		mockedDelete.mockResolvedValue({ ok: true, status: 204 } as unknown as Response)
		const assign = stubLocation()

		renderPage()
		fireEvent.change(screen.getByRole('textbox', { name: /to confirm/i }), { target: { value: 'delete' } })
		fireEvent.click(screen.getByRole('button', { name: /delete my account/i }))

		await waitFor(() => expect(mockedDelete).toHaveBeenCalled())
		await waitFor(() => expect(assign).toHaveBeenCalledWith('/'))
		expect(getAuthToken()).toBeNull()
	})

	it('keeps the token when the server refuses', async () => {
		signedIn(account())
		setAuthToken('T0K3N')
		mockedDelete.mockResolvedValue({ ok: false, status: 403 } as unknown as Response)
		const assign = stubLocation()

		renderPage()
		fireEvent.change(screen.getByRole('textbox', { name: /to confirm/i }), { target: { value: 'delete' } })
		fireEvent.click(screen.getByRole('button', { name: /delete my account/i }))

		await waitFor(() => expect(mockedDelete).toHaveBeenCalled())
		expect(assign).not.toHaveBeenCalled()
		expect(getAuthToken()).toBe('T0K3N')
	})
})

describe('AccountPage gallery', () => {
	const post = {
		public_id: 'k3Df8aQ2', caption: 'Runaway blocker', published_at: '2026-10-10T00:00:00Z',
		content_updated_at: '2026-10-10T00:00:00Z', is_mine: true, umas: [], my_vote: null,
		poster: { display_name: 'Rhondal', portrait: null, tier_name: null, gallery_style: null },
		stats: { views: 212, score: 14, comments: 5, copies: 3 },
		team: [], event: { kind: 'cm', id: 19, label: 'Libra Cup' }, hidden: true,
	}

	it('lists the posts with their numbers and status, and takes one down', async () => {
		mockedMyPosts.mockResolvedValue(response(200, [post]))
		mockedTakeDown.mockResolvedValue(response(204))
		signedIn(account())
		renderPage()
		const section = await screen.findByRole('region', { name: 'Your gallery posts' })
		expect(await within(section).findByText('Libra Cup')).toBeInTheDocument()
		expect(within(section).getByText('Hidden while we review it')).toBeInTheDocument()
		expect(within(section).getByText('212 views')).toBeInTheDocument()
		expect(within(section).getByRole('link', { name: 'Open' })).toHaveAttribute(
			'href', '/app/pvp?event=cm-19&view=gallery&post=k3Df8aQ2',
		)
		fireEvent.click(within(section).getByRole('button', { name: 'Take down' }))
		fireEvent.click(within(section).getByRole('button', { name: 'Take down' }))
		await waitFor(() => expect(within(section).queryByText('Libra Cup')).not.toBeInTheDocument())
		expect(mockedTakeDown).toHaveBeenCalledWith('k3Df8aQ2')
	})

	const theirs = {
		...post, public_id: 'Th31rP0s', is_mine: false, hidden: false, my_vote: 'up', my_save: true,
		poster: { display_name: 'GateNine', portrait: null, tier_name: null, gallery_style: null },
		event: { kind: 'cm', id: 20, label: 'Sagittarius Cup' },
	}

	it('opens on the Saved tab from the address, with each author, and Remove takes the save back', async () => {
		mockedOwnList.mockResolvedValue(response(200, { results: [theirs], has_more: false, next: null }))
		mockedSave.mockResolvedValue(response(200, { my_save: false }))
		signedIn(account())
		renderPage('/account?posts=saved')
		const section = await screen.findByRole('region', { name: 'Your gallery posts' })
		expect(within(section).getByRole('tab', { name: 'Saved' })).toHaveAttribute('aria-selected', 'true')
		expect(await within(section).findByText('Sagittarius Cup')).toBeInTheDocument()
		expect(within(section).getByText('by GateNine')).toBeInTheDocument()
		expect(mockedOwnList).toHaveBeenCalledWith('saved', null)
		fireEvent.click(within(section).getByRole('button', { name: 'Remove' }))
		await waitFor(() => expect(mockedSave).toHaveBeenCalledWith('Th31rP0s', false))
		await waitFor(() => expect(within(section).queryByText('Sagittarius Cup')).toBeNull())
		expect(within(section).getByText(/Nothing saved yet/)).toBeInTheDocument()
	})

	it('lists the upvoted posts, and Remove there takes the upvote back', async () => {
		mockedOwnList.mockResolvedValue(response(200, { results: [theirs], has_more: false, next: null }))
		mockedVote.mockResolvedValue(response(200, { score: 13, my_vote: 'none' }))
		signedIn(account())
		renderPage()
		const section = await screen.findByRole('region', { name: 'Your gallery posts' })
		fireEvent.click(within(section).getByRole('tab', { name: 'Upvoted' }))
		expect(await within(section).findByText('Sagittarius Cup')).toBeInTheDocument()
		expect(mockedOwnList).toHaveBeenCalledWith('upvoted', null)
		fireEvent.click(within(section).getByRole('button', { name: 'Remove' }))
		await waitFor(() => expect(mockedVote).toHaveBeenCalledWith('Th31rP0s', 'none'))
		await waitFor(() => expect(within(section).queryByText('Sagittarius Cup')).toBeNull())
	})

	// A longer list, as the server pages it: `next` is what the following page is asked for with.
	const PAGE = 20
	const listOf = (count: number) => {
		let kept = Array.from({ length: count }, (_, index) => ({
			...theirs, public_id: `saved-${index}`, event: { kind: 'cm', id: index, label: `Cup ${index}` },
		}))
		mockedOwnList.mockImplementation(async (_list, before) => {
			const from = before === null ? 0 : Number(before)
			// The cursor is a place in the original order, so it holds when rows above it are gone.
			const rest = kept.filter((row) => row.event.id >= from)
			const results = rest.slice(0, PAGE)
			const has_more = rest.length > PAGE
			return response(200, { results, has_more, next: has_more ? String(results[results.length - 1].event.id + 1) : null })
		})
		mockedSave.mockImplementation(async (publicId) => {
			kept = kept.filter((row) => row.public_id !== publicId)
			return response(200, { my_save: false })
		})
		return { left: () => kept.length }
	}
	const cups = () => screen.queryAllByText(/^Cup \d+$/).map((cup) => cup.textContent)

	it('adds the next page under the first with Load more', async () => {
		listOf(25)
		signedIn(account())
		renderPage('/account?posts=saved')
		fireEvent.click(await screen.findByRole('button', { name: 'Load more' }))
		expect(await screen.findByText('Cup 24')).toBeInTheDocument()
		expect(mockedOwnList.mock.calls).toEqual([['saved', null], ['saved', '20']])
		expect(cups()).toEqual(Array.from({ length: 25 }, (_, index) => `Cup ${index}`))
		expect(screen.queryByRole('button', { name: 'Load more' })).toBeNull()
	})

	it('reaches and removes every one of a long list, reading each page once', async () => {
		const server = listOf(45)
		signedIn(account())
		renderPage('/account?posts=saved')
		// Never Load more: an emptied page brings the next one by itself.
		for (const first of ['Cup 0', 'Cup 20', 'Cup 40']) {
			await screen.findByText(first)
			// By text: a role query on a page this long takes seconds on a busy machine.
			for (const button of screen.getAllByText('Remove')) fireEvent.click(button)
		}
		expect(await screen.findByText(/Nothing saved yet/)).toBeInTheDocument()
		await waitFor(() => expect(server.left()).toBe(0))
		expect(mockedOwnList).toHaveBeenCalledTimes(3)
	})

	it('puts a post back when its Remove fails', async () => {
		listOf(2)
		mockedSave.mockResolvedValue(response(500))
		signedIn(account())
		renderPage('/account?posts=saved')
		fireEvent.click((await screen.findAllByRole('button', { name: 'Remove' }))[0])
		expect(cups()).toEqual(['Cup 1'])
		await waitFor(() => expect(cups()).toEqual(['Cup 0', 'Cup 1']))
	})

	it('keeps the list when a further page fails, and asks for that page again', async () => {
		listOf(25)
		signedIn(account())
		renderPage('/account?posts=saved')
		const more = await screen.findByRole('button', { name: 'Load more' })
		mockedOwnList.mockResolvedValueOnce(response(500))
		fireEvent.click(more)
		expect(await screen.findByText(/Those didn't load/)).toBeInTheDocument()
		expect(cups()).toHaveLength(20)
		fireEvent.click(screen.getByRole('button', { name: 'Load more' }))
		expect(await screen.findByText('Cup 24')).toBeInTheDocument()
		expect(screen.queryByText(/Those didn't load/)).toBeNull()
	})

	it('has a switch per notification kind, stored as the kinds turned off', async () => {
		mockedPatch.mockResolvedValue(response(200, {}))
		signedIn(account({ notifications_off: ['changelog'] }))
		renderPage()
		const changelog = screen.getByRole('checkbox', { name: 'Changelog updates' })
		const live = screen.getByRole('checkbox', { name: 'A banner goes live' })
		expect(changelog).not.toBeChecked()
		expect(live).toBeChecked()
		fireEvent.click(live)
		await waitFor(() =>
			expect(mockedPatch).toHaveBeenCalledWith({ notifications_off: ['changelog', 'banner_started'] }),
		)
		fireEvent.click(changelog)
		await waitFor(() => expect(mockedPatch).toHaveBeenCalledWith({ notifications_off: [] }))
	})

	it("has Henry's new videos as the last switch, on by default", async () => {
		mockedPatch.mockResolvedValue(response(200, {}))
		signedIn(account({ notifications_off: ['changelog'] }))
		renderPage()
		const videos = screen.getByRole('checkbox', { name: "Henry's new videos" })
		expect(videos).toBeChecked()
		fireEvent.click(videos)
		await waitFor(() =>
			expect(mockedPatch).toHaveBeenCalledWith({ notifications_off: ['changelog', 'new_video'] }),
		)
	})

	it('lets a supporter hide their tier in the gallery', async () => {
		mockedPatch.mockResolvedValue(response(200, {}))
		signedIn(account({ supporter: { is_supporter: true, tier: 'Junior Class', benefits: [] } }))
		renderPage()
		const toggle = screen.getByRole('checkbox', { name: 'Show my tier on my gallery posts and comments' })
		expect(toggle).toBeChecked()
		fireEvent.click(toggle)
		await waitFor(() => expect(mockedPatch).toHaveBeenCalledWith({ show_supporter_badge: false }))
	})

	it('lets a named supporter hide their name from the supporter list', async () => {
		mockedPatch.mockResolvedValue(response(200, {}))
		signedIn(account({
			display_name: 'Tylina',
			supporter: { is_supporter: true, tier: 'Junior Class', benefits: [] },
		}))
		renderPage()
		const toggle = screen.getByRole('checkbox', { name: 'Show my name in the supporter list' })
		expect(toggle).toBeChecked()
		fireEvent.click(toggle)
		await waitFor(() => expect(mockedPatch).toHaveBeenCalledWith({ show_name_on_supporters: false }))
	})

	it('names the picture in the supporter list switch for an account with the picture benefit', async () => {
		mockedPatch.mockResolvedValue(response(200, {}))
		signedIn(account({
			display_name: 'Shiroi',
			supporter: { is_supporter: true, tier: 'Champion Class', benefits: ['ad_free', 'oshi', 'supporter_list_picture'] },
		}))
		renderPage()
		expect(screen.getByText('Show my name and picture in the supporter list')).toBeInTheDocument()
		const toggle = screen.getByRole('checkbox', { name: 'Show my name and picture in the supporter list' })
		fireEvent.click(toggle)
		await waitFor(() => expect(mockedPatch).toHaveBeenCalledWith({ show_name_on_supporters: false }))
		await waitFor(() =>
			expect(mockedToast.success).toHaveBeenCalledWith('Your name and picture are hidden from the supporter list.')
		)
	})

	it('keeps the name-only switch wording for a supporter without the picture benefit', async () => {
		mockedPatch.mockResolvedValue(response(200, {}))
		signedIn(account({
			display_name: 'Egg',
			supporter: { is_supporter: true, tier: 'Senior Class', benefits: ['ad_free', 'oshi'] },
		}))
		renderPage()
		expect(screen.queryByText(/name and picture/)).toBeNull()
		fireEvent.click(screen.getByRole('checkbox', { name: 'Show my name in the supporter list' }))
		await waitFor(() =>
			expect(mockedToast.success).toHaveBeenCalledWith('Your name is hidden from the supporter list.')
		)
	})

	it('tells a supporter with no display name how to be listed, with no switch', () => {
		signedIn(account({ supporter: { is_supporter: true, tier: 'Junior Class', benefits: [] } }))
		renderPage()
		expect(screen.queryByRole('checkbox', { name: 'Show my name in the supporter list' })).toBeNull()
		expect(screen.getByText('Set a display name above to be listed by it in the supporter list.')).toBeInTheDocument()
	})

	it('says the display name is public', () => {
		signedIn(account())
		renderPage()
		expect(screen.getByText(/Your display name is public/)).toBeInTheDocument()
	})
})

describe('AccountPage deep link', () => {
	// The bell's "Settings" link. A client-side navigation never scrolls to a
	// #hash by itself, so the page does it once the section exists.
	it('scrolls to the notifications section from /account#notifications', () => {
		const scrolled: Element[] = []
		const original = Element.prototype.scrollIntoView
		Element.prototype.scrollIntoView = function (this: Element) { scrolled.push(this) }
		try {
			signedIn(account())
			renderPage('/account#notifications')
			expect(scrolled.map((el) => el.id)).toEqual(['notifications'])
		} finally {
			Element.prototype.scrollIntoView = original
		}
	})
})
