import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Link, MemoryRouter } from 'react-router-dom'
import { vi, beforeEach, afterEach } from 'vitest'
import { Changelog } from '../components/info/Changelog'
import { changelogFetch } from '../services/changelogFetchCalls'
import type { ChangelogEntry } from '../types'

// Mock the fetch service so the page renders against controlled data.
vi.mock('../services/changelogFetchCalls', () => ({
  changelogFetch: vi.fn(),
}))

// Navbar/Footer pull in theme + calculator contexts we don't need here; stub
// them so the test focuses on the changelog content itself.
vi.mock('../components/navbar/Navbar', () => ({ Navbar: () => null }))
vi.mock('../components/footer/Footer', () => ({ Footer: () => null }))

const mockedFetch = vi.mocked(changelogFetch)
const SEEN_KEY = 'changelogSeen.v1'

/** Build a Response-like object matching what the component consumes (.ok, .json()). */
function jsonResponse(data: ChangelogEntry[]): Response {
  return { ok: true, json: async () => data } as unknown as Response
}

function entry(id: number, over: Partial<ChangelogEntry> = {}): ChangelogEntry {
  const version = `v1.${id}`
  return { id, anchor: version, title: `Release ${id}`, version, date: '2026-12-31', notes: `- Line ${id}.`, changes: [], ...over }
}

function renderPage(entries: ChangelogEntry[], path = '/changelog') {
  mockedFetch.mockResolvedValue(jsonResponse(entries))
  // The page reads window.location as the entries land, and the router's after.
  window.history.replaceState(null, '', path)
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Changelog />
      <Link to="/changelog#v1.1">to the first</Link>
    </MemoryRouter>,
  )
}

const card = (title: string) => screen.getByText(title).closest('details')!
const scrollIntoView = vi.fn()

beforeEach(() => {
  mockedFetch.mockReset()
  localStorage.clear()
  scrollIntoView.mockReset()
  Element.prototype.scrollIntoView = scrollIntoView
})

afterEach(() => {
  vi.restoreAllMocks()
  window.history.replaceState(null, '', '/')
})

