import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { SiteContentContext } from '../services/SiteContentContext'
import { buildSiteContentValue } from '../services/siteContent'
import type { Account, Oshi } from '../types/account'
import { AD_PLACES_CLASS } from '../services/adPlaces'
import type { DailyLegendRaceRelease, LegendRace, LegendRaceEvent, StarPieceRow } from '../types'
import type { SiteContent } from '../types/siteContent'

/**
 * The Legend Races tab. Pins what it shows and hides, not its styling: the
 * favorites' line, the search and the filter, the batches with no date, the
 * marked umas with their Star Pieces, the picture to share and the deep link
 * from a Timeline card. The rules have their own unit tests
 * (dailyLegendRaces.test.ts, starPieceQueue.test.ts), and so has the saving
 * (starPieceSaves.test.tsx).
 *
 * Dates sit in 2020 (out) and 2099 (to come) so "now" never matters.
 */

const uma = (id: number, name: string, rarity: 1 | 2 | 3 = 3) => ({ id, name, image: null, rarity })

const OUT = {
  id: 1,
  name: '1st Anniversary',
  image: null,
  banner_timeline: 38,
  start_date: '2020-03-26T22:00:00Z',
  is_predicted: false,
  applied_offset_days: 0,
  umas: [uma(10, 'Special Week'), uma(11, 'King Halo', 1)],
} satisfies DailyLegendRaceRelease

const NEXT = {
  id: 2,
  name: '2nd Anniversary',
  image: null,
  banner_timeline: 75,
  start_date: '2099-12-22T22:00:00Z',
  is_predicted: true,
  applied_offset_days: 0,
  umas: [uma(20, 'Hishi Amazon'), uma(21, 'Mejiro Dober')],
} satisfies DailyLegendRaceRelease

const LATER = {
  id: 3,
  name: '2.5th Anniversary',
  image: null,
  banner_timeline: 90,
  start_date: '2100-04-14T22:00:00Z',
  is_predicted: true,
  applied_offset_days: 0,
  umas: [uma(30, 'Nishino Flower')],
} satisfies DailyLegendRaceRelease

// No banner, so no date: entered before the timeline reached it. Not in the
// default list, so the tests above it read as they did before it existed.
const TENTATIVE = {
  id: 13,
  name: '6th Anniversary',
  image: null,
  banner_timeline: null,
  start_date: null,
  is_predicted: false,
  applied_offset_days: 0,
  umas: [uma(60, 'Duramente'), uma(61, 'Maruzensky (Summer)')],
} satisfies DailyLegendRaceRelease

let releases: DailyLegendRaceRelease[] = []
let legendEvents: LegendRaceEvent[] = []
let account: Account | null = null
// undefined is an API without marks, which is what every test but the marks' own sees.
let startMarks: number[] | undefined
// The same for Star Pieces: undefined is an API without them.
let startPieces: StarPieceRow[] | undefined
let costs: { star_pieces_to_star_4: number | null; star_pieces_to_star_5: number | null }

vi.mock('../services/CalculatorContext', async () => {
  const { useState } = await import('react')
  const useCalculatorData = () => {
    const [marks, setMarks] = useState<number[] | null>(startMarks ?? null)
    const [pieces, setPieces] = useState<StarPieceRow[] | null>(startPieces ?? null)
    return {
      dailyLegendRaceData: releases,
      legendRaceEventData: legendEvents,
      userLegendRaceMarkData: marks,
      setUserLegendRaceMarkData: setMarks,
      starPieceRows: pieces,
      changeStarPieces: (edit: (rows: StarPieceRow[]) => StarPieceRow[]) => setPieces((rows) => rows && edit(rows)),
      calculationConstants: costs,
    }
  }
  return { useCalculatorData, useCalculatorDataSafe: useCalculatorData }
})

// The page reads the account through useAccount, and its tiles' rainbow frame
// through useOshiIds, which reads the context itself. A getter as the
// context's default, so both see the account each test sets.
vi.mock('../services/AuthContext', async () => {
  const { createContext } = await import('react')
  return {
    useAccount: () => ({ account }),
    AuthContext: createContext({ get account() { return account } }),
  }
})

