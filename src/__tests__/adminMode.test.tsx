/**
 * Admin mode's shell (notes/admin-mode-plan.md, PR 3): the two switches and
 * their server snapshot, the target hook, the menu row, the navbar place, the
 * click layer, and the staff marker that keeps the ad script off a staff
 * account's browser.
 *
 * What matters most: with Admin view off, nothing a player or a build-time
 * render sees changes (useAdminTarget gives nothing); the switch is offered to
 * a site admin alone; a click in Admin view selects the innermost record and
 * stops there, Alt lets it through, and the admin's own chrome is never a
 * target; and index.html reads the same marker key staffMarker.ts writes.
 */
import { act, fireEvent, render, renderHook, screen } from '@testing-library/react'
import { renderToString } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AdminLayer } from '../components/admin/AdminLayer'
import { selectAdminTarget, useAdminSelection } from '../components/admin/adminSelection'
import { djangoAdminUrl, isAdminPath } from '../components/admin/adminRoutes'
import { navPlacesFor } from '../components/navbar/navPlaces'
import { SiteMenu } from '../components/navbar/SiteMenu'
import { parseAdminTarget, useAdminTarget } from '../hooks/useAdminTarget'
import {
	ADMIN_MODE_KEY,
	ADMIN_VIEW_KEY,
	clearAdminFlags,
	resetAdminModeStoreForTests,
	setAdminMode,
	setAdminView,
	useAdminMode,
	useAdminView,
} from '../services/adminModeStore'
import { ThemeProvider } from '../services/ThemeProvider'
import { STAFF_MARKER_KEY, applyStaffMarker } from '../services/staffMarker'
import type { Account, AccountStatus } from '../types/account'
import html from '../../index.html?raw'

const auth = vi.hoisted(() => ({
	isLoggedIn: true,
	status: 'ready' as AccountStatus,
	account: null as Account | null,
	isSupporter: false,
	refresh: vi.fn(),
	signOut: vi.fn(),
}))
vi.mock('../services/AuthContext', () => ({ useAccount: () => auth }))
vi.mock('../services/CalculatorContext', () => ({ useCalculatorDataSafe: () => null }))

function account(siteAdmin: boolean): Account {
	return {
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
		site_admin: { on: siteAdmin, sections: siteAdmin ? ['today', 'content'] : [], unlock: 'none' },
	}
}

beforeEach(() => {
	localStorage.clear()
	resetAdminModeStoreForTests()
	clearAdminFlags()
	auth.account = account(true)
})

afterEach(() => {
	selectAdminTarget(null, true)
})

describe('the switches', () => {
	it('start off, and the view needs the mode', () => {
		const { result } = renderHook(() => [useAdminMode(), useAdminView()])
		expect(result.current).toEqual([false, false])
		act(() => setAdminView(true))
		expect(result.current).toEqual([false, false])
		act(() => setAdminMode(true))
		act(() => setAdminView(true))
		expect(result.current).toEqual([true, true])
		expect(localStorage.getItem(ADMIN_MODE_KEY)).toBe('true')
		expect(localStorage.getItem(ADMIN_VIEW_KEY)).toBe('true')
	})

	it('turning the mode off turns the view off, and sign-out clears both', () => {
		act(() => setAdminMode(true))
		act(() => setAdminView(true))
		act(() => setAdminMode(false))
		const { result } = renderHook(() => useAdminView())
		expect(result.current).toBe(false)
		act(() => setAdminMode(true))
		act(() => clearAdminFlags())
		expect(localStorage.getItem(ADMIN_MODE_KEY)).toBeNull()
	})

	it('a build-time render sees them off, whatever the device says', () => {
		setAdminMode(true)
		setAdminView(true)
		const Probe = () => <span {...useAdminTarget('uma', 7)}>{String(useAdminView())}</span>
		expect(renderToString(<Probe />)).toBe('<span>false</span>')
	})
})

describe('useAdminTarget', () => {
	it('gives nothing while Admin view is off', () => {
		const { result } = renderHook(() => useAdminTarget('bannertimeline', 12))
		expect(result.current).toEqual({})
	})

	it('marks the record, and can be told to stay out', () => {
		act(() => setAdminMode(true))
		act(() => setAdminView(true))
		expect(renderHook(() => useAdminTarget('bannertimeline', 12)).result.current).toEqual({
			'data-admin': 'bannertimeline:12',
			tabIndex: 0,
		})
		expect(renderHook(() => useAdminTarget('uma', 3, { off: true })).result.current).toEqual({})
		expect(renderHook(() => useAdminTarget('uma', null)).result.current).toEqual({})
	})

	it('reads a target back', () => {
		expect(parseAdminTarget('bannertimeline:12')).toEqual({ resource: 'bannertimeline', id: '12' })
		expect(parseAdminTarget('nonsense')).toBeNull()
		expect(parseAdminTarget(':12')).toBeNull()
	})
})

