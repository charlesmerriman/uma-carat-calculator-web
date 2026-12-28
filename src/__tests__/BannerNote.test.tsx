import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, it, expect, vi } from 'vitest'
import {
	BannerNoteButton,
	BannerNoteEditor,
} from '../components/carat-calculator/BannerNote'
import { AuthContext, type AuthContextType } from '../services/AuthContext'
import type { Account } from '../types/account'

/** The box as somebody sees it: `account` null is a guest. */
const as = (account: Partial<Account> | null, note: string, onCommit = vi.fn()) => {
	const auth = {
		isLoggedIn: account !== null,
		status: account ? 'ready' : 'anonymous',
		account,
	} as AuthContextType
	return (
		<AuthContext.Provider value={auth}>
			<BannerNoteEditor note={note} bannerName="x" onCommit={onCommit} />
		</AuthContext.Provider>
	)
}
const SUPPORTER = { limits: { note_length: 2000 }, supporter: { is_supporter: true } }
const FREE = { limits: { note_length: 1000 }, supporter: { is_supporter: false } }
const box = () => screen.getByLabelText<HTMLTextAreaElement>('Note for x')
const patreon = () => screen.queryByRole('link', { name: 'Longer notes on Patreon' })

describe('BannerNoteEditor', () => {
	it('commits once, on blur, never per keystroke', async () => {
		// The reason the draft is local: each commit reaches the plan, and every
		// plan change schedules an auto-save of the whole row list.
		const onCommit = vi.fn()
		render(<BannerNoteEditor note="" bannerName="Kitasan Black" onCommit={onCommit} />)

		const field = screen.getByLabelText('Note for Kitasan Black')
		await userEvent.type(field, 'save for the rerun')
		expect(onCommit).not.toHaveBeenCalled()

		await userEvent.tab()
		expect(onCommit).toHaveBeenCalledTimes(1)
		expect(onCommit).toHaveBeenCalledWith('save for the rerun')
	})

	it('trims what it commits, matching what the server stores', async () => {
		const onCommit = vi.fn()
		render(<BannerNoteEditor note="" bannerName="x" onCommit={onCommit} />)

		await userEvent.type(screen.getByLabelText('Note for x'), '  padded  ')
		await userEvent.tab()
		expect(onCommit).toHaveBeenCalledWith('padded')
	})

	it('does not commit when nothing changed', async () => {
		const onCommit = vi.fn()
		render(<BannerNoteEditor note="as saved" bannerName="x" onCommit={onCommit} />)

		await userEvent.click(screen.getByLabelText('Note for x'))
		await userEvent.tab()
		expect(onCommit).not.toHaveBeenCalled()
	})

	it('picks up a note that changed underneath it', () => {
		const { rerender } = render(
			<BannerNoteEditor note="first" bannerName="x" onCommit={vi.fn()} />
		)
		rerender(<BannerNoteEditor note="second" bannerName="x" onCommit={vi.fn()} />)
		expect(screen.getByLabelText('Note for x')).toHaveValue('second')
	})

	it.each([
		['a guest', null, 1000],
		['a free account', FREE, 1000],
		['a supporter', SUPPORTER, 2000],
		// Staff and creators hold the paid length with no pledge.
		['a content creator', { ...FREE, limits: { note_length: 2000 } }, 2000],
		['an API from before the limits', { supporter: { is_supporter: true } } as Partial<Account>, 1000],
	])('stops %s at their limit, and only counts near it', (_who, account, limit) => {
		const { rerender } = render(as(account, 'short'))
		expect(box()).toHaveAttribute('maxlength', String(limit))
		expect(screen.queryByText(new RegExp(`/${limit}$`))).toBeNull()

		rerender(as(account, 'x'.repeat(limit - 50)))
		expect(screen.getByText(`${limit - 50}/${limit}`)).toBeInTheDocument()
	})

	it('offers longer notes at the limit, to whoever a pledge would give them', () => {
		const { rerender } = render(as(null, 'x'.repeat(999)))
		expect(patreon()).toBeNull()
		rerender(as(null, 'x'.repeat(1000)))
		expect(patreon()).toHaveAttribute('target', '_blank')
		rerender(as(FREE, 'x'.repeat(1000)))
		expect(patreon()).not.toBeNull()
		rerender(as(SUPPORTER, 'x'.repeat(2000)))
		expect(patreon()).toBeNull()
		rerender(as({ ...FREE, limits: { note_length: 2000 } }, 'x'.repeat(2000)))
		expect(patreon()).toBeNull()
	})

	it('offers nothing while the account is still loading', () => {
		const auth = { isLoggedIn: true, status: 'loading', account: null } as AuthContextType
		render(
			<AuthContext.Provider value={auth}>
				<BannerNoteEditor note={'x'.repeat(1600)} bannerName="x" onCommit={vi.fn()} />
			</AuthContext.Provider>
		)
		expect(patreon()).toBeNull()
		expect(box().value).toHaveLength(1600)
	})

	it('lets a note over the limit be shortened and never lengthened', async () => {
		const onCommit = vi.fn()
		const { rerender } = render(as(FREE, 'x'.repeat(1600), onCommit))
		expect(box().value).toHaveLength(1600)
		expect(screen.getByText('1600/1000')).toBeInTheDocument()

		await userEvent.type(box(), 'yy')
		expect(box().value).toBe('x'.repeat(1600))
		await userEvent.type(box(), '{Backspace}{Backspace}')
		await userEvent.tab()
		expect(onCommit).toHaveBeenCalledExactlyOnceWith('x'.repeat(1598))

		rerender(as(FREE, 'x'.repeat(1598), onCommit))
		await userEvent.type(box(), 'y')
		expect(box().value).toHaveLength(1598)
	})

	it('still deletes when the limit drops under a note being typed', async () => {
		const { rerender } = render(as(SUPPORTER, 'x'.repeat(1498)))
		await userEvent.type(box(), 'yy')
		rerender(as(FREE, 'x'.repeat(1498)))
		await userEvent.type(box(), 'z')
		expect(box().value).toHaveLength(1500)
		await userEvent.type(box(), '{Backspace}')
		expect(box().value).toHaveLength(1499)
	})
})

describe('BannerNoteButton', () => {
	it('says whether the row has a note, and shows it on hover', () => {
		const { rerender } = render(
			<BannerNoteButton note="" open={false} onToggle={vi.fn()} className="" />
		)
		expect(screen.getByRole('button', { name: 'Row options and note' })).toBeInTheDocument()

		rerender(
			<BannerNoteButton note="rerun bait" open onToggle={vi.fn()} className="" />
		)
		const button = screen.getByRole('button', { name: 'Edit row options and note' })
		expect(button).toHaveAttribute('title', 'rerun bait')
		expect(button).toHaveAttribute('aria-expanded', 'true')
	})

	it('reads as set when the row has an override but no note', () => {
		render(<BannerNoteButton note="" hasOptions open={false} onToggle={vi.fn()} className="" />)
		expect(
			screen.getByRole('button', { name: 'Edit row options and note' })
		).toBeInTheDocument()
	})
})
