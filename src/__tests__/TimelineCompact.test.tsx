import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { TestQueryProvider } from '../test/TestQueryProvider'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type {
  AnniversaryEvent,
  BannerSupport,
  BannerTimelineForViewing,
  BannerUma,
  ChampionsMeeting,
  DailyLegendRaceRelease,
  LegendRaceEvent,
  Scenario,
  StoryEvent,
  SupportCard,
  TimelineEvent,
  Uma,
} from '../types'

/**
 * The Timeline's compact view (CompactCard): a row per card, each one a click
 * from the full card. Timeline.test.tsx is the full view, whose markup this
 * mode must not touch.
 *
 * Timeline.tsx reads `typeof IntersectionObserver` once, at import, and without
 * one it draws the whole list. This one never fires, so what is on screen is
 * the first chunk (hoisted: it has to exist before the import).
 */
vi.hoisted(() => {
  class SilentIntersectionObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
    takeRecords() {
      return []
    }
  }
  globalThis.IntersectionObserver = SilentIntersectionObserver as unknown as typeof IntersectionObserver
})

vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }))

const STORAGE_KEY = 'uma-planner-timeline-compact'

let events: TimelineEvent[] = []
let staged: object[] = []
let scenarios: Scenario[] = []
let campaigns: AnniversaryEvent[] = []
let storyEvents: StoryEvent[] = []
let legendRaceEvents: LegendRaceEvent[] = []
const setStagedBanners = vi.fn()
const catalogue = () =>
  events.filter((event): event is BannerTimelineForViewing => event.event_type === 'banner_timeline')

vi.mock('../services/CalculatorContext', () => ({
  useCalculatorDataSafe: () => null,
  useCalculatorData: () => ({
    organizedTimelineData: events,
    userPlannedBannerData: [],
    // Staging looks the banner up in the catalogue, by id.
    umaBannerData: catalogue().flatMap((event) => event.banner_umas),
    supportBannerData: catalogue().flatMap((event) => event.banner_supports),
    stagedBanners: staged,
    setStagedBanners,
    scenarioData: scenarios,
    anniversaryEventData: campaigns,
    dailyLegendRaceData: [] as DailyLegendRaceRelease[],
    storyEventData: storyEvents,
    optionalStoryEventData: [] as StoryEvent[],
    legendRaceEventData: legendRaceEvents,
  }),
}))

const { Timeline } = await import('../components/timeline/Timeline')

// ── Fixtures: every date is in 2099, so nothing here is ever "past" ──────────

function item<T extends Uma | SupportCard>(id: number, name: string): T {
  return { id, name, image: `${name}.png`, game_id: 100100 + id } as unknown as T
}

function banner(
  id: number,
  { umas = [], cards = [], umaExtras = {}, cardExtras = {}, ...overrides }: {
    umas?: string[]
    cards?: string[]
    umaExtras?: Partial<BannerUma>
    cardExtras?: Partial<BannerSupport>
  } & Partial<BannerTimelineForViewing> = {},
): BannerTimelineForViewing {
  const day = String(id).padStart(2, '0')
  const side = { name: '', admin_comments: '', free_pulls: 0, is_recommended: false }
  return {
    id,
    name: `Window ${id}`,
    banner_category: 'standard',
    event_type: 'banner_timeline',
    start_date: `2099-01-${day}T22:00:00Z`,
    end_date: `2099-02-${day}T21:59:59Z`,
    is_predicted: false,
    image: null,
    banner_umas: umas.length
      ? [{ ...side, id, umas: umas.map((name, i) => item<Uma>(id * 10 + i, name)), ...umaExtras }]
      : [],
    banner_supports: cards.length
      ? [{ ...side, id, support_cards: cards.map((name, i) => item<SupportCard>(id * 10 + i, name)), ...cardExtras }]
      : [],
    anniversary_event: null,
    banner_step_ups: [],
    ...overrides,
  } as unknown as BannerTimelineForViewing
}

function race(id: number, extras: Partial<ChampionsMeeting> = {}): ChampionsMeeting {
  return {
    id,
    name: `Champions Meeting ${id}`,
    event_type: 'champions_meeting',
    cm_number: id,
    start_date: `2099-03-0${id}T22:00:00Z`,
    end_date: `2099-03-1${id}T21:59:59Z`,
    is_predicted: true,
    image: null,
    track: 'Tokyo',
    surface_type: 'Turf',
    distance: 'Mile',
    length: '1600',
    ...extras,
  } as ChampionsMeeting
}