describe('the menu row', () => {
	const renderMenu = () =>
		render(
			<ThemeProvider>
				<MemoryRouter>
					<SiteMenu />
				</MemoryRouter>
			</ThemeProvider>,
		)

	it('offers Admin mode to a site admin and switches it on', () => {
		renderMenu()
		fireEvent.click(screen.getByRole('button', { name: /account menu/i }))
		const toggle = screen.getByRole('checkbox', { name: 'Admin mode' })
		expect(toggle).not.toBeChecked()
		fireEvent.click(toggle)
		expect(localStorage.getItem(ADMIN_MODE_KEY)).toBe('true')
		expect(screen.getByRole('menuitem', { name: /admin panel/i })).toHaveAttribute('href', '/app/admin')
	})

	it('offers nothing to anyone else', () => {
		auth.account = account(false)
		renderMenu()
		fireEvent.click(screen.getByRole('button', { name: /account menu/i }))
		expect(screen.queryByRole('checkbox', { name: 'Admin mode' })).toBeNull()
	})
})

describe('the navbar place', () => {
	it('joins the desktop bar with Admin mode on, and never the phone row', () => {
		expect(navPlacesFor({ earlyAccess: true }).map((place) => place.id)).not.toContain('admin')
		const places = navPlacesFor({ earlyAccess: true, admin: true })
		const admin = places.find((place) => place.id === 'admin')
		expect(admin?.desktopOnly).toBe(true)
		expect(places.filter((place) => !place.desktopOnly)).toHaveLength(5)
	})

	it('knows its pages and the Django admin beside the API', () => {
		expect(isAdminPath('/app/admin')).toBe(true)
		expect(isAdminPath('/app/admin/content')).toBe(true)
		expect(isAdminPath('/app/administrator')).toBe(false)
		expect(djangoAdminUrl('uma', 5)).toMatch(/\/admin\/calculatorapi\/uma\/5\/change\/$/)
	})
})

describe('the click layer', () => {
	function page(onCardClick: () => void) {
		return (
			<>
				<AdminLayer />
				<a href="#card" data-admin="bannertimeline:12" onClick={onCardClick}>
					<span data-admin="uma:7">Kitasan Black</span>
					<span>Banner name</span>
				</a>
				<div data-admin-chrome="">
					<button type="button" data-admin="uma:9">In the admin's own window</button>
				</div>
			</>
		)
	}

	function Selected() {
		const selection = useAdminSelection()
		return <output>{selection?.kind === 'record' ? `${selection.resource}:${selection.id}` : 'none'}</output>
	}

	it('selects the innermost record and stops the click there', () => {
		const onCardClick = vi.fn()
		render(<>{page(onCardClick)}<Selected /></>)
		expect(document.documentElement).toHaveAttribute('data-admin-view')
		fireEvent.click(screen.getByText('Kitasan Black'))
		expect(screen.getByRole('status')).toHaveTextContent('uma:7')
		fireEvent.click(screen.getByText('Banner name'))
		expect(screen.getByRole('status')).toHaveTextContent('bannertimeline:12')
		expect(onCardClick).not.toHaveBeenCalled()
	})

	it('lets an Alt-click through, and ignores the admin chrome', () => {
		const onCardClick = vi.fn()
		render(<>{page(onCardClick)}<Selected /></>)
		fireEvent.click(screen.getByText('Banner name'), { altKey: true })
		expect(onCardClick).toHaveBeenCalledTimes(1)
		fireEvent.click(screen.getByText("In the admin's own window"))
		expect(screen.getByRole('status')).toHaveTextContent('none')
	})

	it('takes its attribute off <html> when it goes', () => {
		const { unmount } = render(<AdminLayer />)
		unmount()
		expect(document.documentElement).not.toHaveAttribute('data-admin-view')
	})
})

describe('the staff marker', () => {
	it('is set once from the server answer, and cleared', () => {
		expect(applyStaffMarker(true)).toBe(true)
		expect(applyStaffMarker(true)).toBe(false)
		expect(localStorage.getItem(STAFF_MARKER_KEY)).toBe('true')
		expect(applyStaffMarker(false)).toBe(false)
		expect(localStorage.getItem(STAFF_MARKER_KEY)).toBeNull()
	})

	it('is the key index.html reads before any ad script runs', () => {
		expect(html).toContain(`localStorage.getItem("${STAFF_MARKER_KEY}") === "true"`)
		// Raptive's head tag and both recovery scripts step aside for it.
		expect(html).toContain('if (w.__umaStaff) return;')
		expect(html).toContain('if (!window.__umaStaff) !(function (e)')
		expect(html).toContain('if (!window.__umaStaff) init();')
		// The marker is read BEFORE the head tag.
		expect(html.indexOf('window.__umaStaff =')).toBeLessThan(html.indexOf('Raptive Head Tag Manual -->'))
	})
})
