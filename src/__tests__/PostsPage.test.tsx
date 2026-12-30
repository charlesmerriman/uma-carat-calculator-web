/**
 * The Your posts page (/app/posts): the three lists, their pages, Remove and
 * Take down, the tab in the address, and the guest's card. The old
 * /account?posts= links are in AccountPage.test.tsx.
 */
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { PostsPage } from '../components/posts/PostsPage'
import { umasFetch } from '../services/umasFetchCalls'
import { galleryMyPosts, galleryOwnList, galleryPostSave, galleryPostTakeDown, galleryVote } from '../services/galleryFetchCalls'
import { TestQueryProvider } from '../test/TestQueryProvider'

vi.mock('../services/umasFetchCalls', () => ({ umasFetch: vi.fn() }))
vi.mock('../services/galleryFetchCalls', () => ({
	galleryMyPosts: vi.fn(),
	galleryPostTakeDown: vi.fn(),
	galleryOwnList: vi.fn(),
	galleryPostSave: vi.fn(),
	galleryVote: vi.fn(),
	galleryShareUrl: (id: string) => `https://site.example/post/${id}`,
}))
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))

const auth = vi.hoisted(() => ({ isLoggedIn: true, account: null }))
// The real module, so AuthContext itself exists (useOshiIds reads it for the
// favorite frame); only useAccount is replaced.
vi.mock('../services/AuthContext', async () => ({
	...(await vi.importActual<typeof import('../services/AuthContext')>('../services/AuthContext')),
	useAccount: () => auth,
}))
const calculator = vi.hoisted(() => ({ forgetPlanPost: vi.fn() }))
vi.mock('../services/CalculatorContext', () => ({ useCalculatorDataSafe: () => calculator }))

const mockedMyPosts = vi.mocked(galleryMyPosts)
const mockedTakeDown = vi.mocked(galleryPostTakeDown)
const mockedOwnList = vi.mocked(galleryOwnList)
const mockedSave = vi.mocked(galleryPostSave)
const mockedVote = vi.mocked(galleryVote)

/** A Response-shaped stub: the fetch modules hand back the raw Response. */
function response(status: number, body: unknown = {}): Response {
	return { ok: status < 400, status, json: async () => body } as unknown as Response
}

const Address = () => {
	const { pathname, search } = useLocation()
	return <output data-testid="address">{pathname + search}</output>
}

function renderPage(path = '/app/posts') {
	return render(
		<MemoryRouter initialEntries={[path]}>
			<TestQueryProvider>
				<PostsPage />
				<Address />
			</TestQueryProvider>
		</MemoryRouter>,
	)
}

beforeEach(() => {
	auth.isLoggedIn = true
	calculator.forgetPlanPost.mockReset()
	vi.mocked(umasFetch).mockReset().mockResolvedValue(response(200, []))
	mockedMyPosts.mockReset().mockResolvedValue(response(200, []))
	mockedTakeDown.mockReset()
	mockedOwnList.mockReset()
	mockedSave.mockReset()
	mockedVote.mockReset()
})