function legendEvent(bannerId: number): LegendRaceEvent {
  const runner = (id: number, name: string) => ({
    id, uma_id: id, name, game_id: 100 + id, portrait: `${name}.png`, image: null,
    start_date: '2099-01-02T22:00:00Z', end_date: null, carat_amount: 250, ssr_shard_amount: 0, sr_shard_amount: 0,
  })
  return {
    id: 70,
    name: '16th Legend Race',
    image: null,
    start_date: '2099-01-02T22:00:00Z',
    end_date: '2099-01-08T14:59:59Z',
    is_predicted: false,
    carat_amount: 500,
    ssr_shard_amount: 0,
    sr_shard_amount: 0,
    races: [runner(1, 'Mejiro Palmer')],
    banner_timeline: bannerId,
    on_timeline: true,
  } as LegendRaceEvent
}

function renderTimeline(url = '/app/timeline', compact = true) {
  if (compact) localStorage.setItem(STORAGE_KEY, 'on')
  return render(
    <MemoryRouter initialEntries={[url]}>
      <Timeline />
    </MemoryRouter>,
    // A race card asks for the player's runs, through the query client.
    { wrapper: TestQueryProvider },
  )
}

const rows = () => [...document.querySelectorAll<HTMLElement>('.tl-mini')]
const row = (name: string) => {
  const found = rows().find((candidate) => candidate.textContent?.includes(name))
  expect(found, `no compact row for ${name}`).toBeDefined()
  return found!
}
const expand = (name: string) =>
  fireEvent.click(within(row(name)).getByRole('button', { name: /^Show more: / }))

beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
  events = [
    banner(1, { umas: ['Rice Shower'], cards: ['Kitasan Black'] }),
    banner(2, { umas: ['Mejiro Dober'], cards: ['Super Creek'], cardExtras: { free_pulls: 120, is_recommended: true } }),
  ]
})

afterEach(() => {
  staged = []
  scenarios = []
  campaigns = []
  storyEvents = []
  legendRaceEvents = []
  setStagedBanners.mockClear()
  vi.restoreAllMocks()
})

describe('the switch', () => {
  it('is off until asked for, and the full view knows nothing of it', () => {
    renderTimeline('/app/timeline', false)
    expect(rows()).toHaveLength(0)
    expect(screen.queryByRole('button', { name: 'Show less' })).toBeNull()
    expect(screen.getAllByRole('button', { name: /Stage banner/i })).toHaveLength(4)
  })

  it('is remembered on this device, both ways', () => {
    const { unmount } = renderTimeline('/app/timeline', false)
    fireEvent.click(screen.getByRole('button', { name: 'Compact view' }))
    expect(rows()).toHaveLength(2)
    expect(localStorage.getItem(STORAGE_KEY)).toBe('on')
    unmount()

    renderTimeline('/app/timeline', false)
    expect(rows()).toHaveLength(2)
    fireEvent.click(screen.getByRole('button', { name: 'Full view' }))
    expect(rows()).toHaveLength(0)
    expect(localStorage.getItem(STORAGE_KEY)).toBe('off')
  })

  it('shows thirty rows where the full view shows ten cards', () => {
    events = Array.from({ length: 45 }, (_, i) => banner(1, {
      id: i + 1,
      umas: [`Uma ${i + 1}`],
      start_date: new Date(Date.UTC(2099, 0, i + 1, 22)).toISOString(),
      end_date: new Date(Date.UTC(2099, 1, i + 1, 22)).toISOString(),
    }))
    renderTimeline()
    expect(rows()).toHaveLength(30)

    fireEvent.click(screen.getByRole('button', { name: 'Use pages' }))
    expect(rows()).toHaveLength(30)
    expect(screen.getAllByText(/Page/)[0]).toHaveTextContent('Page 1 of 2')

    fireEvent.click(screen.getByRole('button', { name: 'Full view' }))
    expect(document.querySelectorAll('.tl-card')).toHaveLength(10)
    expect(screen.getAllByText(/Page/)[0]).toHaveTextContent('Page 1 of 5')
  })
})