describe('Changelog page', () => {
  it('draws an older entry as its lines, each with its label', async () => {
    renderPage([entry(1, {
      notes: '',
      changes: [
        { id: 1, category: 'added', text: 'A changelog page.', order: 0 },
        { id: 2, category: 'fixed', text: 'A weekend income bug.', order: 1 },
      ],
    })])

    expect(await screen.findByText('Release 1')).toBeInTheDocument()
    expect(screen.getByText('v1.1')).toBeInTheDocument()
    expect(screen.getByText('A changelog page.')).toBeInTheDocument()
    expect(screen.getByText('Added')).toBeInTheDocument()
    expect(screen.getByText('Fixed')).toBeInTheDocument()
  })

  it('draws notes: a heading, a line inside a line, and links', async () => {
    renderPage([entry(1, {
      notes: 'An opening line.\n\n## Calculator\n- The parent.\n  - The child, **in bold**.\n- See [the Timeline](/app/timeline) or [the game](https://umamusume.com).',
      // What the API flattens in for older pages is never drawn beside them.
      changes: [{ id: -1, category: 'changed', text: 'The parent.', order: 0 }],
    })])

    expect(await screen.findByRole('heading', { level: 3, name: 'Calculator' })).toBeInTheDocument()
    const child = screen.getByText(/The child/).closest('li')!
    expect(child.parentElement!.closest('li')).toHaveTextContent('The parent.')
    expect(screen.getAllByText(/The parent/)).toHaveLength(1)
    expect(screen.queryByText('Changed')).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'the Timeline' })).toHaveAttribute('href', '/app/timeline')
    expect(screen.getByRole('link', { name: 'the game' })).toHaveAttribute('target', '_blank')
  })

  it('never draws HTML or a script link from the notes', async () => {
    const { container } = renderPage([entry(1, {
      notes: '- <img src=x onerror=alert(1)> words\n- [press](javascript:alert(1))\n- ![pic](/a.png)',
    })])

    await screen.findByText(/words/)
    const notes = container.querySelector('details')!
    expect(notes.querySelector('img')).toBeNull()
    expect(screen.getByText('press')).not.toHaveAttribute('href', expect.stringContaining('javascript'))
  })

  it('draws a picture inside the line it belongs to, with its room kept', async () => {
    renderPage([entry(1, {
      notes: '- The parent.\n  ![A wide one](wide.webp)\n  - The child.\n    ![A tall one](tall.webp)\n- Next.\n\n![Not there](gone.webp)',
      pictures: {
        'wide.webp': { src: '/static/changelog/wide.1a2b.webp', width: 1440, height: 720 },
        'tall.webp': { src: '/static/changelog/tall.1a2b.webp', width: 780, height: 1560 },
      },
    })])

    const wide = await screen.findByAltText('A wide one')
    const parent = wide.closest('li')!
    expect(parent).toHaveTextContent('The parent.')
    expect(within(parent).getByText(/The child/)).toBeInTheDocument()
    expect(wide).toHaveAttribute('src', expect.stringMatching(/^http.*[^/]\/static\/changelog\/wide\.1a2b\.webp$/))
    expect(wide).toHaveAttribute('loading', 'lazy')
    expect(wide).toHaveAttribute('width', '1440')
    expect(wide).toHaveStyle({ width: '1120px' })
    expect(wide.closest('a')).toHaveAttribute('href', wide.getAttribute('src'))

    const tall = screen.getByAltText('A tall one')
    expect(tall.closest('li')).toHaveTextContent('The child.')
    expect(tall).toHaveStyle({ width: '280px' })
    // The API had no file for this one.
    expect(screen.queryByAltText('Not there')).not.toBeInTheDocument()
    expect(screen.queryByText(/gone\.webp|!\[/)).not.toBeInTheDocument()
  })

  it('marks nothing as new on a first visit, and opens the newest', async () => {
    renderPage([entry(3), entry(2), entry(1)])

    await screen.findByText('Release 3')
    expect(screen.queryByText('New')).not.toBeInTheDocument()
    expect(card('Release 3').open).toBe(true)
    expect(card('Release 2').open).toBe(false)
    expect(localStorage.getItem(SEEN_KEY)).toBe('3')
  })

  it('marks and opens every entry since the last visit', async () => {
    localStorage.setItem(SEEN_KEY, '1')
    renderPage([entry(3), entry(2), entry(1)])

    await screen.findByText('Release 3')
    for (const title of ['Release 3', 'Release 2']) {
      expect(within(card(title)).getByText('New')).toBeInTheDocument()
      expect(card(title).open).toBe(true)
    }
    expect(within(card('Release 1')).queryByText('New')).not.toBeInTheDocument()
    expect(card('Release 1').open).toBe(false)
  })

  it('works with storage blocked, with nothing marked', async () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('blocked') })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('blocked') })
    renderPage([entry(2), entry(1)])

    await screen.findByText('Release 2')
    expect(screen.queryByText('New')).not.toBeInTheDocument()
    expect(card('Release 2').open).toBe(true)
  })

  it('opens and goes to the entry the address names, version or not', async () => {
    renderPage([entry(3), entry(2, { version: '', anchor: '2' }), entry(1)], '/changelog#2')

    await screen.findByText('Release 2')
    expect(card('Release 2').open).toBe(true)
    expect(card('Release 3').open).toBe(false)
    expect(scrollIntoView.mock.contexts).toEqual([card('Release 2')])
  })

  it('goes to another entry when a link here names it, even one folded by hand', async () => {
    const user = userEvent.setup()
    renderPage([entry(2), entry(1)])

    await screen.findByText('Release 2')
    await user.click(screen.getByText('to the first'))
    expect(card('Release 1').open).toBe(true)
    act(() => { card('Release 1').open = false })
    await user.click(screen.getByText('to the first'))
    expect(card('Release 1').open).toBe(true)
  })

  it('ignores an address that names nothing', async () => {
    renderPage([entry(2), entry(1)], '/changelog#%E0%A4%A')

    await screen.findByText('Release 2')
    expect(card('Release 2').open).toBe(true)
    expect(scrollIntoView).not.toHaveBeenCalled()
  })

  it('copies the link of one entry', async () => {
    const user = userEvent.setup()
    const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue()
    renderPage([entry(1, { version: 'v2 beta', anchor: 'v2 beta' })])

    await user.click(await screen.findByRole('button', { name: 'Copy link to Release 1' }))
    expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/changelog#v2%20beta`)
    expect(card('Release 1').open).toBe(true)
  })

  it('shows an empty-state message when there are no entries', async () => {
    renderPage([])

    expect(await screen.findByText(/No updates yet/i)).toBeInTheDocument()
  })

  it('shows an error state when the fetch fails', async () => {
    mockedFetch.mockResolvedValue({ ok: false, status: 500 } as unknown as Response)
    render(<MemoryRouter><Changelog /></MemoryRouter>)

    await waitFor(() =>
      expect(screen.getByText(/Something went wrong/i)).toBeInTheDocument(),
    )
  })
})