describe('PostsPage', () => {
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
		renderPage()
		expect(await screen.findByText('Libra Cup')).toBeInTheDocument()
		expect(screen.getByText('Hidden while we review it')).toBeInTheDocument()
		expect(screen.getByText('212 views')).toBeInTheDocument()
		expect(screen.getByRole('link', { name: 'Libra Cup' })).toHaveAttribute(
			'href', '/app/pvp?event=cm-19&view=gallery&post=k3Df8aQ2',
		)
		fireEvent.click(screen.getByRole('button', { name: 'Take down' }))
		fireEvent.click(screen.getByRole('button', { name: 'Take down' }))
		await waitFor(() => expect(screen.queryByText('Libra Cup')).not.toBeInTheDocument())
		expect(mockedTakeDown).toHaveBeenCalledWith('k3Df8aQ2')
		// A plan's "Posted" mark in the plan menu goes with it.
		expect(calculator.forgetPlanPost).toHaveBeenCalledWith('k3Df8aQ2')
	})

	it('puts the tab in the address, and Posted has none', async () => {
		mockedOwnList.mockResolvedValue(response(200, { results: [], has_more: false, next: null }))
		renderPage()
		expect(screen.getByRole('tab', { name: 'Posted' })).toHaveAttribute('aria-selected', 'true')
		expect(await screen.findByText("You haven't posted anything yet.")).toBeInTheDocument()
		fireEvent.click(screen.getByRole('tab', { name: 'Saved' }))
		expect(screen.getByTestId('address')).toHaveTextContent('/app/posts?tab=saved')
		expect(await screen.findByText(/Nothing saved yet/)).toBeInTheDocument()
		fireEvent.click(screen.getByRole('tab', { name: 'Posted' }))
		expect(screen.getByTestId('address').textContent).toBe('/app/posts')
	})

	it('asks a guest to sign in and reads nothing', () => {
		auth.isLoggedIn = false
		renderPage('/app/posts?tab=saved')
		expect(screen.getByText('Sign in to see your posts.')).toBeInTheDocument()
		expect(screen.getByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/login')
		expect(screen.queryByRole('tablist')).toBeNull()
		expect(mockedOwnList).not.toHaveBeenCalled()
	})

	const theirs = {
		...post, public_id: 'Th31rP0s', is_mine: false, hidden: false, my_vote: 'up', my_save: true,
		poster: { display_name: 'GateNine', portrait: null, tier_name: null, gallery_style: null },
		event: { kind: 'cm', id: 20, label: 'Sagittarius Cup' },
	}

	it('opens on the Saved tab from the address, with each author, and Remove takes the save back', async () => {
		mockedOwnList.mockResolvedValue(response(200, { results: [theirs], has_more: false, next: null }))
		mockedSave.mockResolvedValue(response(200, { my_save: false }))
		renderPage('/app/posts?tab=saved')
		expect(screen.getByRole('tab', { name: 'Saved' })).toHaveAttribute('aria-selected', 'true')
		expect(await screen.findByText('Sagittarius Cup')).toBeInTheDocument()
		expect(screen.getByText('by GateNine')).toBeInTheDocument()
		expect(mockedOwnList).toHaveBeenCalledWith('saved', null)
		fireEvent.click(screen.getByRole('button', { name: 'Remove' }))
		await waitFor(() => expect(mockedSave).toHaveBeenCalledWith('Th31rP0s', false))
		await waitFor(() => expect(screen.queryByText('Sagittarius Cup')).toBeNull())
		expect(screen.getByText(/Nothing saved yet/)).toBeInTheDocument()
	})

	it('lists the upvoted posts, and Remove there takes the upvote back', async () => {
		mockedOwnList.mockResolvedValue(response(200, { results: [theirs], has_more: false, next: null }))
		mockedVote.mockResolvedValue(response(200, { score: 13, my_vote: 'none' }))
		renderPage()
		fireEvent.click(screen.getByRole('tab', { name: 'Upvoted' }))
		expect(await screen.findByText('Sagittarius Cup')).toBeInTheDocument()
		expect(mockedOwnList).toHaveBeenCalledWith('upvoted', null)
		fireEvent.click(screen.getByRole('button', { name: 'Remove' }))
		await waitFor(() => expect(mockedVote).toHaveBeenCalledWith('Th31rP0s', 'none'))
		await waitFor(() => expect(screen.queryByText('Sagittarius Cup')).toBeNull())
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
		renderPage('/app/posts?tab=saved')
		fireEvent.click(await screen.findByRole('button', { name: 'Load more' }))
		expect(await screen.findByText('Cup 24')).toBeInTheDocument()
		expect(mockedOwnList.mock.calls).toEqual([['saved', null], ['saved', '20']])
		expect(cups()).toEqual(Array.from({ length: 25 }, (_, index) => `Cup ${index}`))
		expect(screen.queryByRole('button', { name: 'Load more' })).toBeNull()
	})

	it('reaches and removes every one of a long list, reading each page once', async () => {
		const server = listOf(45)
		renderPage('/app/posts?tab=saved')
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
		renderPage('/app/posts?tab=saved')
		fireEvent.click((await screen.findAllByRole('button', { name: 'Remove' }))[0])
		expect(cups()).toEqual(['Cup 1'])
		await waitFor(() => expect(cups()).toEqual(['Cup 0', 'Cup 1']))
	})

	it('keeps the list when a further page fails, and asks for that page again', async () => {
		listOf(25)
		renderPage('/app/posts?tab=saved')
		const more = await screen.findByRole('button', { name: 'Load more' })
		mockedOwnList.mockResolvedValueOnce(response(500))
		fireEvent.click(more)
		expect(await screen.findByText(/Those didn't load/)).toBeInTheDocument()
		expect(cups()).toHaveLength(20)
		fireEvent.click(screen.getByRole('button', { name: 'Load more' }))
		expect(await screen.findByText('Cup 24')).toBeInTheDocument()
		expect(screen.queryByText(/Those didn't load/)).toBeNull()
	})
})