describe('a banner row', () => {
  it('says who is on it, when, what is free and what is recommended', () => {
    renderTimeline()
    const dober = row('Mejiro Dober')
    expect(dober).toHaveTextContent('Super Creek')
    expect(dober).toHaveTextContent(/2099\/1\/2 to 2099\/2\/\d+/)
    expect(dober).toHaveTextContent('120 free')
    expect(within(dober).getByText('Recommended')).toBeInTheDocument()
    expect(row('Rice Shower')).not.toHaveTextContent('free')
    // Every uma and card is a link to its page, in the site's frame.
    const links = within(dober).getAllByRole('link').map((link) => link.getAttribute('aria-label'))
    expect(links).toEqual(['Mejiro Dober', 'Super Creek'])
  })

  it('puts each name beside its own face, the outfit in the same words', () => {
    events = [banner(1, { umas: ['Mejiro Ardan (Ballroom)', 'Sakura Chiyono O'], cards: ['Kitasan Black'] })]
    renderTimeline()
    const pairs = [...rows()[0].querySelectorAll('.tl-mini-pair')]
    expect(pairs.map((pair) => [pair.querySelector('a')?.getAttribute('aria-label'), pair.textContent])).toEqual([
      ['Mejiro Ardan (Ballroom)', 'Mejiro Ardan (Ballroom)'],
      ['Sakura Chiyono O', 'Sakura Chiyono O'],
      ['Kitasan Black', 'Kitasan Black'],
    ])
  })

  it('runs more than four tiles together, their names under them', () => {
    const cards = ['One', 'Two', 'Three', 'Four', 'Five']
    events = [banner(1, { umas: ['Rice Shower'], cards })]
    renderTimeline()
    const side = rows()[0].querySelector<HTMLElement>('.tl-mini-side[data-kind="card"]')!
    expect(side.querySelectorAll('.tl-mini-pair')).toHaveLength(0)
    expect(within(side).getAllByRole('link')).toHaveLength(5)
    expect(side).toHaveTextContent('One, Two, Three, Four, Five')
  })

  it('says a recommended banner and its free pulls in one chip', () => {
    renderTimeline()
    const dober = row('Mejiro Dober')
    expect(dober.querySelectorAll('.recommended-chip')).toHaveLength(1)
    expect(dober.querySelector('.recommended-chip')).toHaveTextContent('120 free')
    expect(dober.querySelector('.free-pulls-chip')).toBeNull()
  })

  it('keeps the pill for a window that is open: one still to come is plain words', () => {
    const day = 24 * 60 * 60 * 1000
    const at = (days: number) => new Date(Date.now() + days * day).toISOString()
    events = [
      banner(1, { umas: ['Rice Shower'], start_date: at(-5), end_date: at(10) }),
      banner(2, { umas: ['Mejiro Dober'], start_date: at(20), end_date: at(30), is_predicted: true }),
    ]
    renderTimeline()
    expect(row('Rice Shower').querySelector('.tl-countdown')).toHaveTextContent(/^Ends in \d+ Days$/)
    expect(row('Mejiro Dober').querySelector('.tl-countdown')).toBeNull()
    expect(row('Mejiro Dober')).toHaveTextContent(/In \d+ Days/)
    expect(row('Mejiro Dober')).toHaveTextContent('Estimated')
  })

  it("names the window's campaign and category over its dates, with no shelf for them", () => {
    events = [
      banner(1, {
        umas: ['Rice Shower'],
        banner_category: 'golden_week_revival',
        anniversary_event: { id: 4, name: '3rd Anniversary', event_type: 'anniversary', part_number: 2, accent_label: '' },
      } as unknown as Partial<BannerTimelineForViewing>),
    ]
    renderTimeline()
    const tags = rows()[0].querySelector<HTMLElement>('.tl-mini-tags')!
    expect(within(tags).getByRole('link', { name: '3rd Anniversary Part 2' })).toBeInTheDocument()
    expect(tags).toHaveTextContent('Golden Week')
    expect(rows()[0].querySelector('.tl-mini-foot')).toBeNull()
  })

  it('stages each banner by itself', () => {
    renderTimeline()
    fireEvent.click(within(row('Mejiro Dober')).getByRole('button', { name: 'Stage: Super Creek' }))
    expect(setStagedBanners).toHaveBeenCalledTimes(1)
    const [update] = setStagedBanners.mock.calls[0]
    const next = typeof update === 'function' ? update([]) : update
    expect(next).toHaveLength(1)
    expect(next[0].banner_support.id).toBe(2)
  })

  it('says so once a banner is staged', () => {
    staged = [{ tempId: 'a', banner_uma: catalogue()[0].banner_umas[0] }]
    renderTimeline()
    expect(within(row('Rice Shower')).getByRole('button', { name: 'Staged: Rice Shower' })).toBeDisabled()
    expect(within(row('Rice Shower')).getByRole('button', { name: 'Stage: Kitasan Black' })).toBeEnabled()
  })

  it('names an SR only when the search found the row by it', () => {
    events = [
      banner(1, {
        umas: ['Rice Shower'],
        cards: ['Kitasan Black'],
        cardExtras: {
          other_rate_ups: [
            { ...item<SupportCard>(61, 'Gold City'), rarity: 2, display: 'named' },
            { ...item<SupportCard>(62, 'Air Shakur'), rarity: 2, display: 'named' },
          ],
        } as Partial<BannerSupport>,
      }),
    ]
    renderTimeline()
    expect(row('Rice Shower')).not.toHaveTextContent('Gold City')
    fireEvent.change(screen.getByPlaceholderText('Search characters or events...'), { target: { value: 'gold city' } })
    expect(row('Rice Shower')).toHaveTextContent('SR Gold City')
    expect(row('Rice Shower')).not.toHaveTextContent('Air Shakur')
  })

  it('gives two banners in one window a line each, with their own dates and one arrow', () => {
    events = [
      banner(1, { umas: ['Rice Shower'], cards: ['Kitasan Black'] }),
      banner(3, { umas: ['Gold City'], start_date: '2099-01-01T22:00:00Z', end_date: '2099-01-20T21:59:59Z' }),
    ]
    renderTimeline()
    expect(rows()).toHaveLength(1)
    expect(rows()[0].querySelectorAll('.tl-mini-line')).toHaveLength(2)
    expect(rows()[0]).toHaveTextContent('2099/1/1 to 2099/1/20')
    expect(within(rows()[0]).getAllByRole('button', { name: /^Show more: / })).toHaveLength(1)
  })
})