// The picture is drawn by a canvas, which jsdom has none of; what goes into it is on the page.
vi.mock('../utils/shareImage', () => ({
  newDrawCache: () => ({}),
  renderNodeToPng: async () => ({ blob: new Blob(), missingArt: 0 }),
  shareSupport: () => ({ copy: false, share: false, preferShare: false }),
  copyImage: vi.fn(),
  downloadImage: vi.fn(),
  shareImageFile: vi.fn(),
}))

const { DailyLegendRaces } = await import('../components/legend-races/DailyLegendRaces')
const { LegendRaceEventRow } = await import('../components/timeline/LegendRaceEventRow')
const { LegendRaceNote } = await import('../components/timeline/LegendRaceNote')

const CONTENT: SiteContent = {
  pages: [
    {
      slug: 'daily-legend-races',
      title: 'Daily Legend Races',
      meta_description: 'x',
      body: 'Daily Legend Races reward 1 Star Piece.\n\nThe original event gives ~80 Star Pieces.',
      updated_at: '2026-10-05T00:00:00Z',
    },
  ],
}

function renderPage(url = '/app/legend-races') {
  return render(
    <SiteContentContext.Provider value={buildSiteContentValue(CONTENT)}>
      <MemoryRouter initialEntries={[url]}>
        <DailyLegendRaces />
      </MemoryRouter>
    </SiteContentContext.Provider>
  )
}

const oshi = (position: number, id: number, name: string): Oshi => ({ position, id, name, image: '' })

function supporterWith(oshis: Oshi[], slots: number): Account {
  return {
    username: 'user_a',
    display_name: '',
    show_supporter_badge: true,
    avatar_url: null,
    oshis,
    oshi_slots: slots,
    oshi_variants: false,
    early_access: false,
    linked_providers: [],
    supporter: { is_supporter: slots > 0 },
  }
}

type ScrollIntoViewFn = (options?: boolean | ScrollIntoViewOptions) => void
let scrollIntoView: ReturnType<typeof vi.fn<ScrollIntoViewFn>>

beforeEach(() => {
  releases = [OUT, NEXT, LATER]
  legendEvents = []
  account = null
  startMarks = undefined
  startPieces = undefined
  costs = { star_pieces_to_star_4: 200, star_pieces_to_star_5: 300 }
  scrollIntoView = vi.fn<ScrollIntoViewFn>()
  Element.prototype.scrollIntoView = scrollIntoView
})

afterEach(() => {
  delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView
})