describe('opening a row', () => {
  it('swaps it for the full card, and "Show less" folds it, the focus following', () => {
    renderTimeline()
    expand('Mejiro Dober')
    expect(rows()).toHaveLength(1)
    const showLess = screen.getByRole('button', { name: 'Show less' })
    expect(showLess).toHaveFocus()
    expect(screen.getAllByRole('button', { name: /Stage banner/i })).toHaveLength(2)

    fireEvent.click(showLess)
    expect(rows()).toHaveLength(2)
    expect(within(row('Mejiro Dober')).getByRole('button', { name: /^Show more: / })).toHaveFocus()
  })

  it('keeps the arrow on the card itself, above its strip, with room made for it', () => {
    events = [
      banner(1, {
        umas: ['Rice Shower'],
        anniversary_event: { id: 4, name: '3rd Anniversary', event_type: 'anniversary', part_number: 2, accent_label: '' },
      } as unknown as Partial<BannerTimelineForViewing>),
    ]
    renderTimeline()
    expand('Rice Shower')
    // The wrapper's own child: placed against the panel, a campaign strip would push it down.
    const showLess = screen.getByRole('button', { name: 'Show less' })
    expect(showLess).toHaveAttribute('aria-expanded', 'true')
    expect(showLess.parentElement).toHaveClass('tl-anchor', 'tl-mini-anchor')
    const rooms = [...document.querySelectorAll<HTMLElement>('[data-toggle-room]')]
    expect(rooms.map((part) => part.dataset.toggleRoom)).toEqual(['strip', 'head'])
    expect(rooms[0]).toContainElement(screen.getByRole('link', { name: 'Plan purchases' }))
  })

  it('leaves no trace of the arrow in the full view', () => {
    renderTimeline('/app/timeline', false)
    expect(document.querySelectorAll('[data-toggle-room], .tl-mini-toggle, .tl-mini-anchor')).toHaveLength(0)
  })

  it('opens the row a link names, and nothing else', () => {
    renderTimeline('/app/timeline?focus=banner-2')
    expect(rows()).toHaveLength(1)
    expect(row('Rice Shower')).toBeInTheDocument()
    const card = document.querySelector('.tl-card.outline-brand')
    expect(card).toHaveTextContent('Mejiro Dober')
    // The reader can still fold it.
    fireEvent.click(screen.getByRole('button', { name: 'Show less' }))
    expect(rows()).toHaveLength(2)
  })

  it('lands a Legend Race link on its bars, which only the full card has', () => {
    legendRaceEvents = [legendEvent(2)]
    renderTimeline('/app/timeline?focus=legend-70')
    expect(screen.getByRole('region', { name: 'Legend Race event: 16th Legend Race' }).className).toContain('outline-brand')
    expect(rows()).toHaveLength(1)
  })
})

describe('Admin view', () => {
  it('says on its row that an event is hidden from players', async () => {
    const { publishAdminTimelineEvents } = await import('../services/adminTimelineEvents')
    legendRaceEvents = [{ ...legendEvent(2), on_timeline: false }]
    const { unmount } = renderTimeline()
    expect(row('Mejiro Dober')).not.toHaveTextContent('16th Legend Race')
    unmount()

    act(() => publishAdminTimelineEvents({ hidden: [], setShown: vi.fn(), startFrom: vi.fn() }))
    try {
      renderTimeline()
      expect(row('Mejiro Dober')).toHaveTextContent('16th Legend Race')
      expect(row('Mejiro Dober')).toHaveTextContent('Hidden from players')
    } finally {
      act(() => publishAdminTimelineEvents(null))
    }
  })
})

describe('the other rows', () => {
  const storyEvent = {
    id: 9,
    kind: 'story_event',
    kind_label: 'Story Event',
    name: 'Leap into a New World!',
    image: 'leap.png',
    start_date: '2099-01-02T22:00:00Z',
    end_date: '2099-01-09T22:00:00Z',
    is_predicted: false,
    banner_timeline: 2,
    cards: [item<SupportCard>(90, 'Free Card')],
    umas: [],
    rewards: [],
  } as unknown as StoryEvent

  it("lists a banner's events under it by name, with what they give away", () => {
    storyEvents = [storyEvent]
    legendRaceEvents = [legendEvent(2)]
    renderTimeline()
    const dober = row('Mejiro Dober')
    expect(dober).toHaveTextContent('Leap into a New World!')
    expect(dober).toHaveTextContent('16th Legend Race')
    expect(within(dober).getByRole('link', { name: 'Free Card' })).toBeInTheDocument()
    expect(within(dober).getByRole('link', { name: 'Mejiro Palmer' })).toBeInTheDocument()
    expect(row('Rice Shower')).not.toHaveTextContent('Leap into a New World!')
  })

  it('gives a race its course on one line and its guide', () => {
    events = [race(1, { has_guide: true }), race(2)]
    renderTimeline()
    expect(row('Champions Meeting 1')).toHaveTextContent('Tokyo, Turf, Mile, 1600')
    expect(row('Champions Meeting 1')).toHaveTextContent('Estimated')
    expect(within(row('Champions Meeting 1')).getByRole('link', { name: 'PvP guide' })).toBeInTheDocument()
    expect(within(row('Champions Meeting 2')).queryByRole('link', { name: 'PvP guide' })).toBeNull()

    expand('Champions Meeting 1')
    expect(rows()).toHaveLength(1)
    fireEvent.click(screen.getByRole('button', { name: 'Show less' }))
    expect(rows()).toHaveLength(2)
  })

  it('draws a scenario as a row that opens and folds', () => {
    scenarios = [{
      id: 5, name: 'Grand Masters', image: null, banner_timeline: null,
      start_date: '2099-05-05T22:00:00Z', is_predicted: false, applied_offset_days: 0,
    } as Scenario]
    renderTimeline()
    const line = row('Grand Masters')
    expect(line).toHaveTextContent('2099/5/5')
    expect(line).not.toHaveTextContent(' to ')
    expand('Grand Masters')
    expect(rows()).toHaveLength(2)
    fireEvent.click(screen.getByRole('button', { name: 'Show less' }))
    expect(rows()).toHaveLength(3)
  })
})