describe('DailyLegendRaces', () => {
  it('keeps the admin text behind the "?" beside the page name, in the document while closed', () => {
    releases = [NEXT]
    renderPage()

    const text = screen.getByText('Daily Legend Races reward 1 Star Piece.')
    const help = screen.getByRole('button', { name: 'About Daily Legend Races' })
    expect(text).not.toBeVisible()
    expect(help).toHaveAttribute('aria-expanded', 'false')

    fireEvent.click(help)
    expect(text).toBeVisible()
    expect(help).toHaveAttribute('aria-expanded', 'true')
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(text).not.toBeVisible()

    fireEvent.click(help)
    fireEvent.pointerDown(document.body)
    expect(text).not.toBeVisible()
  })

  it('renders the admin title and intro, and every batch open, by date', () => {
    renderPage()

    expect(screen.getByRole('heading', { level: 1, name: 'Daily Legend Races' })).toBeInTheDocument()
    expect(screen.getByText('Daily Legend Races reward 1 Star Piece.')).toBeInTheDocument()
    // One tilde is not strikethrough: the "~80" in the owner's text survives.
    expect(screen.getByText('The original event gives ~80 Star Pieces.')).toBeInTheDocument()
    const names = screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)
    expect(names).toEqual(['1st Anniversary', '2nd Anniversary', '2.5th Anniversary'])
    expect(within(screen.getByRole('region', { name: '1st Anniversary' })).getByText('Out now')).toBeInTheDocument()
  })

  it('search hides a batch with no matching uma, and says so when nobody is left', () => {
    renderPage()
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search umas' }), {
      target: { value: 'king' },
    })

    expect(screen.queryByText('2nd Anniversary')).not.toBeInTheDocument()
    expect(screen.queryByText('2.5th Anniversary')).not.toBeInTheDocument()
    const card = screen.getByRole('region', { name: '1st Anniversary' })
    expect(within(card).getByText('King Halo')).toBeInTheDocument()
    expect(within(card).queryByText('Special Week')).not.toBeInTheDocument()

    fireEvent.change(screen.getByRole('searchbox', { name: 'Search umas' }), { target: { value: 'nobody' } })
    expect(screen.getByText('No uma by that name')).toBeInTheDocument()
  })

  it('the filter leaves the batches that are out, the ones to come, or all of them', () => {
    releases = [OUT, NEXT, TENTATIVE]
    renderPage()
    const names = () => screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)

    fireEvent.click(screen.getByRole('button', { name: 'Out now' }))
    expect(names()).toEqual(['1st Anniversary'])
    fireEvent.click(screen.getByRole('button', { name: 'Coming' }))
    expect(names()).toEqual(['2nd Anniversary', '6th Anniversary'])
    fireEvent.click(screen.getByRole('button', { name: 'All' }))
    expect(names()).toHaveLength(3)
  })

  it('gives Raptive its ad places: between the sections, by the exact class text it has on file', () => {
    startMarks = [20]
    const { container } = renderPage()
    const places = [...container.querySelectorAll(`div[class="${AD_PLACES_CLASS.legendRaces}"] > *`)]
    // The first is skipped, and an ad goes after another: the marked umas, then every batch.
    expect(places[0].tagName).toBe('HEADER')
    expect(places[1]).toBe(screen.getByRole('region', { name: 'Marked' }))
    expect(places[2]).toContainElement(screen.getByRole('region', { name: '2nd Anniversary' }))
  })

  it('shows no oshi strip for a guest', () => {
    renderPage()
    expect(screen.queryByRole('region', { name: 'Your Favorites' })).not.toBeInTheDocument()
  })

  it('lists only the oshis the tier covers, and only those in a dated batch', () => {
    account = supporterWith(
      [
        oshi(0, 20, 'Hishi Amazon'),
        oshi(1, 99, 'Not In Any Batch'),
        oshi(2, 10, 'Special Week'),
        // Past the slot count: kept on the account, but not covered.
        oshi(3, 30, 'Nishino Flower'),
      ],
      3
    )
    renderPage()

    const strip = screen.getByRole('region', { name: 'Your Favorites' })
    const links = within(strip).getAllByRole('link')
    expect(links.map((link) => link.textContent)).toEqual([
      expect.stringMatching(/^Hishi Amazon \d{4}\/\d+\/\d+, in about \d+(\.5)? years$/),
      'Special Week Out now',
    ])
    expect(links[0]).toHaveAttribute('href', '/app/legend-races?release=2')
  })

  it("a favorite's link takes off a search that would hide her batch", () => {
    account = supporterWith([oshi(0, 20, 'Hishi Amazon')], 1)
    renderPage()
    const box = screen.getByRole('searchbox', { name: 'Search umas' })
    fireEvent.change(box, { target: { value: 'king' } })
    fireEvent.click(within(screen.getByRole('region', { name: 'Your Favorites' })).getByRole('link'))
    expect(box).toHaveValue('')
    expect(screen.getByRole('region', { name: '2nd Anniversary' })).toBeInTheDocument()
    expect(scrollIntoView).toHaveBeenCalled()
  })

  it('scrolls to the batch a link names', () => {
    renderPage('/app/legend-races?release=1')
    expect(scrollIntoView.mock.contexts[0]).toBe(screen.getByRole('region', { name: '1st Anniversary' }))
  })

  it('puts an alternate outfit on its own line, with the full name as the tooltip', () => {
    releases = [{ ...NEXT, umas: [uma(22, 'Mejiro McQueen (Anime)')] }]
    renderPage()

    const card = screen.getByRole('region', { name: '2nd Anniversary' })
    // Two elements, so a clamp on the name can never cut the outfit off.
    expect(within(card).getByText('Mejiro McQueen')).toBeInTheDocument()
    expect(within(card).getByText('Anime')).toBeInTheDocument()
    expect(within(card).getByTitle('Mejiro McQueen (Anime)')).toBeInTheDocument()
  })

  it('lists a batch with no date last, and says it is tentative', () => {
    releases = [TENTATIVE, OUT, NEXT]
    renderPage()

    const names = screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)
    expect(names).toEqual(['1st Anniversary', '2nd Anniversary', '6th Anniversary'])
    const card = screen.getByRole('region', { name: '6th Anniversary' })
    expect(within(card).getByText('No date yet, tentative')).toBeInTheDocument()
    expect(within(card).getByText('Duramente')).toBeInTheDocument()
    // No banner card to link to, and nothing to count down to.
    expect(within(card).queryByRole('link', { name: 'On the Timeline' })).not.toBeInTheDocument()
    expect(within(card).queryByText(/^in /)).not.toBeInTheDocument()
  })

  it('leaves out a draft, which has no date and no umas', () => {
    releases = [NEXT, { ...TENTATIVE, umas: [] }]
    renderPage()
    expect(screen.queryByText('6th Anniversary')).not.toBeInTheDocument()
  })

  it('tells a supporter their oshi is in a batch with no date yet', () => {
    releases = [OUT, NEXT, TENTATIVE]
    account = supporterWith([oshi(0, 60, 'Duramente')], 1)
    renderPage()

    const link = within(screen.getByRole('region', { name: 'Your Favorites' })).getByRole('link')
    expect(link).toHaveTextContent('Duramente No date yet')
    expect(link).toHaveAttribute('href', '/app/legend-races?release=13')
  })

  it('offers the small copy of her art where she has one, and only the full one until then', () => {
    const layers = (name: string) => ({ base: `/${name}-base.webp`, foreground: `/${name}-over.webp` })
    releases = [{ ...NEXT, umas: [
      { ...uma(20, 'Hishi Amazon'), portrait_layers: layers('full'), portrait_layers_small: layers('small') },
      { ...uma(21, 'Mejiro Dober'), portrait_layers: layers('full'), portrait_layers_small: null },
    ] }]
    renderPage()
    const art = (name: string) => screen.getByTitle(name).querySelector('img')
    expect(art('Hishi Amazon')).toHaveAttribute('srcset', '/small-base.webp 192w, /full-base.webp 193w')
    expect(art('Hishi Amazon')).toHaveAttribute('src', '/full-base.webp')
    expect(art('Mejiro Dober')).not.toHaveAttribute('srcset')
    expect(art('Mejiro Dober')).toHaveAttribute('src', '/full-base.webp')
  })

  it("links each card to its banner's card on the Timeline", () => {
    renderPage()
    const card = screen.getByRole('region', { name: '2nd Anniversary' })
    expect(within(card).getByRole('link', { name: 'On the Timeline' })).toHaveAttribute(
      'href',
      '/app/timeline?focus=banner-75'
    )
  })

  it('shows the empty state when no batch has a date, as on an API without the feature', () => {
    releases = []
    renderPage()

    expect(screen.getByText(/No batches are scheduled yet/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Share picture' })).not.toBeInTheDocument()
  })
})

describe('marked umas', () => {
  // The page reads the marks once and hands them down; the tile's button is the only writer.
  const strip = () => screen.queryByRole('region', { name: 'Marked' })
  const markButton = (name: string) => screen.getByRole('button', { name: `Mark ${name}` })

  it('offers no flag on an API without marks', () => {
    renderPage()
    expect(screen.queryByRole('button', { name: /^Mark/ })).not.toBeInTheDocument()
  })

  it('a tap marks her, says so on her batch and at the top, and a second tap takes it off', () => {
    startMarks = []
    renderPage()
    expect(strip()).not.toBeInTheDocument()
    expect(markButton('Hishi Amazon')).toHaveAttribute('aria-pressed', 'false')

    fireEvent.click(markButton('Hishi Amazon'))
    expect(markButton('Hishi Amazon')).toHaveAttribute('aria-pressed', 'true')
    expect(markButton('Mejiro Dober')).toHaveAttribute('aria-pressed', 'false')
    expect(screen.getByRole('region', { name: '2nd Anniversary' })).toHaveTextContent(', 1 marked')
    expect(within(strip()!).getByTitle('Hishi Amazon')).toBeInTheDocument()

    fireEvent.click(markButton('Hishi Amazon'))
    expect(strip()).not.toBeInTheDocument()
  })

  const typed = '2020-01-01T18:00:00.000Z'
  const pieces = (id: number, count: number | null, over: Partial<StarPieceRow> = {}): StarPieceRow => ({
    uma: id, pieces: count, pieces_at: count === null ? null : typed, goal_kind: 'unlock', goal: null, ...over,
  })
  const order = () => within(within(strip()!).getAllByRole('list')[0]).getAllByRole('listitem').map((line) => line.querySelector('[title]')?.getAttribute('title'))
  const countOf = (name: string) => screen.getByRole('spinbutton', { name: `Star Pieces for ${name}` })
  const goalOf = (name: string) => screen.getByRole('combobox', { name: `Goal for ${name}` })

  it('lists them out now first, then soonest, then with no date, and when each joins', () => {
    releases = [OUT, NEXT, LATER, TENTATIVE]
    startMarks = [60, 30, 10, 20, 999]
    renderPage()

    expect(order()).toEqual(['Special Week', 'Hishi Amazon', 'Nishino Flower', 'Duramente'])
    const days = within(within(strip()!).getByRole('list', { name: 'When each is ready' })).getAllByRole('listitem')
    expect(days.map((line) => line.textContent)).toEqual([
      'Special Week: Out now',
      expect.stringMatching(/^Hishi Amazon: Joins 2099\/12\/2\d$/),
      expect.stringMatching(/^Nishino Flower: Joins 2100\/4\/1\d$/),
      'Duramente: No date yet',
    ])
    // An API without Star Pieces: nothing to type and no order to change.
    expect(within(strip()!).queryByRole('spinbutton')).not.toBeInTheDocument()
    expect(within(strip()!).queryByRole('button')).not.toBeInTheDocument()
  })

  it('a search or a filter narrows the tiles, never the chart at the top', () => {
    startMarks = [20]
    renderPage()
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search umas' }), { target: { value: 'king' } })
    expect(within(strip()!).getByTitle('Hishi Amazon')).toBeInTheDocument()
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search umas' }), { target: { value: '' } })

    fireEvent.click(screen.getByRole('button', { name: 'Marked' }))
    expect(screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual(['2nd Anniversary'])
    fireEvent.click(markButton('Hishi Amazon'))
    expect(screen.getByText('No umas marked')).toBeInTheDocument()
  })

  it('a typed count gives her a day, and her goal is hers to pick', () => {
    startMarks = [10, 11]
    startPieces = []
    renderPage()
    const day = () => within(within(strip()!).getByRole('list', { name: 'When each is ready' })).getAllByRole('listitem')[0].textContent
    expect(day()).toBe('Special Week: Out now')
    expect(within(goalOf('Special Week')).getAllByRole('option').map((option) => option.textContent)).toEqual([
      'Unlock 150', '★4 200', '★5 300', 'Another number',
    ])
    expect(within(goalOf('King Halo')).getAllByRole('option')[0]).toHaveTextContent('Unlock 25')

    fireEvent.change(countOf('Special Week'), { target: { value: '150' } })
    expect(day()).toBe('Special Week: Ready')
    fireEvent.change(goalOf('Special Week'), { target: { value: 'star 4' } })
    expect(day()).toMatch(/^Special Week: Ready \d{4}\/\d+\/\d+$/)

    // Another number starts from the goal she had, and an emptied box is no goal of 0.
    fireEvent.change(goalOf('Special Week'), { target: { value: 'number' } })
    const own = screen.getByRole('spinbutton', { name: 'Star Pieces to reach for Special Week' })
    expect(own).toHaveValue('200')
    fireEvent.change(own, { target: { value: '' } })
    expect(own).toHaveValue('')
    fireEvent.change(own, { target: { value: '90' } })
    expect(day()).toBe('Special Week: Ready')
  })

  it('a star with no cost is not offered, and stays readable where it is the goal already', () => {
    startMarks = [10, 11]
    startPieces = [pieces(10, 100, { goal_kind: 'star', goal: 5 })]
    costs = { star_pieces_to_star_4: 200, star_pieces_to_star_5: null }
    renderPage()
    const options = (name: string) => within(goalOf(name)).getAllByRole('option').map((option) => option.textContent)
    expect(options('King Halo')).toEqual(['Unlock 25', '★4 200', 'Another number'])
    expect(options('Special Week')).toEqual(['Unlock 150', '★4 200', '★5', 'Another number'])
    expect(goalOf('Special Week')).toHaveValue('star 5')
  })

  it('the arrows change the order, and stop at either end', () => {
    startMarks = [10, 11, 20]
    startPieces = []
    renderPage()
    const arrow = (name: string) => screen.getByRole('button', { name })
    expect(arrow('Special Week, earlier')).toBeDisabled()
    expect(arrow('Hishi Amazon, later')).toBeDisabled()

    arrow('Hishi Amazon, earlier').focus()
    fireEvent.click(arrow('Hishi Amazon, earlier'))
    expect(order()).toEqual(['Special Week', 'Hishi Amazon', 'King Halo'])
    expect(arrow('Hishi Amazon, earlier')).toHaveFocus()
    // At the end that arrow is off, so the keyboard goes to the other.
    fireEvent.click(arrow('Hishi Amazon, earlier'))
    expect(order()).toEqual(['Hishi Amazon', 'Special Week', 'King Halo'])
    expect(arrow('Hishi Amazon, later')).toHaveFocus()
  })

  it('her count outlives her mark', () => {
    startMarks = [11]
    startPieces = [pieces(11, 25)]
    renderPage()
    expect(countOf('King Halo')).toHaveValue('25')
    fireEvent.click(markButton('King Halo'))
    fireEvent.click(markButton('King Halo'))
    expect(countOf('King Halo')).toHaveValue('25')
  })
})

describe('the picture to share', () => {
  const picture = () => document.querySelector<HTMLElement>('.share-picture')!
  const openPanel = () => fireEvent.click(screen.getByRole('button', { name: 'Share picture' }))
  const box = (name: string) => screen.getByRole('checkbox', { name })

  it('is the whole schedule, whatever the page is narrowed to, and shows no mark until asked', () => {
    startMarks = [20]
    startPieces = []
    renderPage()
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search umas' }), { target: { value: 'king' } })
    openPanel()

    expect(picture().textContent).toContain('Hishi Amazon')
    expect(picture().textContent).toContain('King Halo')
    expect(picture().textContent).not.toContain('Marked')
    expect(picture().textContent).not.toContain('marked')
    expect(picture().querySelector('a, button, input, select')).toBeNull()

    expect(box('My marked umas and Star Pieces')).not.toBeChecked()
    fireEvent.click(box('My marked umas and Star Pieces'))
    expect(picture().textContent).toContain('Marked')
    expect(picture().textContent).toContain('– / 150')
    expect(picture().querySelector('a, button, input, select')).toBeNull()
  })

  it('always has something in it', () => {
    startMarks = [20]
    startPieces = []
    renderPage()
    openPanel()
    fireEvent.click(box('Every uma'))
    expect(box('My marked umas and Star Pieces')).toBeChecked()
    expect(picture().textContent).not.toContain('King Halo')
    fireEvent.click(box('My marked umas and Star Pieces'))
    expect(box('Every uma')).toBeChecked()
  })

  it('offers no choice with nobody marked', () => {
    startMarks = []
    renderPage()
    openPanel()
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()
    expect(picture().textContent).toContain('King Halo')
  })
})

describe('LegendRaceNote (on a Timeline banner card)', () => {
  // NEXT and LATER are in 2099 and 2100, OUT is in 2020, so any real "now"
  // sits between them.
  const renderNote = (windowStartDate: string, release: typeof NEXT | typeof OUT = NEXT) =>
    render(
      <MemoryRouter>
        <LegendRaceNote release={release} windowStartDate={windowStartDate} now={new Date()} />
      </MemoryRouter>
    )

  it('counts the umas and links to the batch on the Legend Races tab', () => {
    renderNote(NEXT.start_date)
    const link = screen.getByRole('link', { name: /2 umas join Daily Legend Races/ })
    expect(link).toHaveAttribute('href', '/app/legend-races?release=2')
  })

  it("names the date only when it differs from the window's", () => {
    renderNote(NEXT.start_date)
    expect(screen.getByRole('link').textContent).toBe('2 umas join Daily Legend Races')
  })

  it('says "joined" once the batch is out', () => {
    renderNote(OUT.start_date, OUT)
    expect(screen.getByRole('link').textContent).toBe('2 umas joined Daily Legend Races')
  })

  it('says how many of them are marked, and nothing with none', () => {
    startMarks = [20, 999]
    renderNote(NEXT.start_date)
    expect(screen.getByRole('link').textContent).toBe('2 umas join Daily Legend Races1, 1 marked')
  })

  it('adds the date for a batch that lands after its banner opens', () => {
    renderNote('2099-12-19T22:00:00Z')
    expect(screen.getByRole('link').textContent).toMatch(/^2 umas join Daily Legend Races \d{4}\/\d+\/\d+$/)
  })
})

describe('LegendRaceEventRow (a limited event on the Timeline)', () => {
  it('flags the marked uma by her name, and only her', () => {
    startMarks = [20]
    const race = (id: number, umaId: number, name: string): LegendRace => ({
      id, uma_id: umaId, game_id: null, name, portrait: null, image: null, image_is_logo: false,
      start_date: null, end_date: null, carat_amount: 250, ssr_shard_amount: 0, sr_shard_amount: 1,
    })
    render(
      <MemoryRouter>
        <LegendRaceEventRow
          event={{
            id: 1, name: '16th Legend Race', image: null, is_predicted: false, start_date: null, end_date: null,
            carat_amount: 500, ssr_shard_amount: 0, sr_shard_amount: 2,
            races: [race(1, 20, 'Hishi Amazon'), race(2, 21, 'Mejiro Dober')],
          }}
        />
      </MemoryRouter>
    )
    expect(screen.getAllByRole('heading', { level: 4 }).map((heading) => heading.textContent)).toEqual([
      'Hishi Amazon, marked', 'Mejiro Dober',
    ])
  })
})

// The time-limited Legend Race events are the Timeline's: this page listed them
// too until 2026-12, and the team asked for the second copy to go.
describe('Legend Race events', () => {
  it('lists none of them, only the daily batches', () => {
    legendEvents = [{
      id: 1, name: '16th Legend Race: Arima Kinen', image: null, is_predicted: true,
      start_date: '2099-10-19T22:00:00Z', end_date: '2099-10-25T14:59:59Z',
      carat_amount: 500, ssr_shard_amount: 0, sr_shard_amount: 2, races: [],
    }]
    renderPage()
    expect(screen.queryByText(/16th Legend Race/)).toBeNull()
    expect(screen.getByRole('heading', { name: '2nd Anniversary' })).toBeInTheDocument()
  })
})