describe('"Running now"', () => {
  const day = 24 * 60 * 60 * 1000
  const at = (days: number) => new Date(Date.now() + days * day).toISOString()
  const window = (id: number, uma: string, start: number, end: number) =>
    banner(id, { umas: [uma], cards: [`Card ${id}`], start_date: at(start), end_date: at(end) })

  const listed = () => [...document.querySelectorAll<HTMLElement>('[data-row-key]')]
  /** Each row as the list draws it: its heading, if any, and its place in the block. */
  const outline = () =>
    listed().map((element) => [element.querySelector('.tl-month')?.textContent ?? null, element.dataset.place ?? null])
  const monthOf = (days: number) =>
    new Date(at(days)).toLocaleDateString('en-US', { month: 'long', year: 'numeric' })

  beforeEach(() => {
    // Started in different months, so a month heading would cut the block.
    events = [
      window(1, 'Rice Shower', -45, 1),
      window(2, 'Mejiro Dober', -10, 5),
      race(3, { start_date: at(-2), end_date: at(2) }),
      window(4, 'Gold City', 0.01, 12),
      window(5, 'Air Shakur', 400, 410),
    ]
  })

  it('puts one heading over the rows that are on, and opens the month again after them', () => {
    renderTimeline()
    // Gold City opens in a few minutes: not running yet, so it is outside.
    expect(outline()).toEqual([
      ['Running now', 'first'],
      [null, 'middle'],
      [null, 'last'],
      [monthOf(0.01), null],
      [monthOf(400), null],
    ])
    // Still one child per row, and each keeps its pill.
    const [first] = listed()
    expect(new Set(listed().map((element) => element.parentElement))).toEqual(new Set([first.parentElement]))
    expect(first.querySelector('.tl-countdown')).toHaveTextContent(/^Ends /)
  })

  it('is on the compact view alone', () => {
    renderTimeline('/app/timeline', false)
    expect(screen.queryByText('Running now')).toBeNull()
    expect(document.querySelector('.tl-running, [data-row-key][data-place]')).toBeNull()
    expect(listed()[0].querySelector('.tl-month')).toHaveTextContent(monthOf(-45))
  })

  it('keeps an opened row in the block', () => {
    renderTimeline()
    expand('Mejiro Dober')
    expect(screen.getByRole('button', { name: 'Show less' })).toBeInTheDocument()
    expect(outline().slice(0, 3)).toEqual([['Running now', 'first'], [null, 'middle'], [null, 'last']])
  })

  it('keeps the heading right above the card a link lands on, for its scroll margin', () => {
    renderTimeline('/app/timeline?focus=banner-1')
    const heading = screen.getByRole('heading', { name: 'Running now' })
    expect(heading.nextElementSibling).toHaveClass('tl-anchor')
    expect(heading.nextElementSibling).toHaveTextContent('Rice Shower')
  })

  it('says nothing for one running row, or none', () => {
    events = [window(1, 'Rice Shower', -45, 1), window(5, 'Air Shakur', 400, 410)]
    const { unmount } = renderTimeline()
    expect(outline()).toEqual([[monthOf(-45), null], [monthOf(400), null]])
    unmount()

    events = [window(5, 'Air Shakur', 400, 410), window(6, 'Gold City', 401, 411)]
    renderTimeline()
    expect(screen.queryByText('Running now')).toBeNull()
  })

  it('groups what a search leaves', () => {
    renderTimeline()
    const search = screen.getByPlaceholderText('Search characters or events...')
    fireEvent.change(search, { target: { value: 'mejiro dober' } })
    expect(outline()).toEqual([[monthOf(-10), null]])
    fireEvent.change(search, { target: { value: 'card' } })
    expect(outline().slice(0, 3)).toEqual([['Running now', 'first'], [null, 'last'], [monthOf(0.01), null]])
  })

  it('starts a page that opens inside the block with the heading', () => {
    events = Array.from({ length: 33 }, (_, i) => window(i + 1, `Uma ${i + 1}`, -40 + i, 20))
    renderTimeline()
    fireEvent.click(screen.getByRole('button', { name: 'Use pages' }))
    expect(outline()[0]).toEqual(['Running now', 'first'])
    expect(outline()[29]).toEqual([null, 'last'])
    fireEvent.click(screen.getAllByRole('button', { name: 'Next' })[0])
    expect(outline()).toEqual([['Running now', 'first'], [null, 'middle'], [null, 'last']])
  })

  it('leaves the past list by month, a campaign that is still open included', () => {
    events = [window(1, 'Rice Shower', -45, -30), window(2, 'Mejiro Dober', -10, 5), window(3, 'Gold City', -9, 5)]
    campaigns = [4, 5].map((id) => ({
      id, name: `Campaign ${id}`, event_type: 'new_year', image: null, is_predicted: false,
      start_date: at(-5 + id / 10), main_start_date: null, end_date: at(5),
    }) as unknown as AnniversaryEvent)
    renderTimeline()
    expect(outline()).toEqual([['Running now', 'first'], [null, 'last']])
    fireEvent.click(screen.getByRole('button', { name: 'Show past events' }))
    expect(listed()).toHaveLength(3)
    expect(screen.queryByText('Running now')).toBeNull()
    expect(document.querySelector('.tl-running')).toBeNull()
  })
})
