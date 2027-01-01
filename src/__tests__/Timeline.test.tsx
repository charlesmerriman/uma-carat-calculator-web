import { render, screen, fireEvent, act, within, cleanup } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { AuthContext, type AuthContextType } from '../services/AuthContext'
import { TestQueryProvider } from '../test/TestQueryProvider'
import { DEFAULT_CONSTANTS } from '../constants/gameConstants'
import { TIMELINE_FOCUS_HIGHLIGHT } from '../components/timeline/timelineShared'
import { formatDate, formatTime, localZoneName } from '../utils/dateFormat'
import { FOCUS_TAILROOM } from '../hooks/useFocusScroll'
import { setMotionMode } from '../services/motionStore'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import type {
  AnniversaryEvent,
  BannerCategory,
  BannerTimeline,
  BannerTimelineForViewing,
  ChampionsMeeting,
  DailyLegendRaceRelease,
  LegendRace,
  LegendRaceEvent,
  Scenario,
  StoryEvent,
  SupportCard,
  TimelineEvent,
  Uma,
} from '../types'

/**
 * Timeline's infinite scroll is driven by an IntersectionObserver, which jsdom
 * doesn't implement. The component reads `typeof IntersectionObserver` once at
 * module scope to decide whether it can window the list at all, so the fake has
 * to exist *before* the module is imported — hence `vi.hoisted`, which runs
 * ahead of the hoisted ESM imports above.
 *
 * Crucially the fake fires each instance **at most once**, mirroring the real
 * API: an observer reports a *transition* into view, and stays silent while the
 * target remains there. So the only way this list keeps growing is if the
 * component tears its observer down and builds a new one after each append —
 * which is exactly the behaviour the effect's dependency list exists to produce,
 * and which a more permissive fake would let regress unnoticed.
 */
const { getActiveObserver, resetObservers } = vi.hoisted(() => {
  type FakeEntry = { isIntersecting: boolean }
  type FakeCallback = (entries: FakeEntry[]) => void
  type Instance = { callback: FakeCallback; disconnected: boolean; fired: boolean }

  const instances: Instance[] = []

  class FakeIntersectionObserver {
    root = null
    rootMargin = ''
    thresholds: number[] = []
    private instance: Instance

    constructor(callback: FakeCallback) {
      this.instance = { callback, disconnected: false, fired: false }
      instances.push(this.instance)
    }
    observe() {}
    unobserve() {}
    takeRecords() {
      return []
    }
    disconnect() {
      this.instance.disconnected = true
    }
  }

  globalThis.IntersectionObserver =
    FakeIntersectionObserver as unknown as typeof IntersectionObserver

  return {
    /** The newest observer that is still attached and hasn't already reported. */
    getActiveObserver: () =>
      [...instances].reverse().find((i) => !i.disconnected && !i.fired) ?? null,
    resetObservers: () => {
      instances.length = 0
    },
  }
})

vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }))

// ── Fixtures ──────────────────────────────────────────────────────────────────

const TOTAL_EVENTS = 25

/**
 * Banner windows with no featured umas or support cards. Each card still renders
 * its date header and both "No … in this window." panels, and that fallback
 * string is exactly one per card — which is what the card counting below uses.
 * Dates are in 2099 so every event survives the default current/future filter.
 */
const BASE_EVENTS: BannerTimelineForViewing[] = Array.from(
  { length: TOTAL_EVENTS },
  (_, i) => {
    const day = String(i + 1).padStart(2, '0')
    return {
      id: i + 1,
      name: `Window ${day}`,
      banner_category: 'standard',
      event_type: 'banner_timeline',
      start_date: `2099-01-${day}T22:00:00Z`,
      end_date: `2099-02-${day}T21:59:59Z`,
      is_predicted: false,
      jp_start_date: null,
      jp_end_date: null,
      global_start_date: `2099-01-${day}T22:00:00Z`,
      global_end_date: `2099-02-${day}T21:59:59Z`,
      // Confirmed rows carry no schedule correction, and these are diagnostic
      // only — the dates above are already complete.
      schedule_offset_days: 0,
      applied_offset_days: 0,
      offset_relative_to: null,
      offset_reference_point: 'end',
      offset_own_point: 'end',
      offset_relative_days: 0,
      rule_offset_days: null,
      rule_met: null,
      image: null,
      banner_umas: [],
      banner_supports: [], anniversary_event: null,
 banner_step_ups: [],
    }
  },
)

/**
 * What the mocked context serves. Reassignable so a test can swap in a smaller,
 * purpose-built dataset — the mock factory below reads this at render time, not
 * at module load, so a reassignment before `render` takes effect. Restored in
 * an afterEach so it can't leak between suites.
 */
let events: TimelineEvent[] = BASE_EVENTS

/** A Champions Meeting, for asserting what the category filter does to races. */
function raceEvent(id: number, day: string): ChampionsMeeting {
  return {
    id,
    name: `Champions Meeting ${id}`,
    event_type: 'champions_meeting',
    cm_number: id,
    start_date: `2099-03-${day}T22:00:00Z`,
    end_date: `2099-04-${day}T21:59:59Z`,
    is_predicted: false,
    jp_start_date: null,
    jp_end_date: null,
    global_start_date: null,
    global_end_date: null,
    schedule_offset_days: 0,
    applied_offset_days: 0,
    image: null,
    track: 'Tokyo',
    surface_type: 'Turf',
    distance: 'Mile',
    length: '1600m',
    track_condition: 'Firm',
    season: 'Spring',
    weather: 'Sunny',
    direction: 'Left',
  } as ChampionsMeeting
}

/** A banner window built off the base fixture, with only the dates that matter. */
function windowAt(
  id: number,
  start: string,
  end: string,
): BannerTimelineForViewing {
  return {
    ...BASE_EVENTS[0],
    id,
    name: `Window ${id}`,
    start_date: start,
    end_date: end,
    global_start_date: start,
    global_end_date: end,
  }
}

/**
 * The API omits `banner_timeline` from banners nested inside a timeline, but
 * the shared BannerUma/BannerSupport type still declares it. This stands in for
 * it so the fixtures below type-check without a cast.
 */
const NESTED_TIMELINE: BannerTimeline = {
  id: 0,
  name: 'nested',
  banner_category: 'standard',
  start_date: '2099-03-01T22:00:00Z',
  end_date: '2099-03-08T21:59:59Z',
  is_predicted: false,
  jp_start_date: null,
  jp_end_date: null,
  global_start_date: null,
  global_end_date: null,
  schedule_offset_days: 0,
  applied_offset_days: 0,
  image: '',
}

function card<T extends Uma | SupportCard>(id: number, name: string): T {
  return {
    id,
    name,
    image: `${name}.png`,
    admin_comments: '',
    recommendation: '',
    purpose: '',
    first_jp_date: null,
  } as T
}

/**
 * A window of the given category, carrying the named umas and support cards.
 *
 * Dates derive from the id so two calls produce two separate cards. Grouping
 * keys on an identical start date, and a helper that silently folded every
 * fixture into one card would make the filter tests below meaningless.
 */
function categorised(
  id: number,
  category: BannerCategory,
  umas: string[],
  supports: string[] = [],
): BannerTimelineForViewing {
  const day = String(id).padStart(2, '0')
  const base = windowAt(id, `2099-03-${day}T22:00:00Z`, `2099-04-${day}T21:59:59Z`)
  return {
    ...base,
    banner_category: category,
    banner_umas: umas.length
      ? [
          {
            id,
            banner_timeline: NESTED_TIMELINE,
            name: `Uma banner ${id}`,
            admin_comments: '',
            umas: umas.map((n, i) => card<Uma>(i + 1, n)),
            free_pulls: 0,
            is_recommended: false,
          },
        ]
      : [],
    banner_supports: supports.length
      ? [
          {
            id,
            banner_timeline: NESTED_TIMELINE,
            name: `Support banner ${id}`,
            admin_comments: '',
            support_cards: supports.map((n, i) => card<SupportCard>(i + 1, n)),
            free_pulls: 0,
            is_recommended: false,
          },
        ]
      : [],
  }
}

/**
 * Marker sources, reassignable for the same reason `events` is.
 *
 * Empty by default on purpose: most suites here are about banner windows, and a
 * marker card would change the card counts they assert on. The filter suite
 * swaps them in.
 */
let scenarios: Scenario[] = []
let campaigns: AnniversaryEvent[] = []
let legendRaces: DailyLegendRaceRelease[] = []
let storyEvents: StoryEvent[] = []
let optionalStoryEvents: StoryEvent[] = []
let legendRaceEvents: LegendRaceEvent[] = []

/** A dated scenario, which is all a marker needs from one. */
function scenario(id: number, name: string): Scenario {
  return {
    id,
    name,
    image: null,
    banner_timeline: null,
    start_date: `2099-05-${String(id).padStart(2, '0')}T22:00:00Z`,
    is_predicted: false,
    applied_offset_days: 0,
  } as Scenario
}

/**
 * A dated campaign. `event_type` matters: buildTimelineMarkers drops
 * `"campaign"` rows outright, so the default here is `"anniversary"` and the
 * catch-all kind is passed explicitly by the test that checks it stays out.
 */
function campaign(
  id: number,
  name: string,
  eventType: AnniversaryEvent['event_type'] = 'anniversary',
): AnniversaryEvent {
  const day = String(id).padStart(2, '0')
  const start = `2099-06-${day}T22:00:00Z`
  return {
    id,
    name,
    event_type: eventType,
    jp_cutoff_date: null,
    image: null,
    accent_label: '',
    start_date: start,
    // No separate run-up part here, which is what the backend resolves for a
    // campaign whose Part 1 IS the event.
    main_start_date: start,
    end_date: `2099-07-${day}T21:59:59Z`,
    is_predicted: false,
    applied_offset_days: 0,
    products: [],
    banner_parts: [],
  }
}

vi.mock('../services/CalculatorContext', () => ({
  // The race cards' "taking part" switch reads this; null keeps it hidden,
  // which is all these filter and deep-link tests need.
  useCalculatorDataSafe: () => null,
  useCalculatorData: () => ({
    organizedTimelineData: events,
    userPlannedBannerData: [],
    umaBannerData: [],
    supportBannerData: [],
    stagedBanners: [],
    setStagedBanners: vi.fn(),
    scenarioData: scenarios,
    anniversaryEventData: campaigns,
    dailyLegendRaceData: legendRaces,
    storyEventData: storyEvents,
    optionalStoryEventData: optionalStoryEvents,
    legendRaceEventData: legendRaceEvents,
    // The rates in the "Also on rate-up" row.
    calculationConstants: DEFAULT_CONSTANTS,
  }),
}))

// Imported after the mocks above are registered.
const { Timeline } = await import('../components/timeline/Timeline')

/**
 * Timeline reads its deep-link target from the query string (see
 * utils/timelineFocus), so every render needs a router context. `initialEntries`
 * defaults to "/" — no focus — which is what all the pre-existing tests assume.
 */
function renderTimeline(initialUrl = '/app/timeline') {
  return render(
    <MemoryRouter initialEntries={[initialUrl]}>
      <Timeline />
    </MemoryRouter>,
    // A race card asks for the player's runs, through the query client.
    { wrapper: TestQueryProvider }
  )
}

const FILTER_KEY = 'uma-planner-timeline-filter'

/** The bar's Filter button; its menu stays open while boxes are ticked. */
const filterButton = () => screen.queryByRole('button', { name: /^filter events/i })

function openFilter(): void {
  const button = filterButton()
  expect(button, 'no Filter button').not.toBeNull()
  if (button!.getAttribute('aria-expanded') !== 'true') fireEvent.click(button!)
}

/** A box in the open menu, by its label. */
const box = (name: string) => screen.getByRole('checkbox', { name }) as HTMLInputElement
const boxLabels = () => screen.getAllByRole('checkbox').map((input) => input.closest('label')!.textContent)

function tick(...names: string[]): void {
  openFilter()
  for (const name of names) fireEvent.click(box(name))
}

/** Clear every kind, then tick these: what the old one-of-many dropdown did. */
function showJust(...names: string[]): void {
  openFilter()
  for (const button of screen.getAllByRole('button', { name: /: None$/ })) fireEvent.click(button)
  tick(...names)
}

/** One per rendered event card. */
function cardCount(): number {
  return screen.getAllByText('No Umamusume Banner').length
}

/**
 * Drive the newest live observer as though the sentinel scrolled into view.
 * Fails if there isn't one — a stalled list is a failure, not a no-op.
 */
function scrollToSentinel(): void {
  const observer = getActiveObserver()
  expect(observer, 'no live observer — the list stalled').not.toBeNull()
  observer!.fired = true
  act(() => {
    observer!.callback([{ isIntersecting: true }])
  })
}

beforeEach(() => {
  localStorage.clear()
  // The paged view persists its page here; without this a test that pages
  // forward leaks its position into every test that renders afterwards.
  sessionStorage.clear()
  resetObservers()
})

afterEach(() => {
  events = BASE_EVENTS
  scenarios = []
  campaigns = []
  legendRaces = []
  storyEvents = []
  optionalStoryEvents = []
  legendRaceEvents = []
})

describe('Timeline infinite scroll', () => {
  it('starts with one chunk and appends another each time the sentinel appears', () => {
    renderTimeline()

    expect(cardCount()).toBe(10)
    expect(screen.getByText('Loading more events...')).toBeInTheDocument()

    scrollToSentinel()
    expect(cardCount()).toBe(20)

    scrollToSentinel()
    expect(cardCount()).toBe(TOTAL_EVENTS)
  })

  it('stops at the full list and says so instead of spinning forever', () => {
    renderTimeline()

    scrollToSentinel()
    scrollToSentinel()

    expect(cardCount()).toBe(TOTAL_EVENTS)
    expect(screen.queryByText('Loading more events...')).not.toBeInTheDocument()
    expect(screen.getByText(`That's all ${TOTAL_EVENTS} events.`)).toBeInTheDocument()
    // Nothing left to watch for, so no observer should still be attached.
    expect(getActiveObserver()).toBeNull()
  })

  it('reaches every event, which paging alone could not do in one view', () => {
    renderTimeline()
    for (let i = 0; i < TOTAL_EVENTS; i++) {
      if (cardCount() >= TOTAL_EVENTS) break
      scrollToSentinel()
    }
    // Both ends of the list on screen at once.
    expect(screen.getByText(/2099\/1\/1 through/)).toBeInTheDocument()
    expect(screen.getByText(/2099\/1\/25 through/)).toBeInTheDocument()
  })

  it('restarts the reveal window when the search filter changes', () => {
    renderTimeline()
    scrollToSentinel()
    expect(cardCount()).toBe(20)

    fireEvent.change(screen.getByPlaceholderText('Search characters or events...'), {
      target: { value: 'Window 07' },
    })

    // Narrowed to a single match — the stale count must not survive.
    expect(cardCount()).toBe(1)
    expect(screen.getByText(/2099\/1\/7 through/)).toBeInTheDocument()
  })
})

describe('the Timeline opens from today', () => {
  const coming = () => [...document.querySelectorAll<HTMLElement>('[data-arrives]')]
  const cards = () => coming().filter((one) => one.dataset.arrives === 'card')
  beforeEach(() => act(() => setMotionMode('normal')))
  afterEach(() => act(() => setMotionMode('none')))

  it('brings in the first line and the first screen, one card after another', () => {
    renderTimeline()
    expect(coming()[0]).toHaveClass('tl-month-rule')
    expect(cards()).toHaveLength(8)
    expect(cards().map((card) => card.style.animationDelay).slice(0, 3)).toEqual(['0ms', '40ms', '80ms'])
  })

  it('takes each mark off as it lands', () => {
    renderTimeline()
    for (const one of coming()) fireEvent.animationEnd(one)
    expect(coming()).toHaveLength(0)
    expect(document.querySelectorAll('.tl-anchor[style*="delay"]')).toHaveLength(0)
  })

  it('leaves the rows that load further down alone', () => {
    renderTimeline()
    for (const one of coming()) fireEvent.animationEnd(one)
    scrollToSentinel()
    expect(cardCount()).toBe(20)
    expect(coming()).toHaveLength(0)
  })

  it('moves nothing on a deep link or under None', () => {
    renderTimeline('/app/timeline?focus=banner-10')
    expect(coming()).toHaveLength(0)
    cleanup()
    act(() => setMotionMode('none'))
    renderTimeline()
    expect(coming()).toHaveLength(0)
  })
})

describe('Timeline view mode', () => {
  it('defaults to infinite scroll and offers a switch to pages', () => {
    renderTimeline()

    // The count interleaves an element, so assert on full text content rather
    // than a text-node match.
    expect(screen.getByText(/Showing/)).toHaveTextContent(`Showing 10 of ${TOTAL_EVENTS}`)
    expect(screen.getByRole('button', { name: /use pages/i })).toBeInTheDocument()
    // Paged controls are absent in this mode.
    expect(screen.queryByRole('button', { name: /next/i })).not.toBeInTheDocument()
  })

  it('switches to the original paged view and persists the choice', () => {
    renderTimeline()

    fireEvent.click(screen.getByRole('button', { name: /use pages/i }))

    expect(cardCount()).toBe(10)
    // Paged mode shows the Previous/Next controls, top and bottom.
    expect(screen.getAllByRole('button', { name: /next/i }).length).toBeGreaterThan(0)
    expect(screen.queryByText('Loading more events...')).not.toBeInTheDocument()
    expect(localStorage.getItem('uma-planner-timeline-view')).toBe('paged')
  })

  it('honours a stored paged preference on mount', () => {
    localStorage.setItem('uma-planner-timeline-view', 'paged')
    renderTimeline()

    expect(screen.getByRole('button', { name: /use infinite scroll/i })).toBeInTheDocument()
    expect(cardCount()).toBe(10)
  })

  it('pages through the list, reaching the last event on the final page', () => {
    localStorage.setItem('uma-planner-timeline-view', 'paged')
    renderTimeline()

    // 25 events / 10 per page = 3 pages.
    const next = screen.getAllByRole('button', { name: /next/i })[0]
    fireEvent.click(next)
    fireEvent.click(next)

    expect(cardCount()).toBe(5)
    expect(screen.getByText(/2099\/1\/25 through/)).toBeInTheDocument()
  })
})

// Navigating to the calculator unmounts this route entirely, so "keeping your
// place" is really "surviving an unmount" — which is what unmount/re-render
// stands in for here.
describe('Timeline paged position', () => {
  beforeEach(() => {
    localStorage.setItem('uma-planner-timeline-view', 'paged')
  })

  /** The indicator renders twice (above and below the list); both read the same. */
  function pageIndicator(): HTMLElement {
    return screen.getAllByText(/Page/)[0]
  }

  it('returns to the page the user left, not page 1', () => {
    const view = renderTimeline()

    fireEvent.click(screen.getAllByRole('button', { name: /next/i })[0])
    expect(pageIndicator()).toHaveTextContent('Page 2 of 3')

    view.unmount()
    renderTimeline()

    expect(pageIndicator()).toHaveTextContent('Page 2 of 3')
    // Page 2 of 25 events is windows 11-20.
    expect(screen.getByText(/2099\/1\/11 through/)).toBeInTheDocument()
    expect(screen.queryByText(/2099\/1\/1 through/)).not.toBeInTheDocument()
  })

  it('clamps a stored page that now exceeds the list instead of rendering empty', () => {
    // As if the user left from a longer list — 25 events only reach page 3.
    sessionStorage.setItem('uma-planner-timeline-page', '9')
    renderTimeline()

    expect(pageIndicator()).toHaveTextContent('Page 3 of 3')
    expect(cardCount()).toBe(5)
  })

  it('ignores a corrupt stored page', () => {
    sessionStorage.setItem('uma-planner-timeline-page', 'not-a-page')
    renderTimeline()

    expect(pageIndicator()).toHaveTextContent('Page 1 of 3')
  })

  it('drops the stored position when the filter changes, so it cannot be restored stale', () => {
    renderTimeline()
    fireEvent.click(screen.getAllByRole('button', { name: /next/i })[0])

    fireEvent.change(screen.getByPlaceholderText('Search characters or events...'), {
      target: { value: 'Window 0' },
    })

    expect(sessionStorage.getItem('uma-planner-timeline-page')).toBe('1')
  })
})

/**
 * Narrowing the list restarts it; widening it holds the reader's place.
 *
 * The search box and the category filter share one rule — see
 * `handleSearchChange` / `handleFilterChange` in Timeline.tsx. These assert the
 * widening half, which is the new behaviour; the narrowing half is covered by
 * 'restarts the reveal window when the search filter changes' above.
 */
describe('Timeline keeps its place when a filter is lifted', () => {
  /**
   * Fake a scroll position, because jsdom lays nothing out and reports every
   * rect as zero — which is why the measurement is inert under test by default
   * and none of the pre-existing cases changed behaviour.
   *
   * Cards before `index` are pushed above the fold with a negative `bottom`, so
   * the measurement skips them; `index` itself is put `offsetPx` down the
   * screen. The controls band keeps jsdom's all-zero rect, and that is the
   * floor the measurement compares against, so any positive `bottom` counts as
   * visible.
   */
  function scrollListTo(index: number, offsetPx = 120): void {
    const list = document.querySelector('.page-container')
    expect(list, 'no list container to measure').not.toBeNull()
    const cards = Array.from(list!.children).slice(0, cardCount())
    expect(cards.length, 'fewer cards rendered than the scroll target').toBeGreaterThan(index)

    cards.forEach((card, i) => {
      const top = i < index ? -600 : offsetPx + (i - index) * 700
      vi.spyOn(card, 'getBoundingClientRect').mockReturnValue({
        top,
        bottom: top + 600,
      } as DOMRect)
    })
  }

  function search(): HTMLElement {
    return screen.getByPlaceholderText('Search characters or events...')
  }

  afterEach(() => {
    vi.restoreAllMocks()
  })

  // 'Window 1' matches Windows 10-19 — rows 9 to 18 of the full list — so the
  // third result is row 12, comfortably past the ten-row chunk a plain reset
  // would leave on screen. That is what makes the assertion below decisive
  // rather than a coincidence of the fixture's length.
  it('reveals past the row you were on when the search is cleared', () => {
    renderTimeline()
    fireEvent.change(search(), { target: { value: 'Window 1' } })
    expect(cardCount()).toBe(10)

    scrollListTo(3) // Window 13, row 12 of the unfiltered list
    fireEvent.change(search(), { target: { value: '' } })

    // A reset to the first chunk could not show row 12 at all.
    expect(screen.getByText(/2099\/1\/13 through/)).toBeInTheDocument()
    expect(cardCount()).toBe(TOTAL_EVENTS)
  })

  it('does not draw the arrival ring on a row the reader never clicked', () => {
    renderTimeline()
    fireEvent.change(search(), { target: { value: 'Window 1' } })
    scrollListTo(3)
    fireEvent.change(search(), { target: { value: '' } })

    // The ring means "this is the card you followed a link to". Clearing a
    // search is not an arrival, and the row is being held exactly where it
    // already was — a ring would be the only thing that visibly happened.
    expect(
      document.querySelectorAll(`.${TIMELINE_FOCUS_HIGHLIGHT.split(' ').join('.')}`)
    ).toHaveLength(0)
  })

  it('lands on the page holding that row, not page 1', () => {
    renderTimeline()
    fireEvent.click(screen.getByRole('button', { name: /use pages/i }))
    fireEvent.change(search(), { target: { value: 'Window 1' } })

    scrollListTo(3) // row 12 -> page 2
    fireEvent.change(search(), { target: { value: '' } })

    expect(screen.getAllByText(/Page/)[0]).toHaveTextContent('Page 2 of 3')
    expect(screen.getByText(/2099\/1\/13 through/)).toBeInTheDocument()
  })

  it('holds the row when a box is ticked back on', () => {
    // Every fifth window a rerun, so the filter is offered at all and the
    // matches are scattered through the full list rather than bunched at one
    // end: Windows 05, 10, 15, 20 and 25, at rows 4, 9, 14, 19 and 24.
    events = BASE_EVENTS.map((event, i) =>
      i % 5 === 4 ? { ...event, banner_category: 'rerun' as BannerCategory } : event
    )
    renderTimeline()

    showJust('Rerun')
    expect(cardCount()).toBe(5)

    scrollListTo(3) // Window 20, row 19 of the unfiltered list
    tick('Standard')

    expect(screen.getByText(/2099\/1\/20 through/)).toBeInTheDocument()
    expect(cardCount()).toBe(TOTAL_EVENTS)
  })

  it('offers Reset filters only while something is set, and clears the search and the filter together', () => {
    events = BASE_EVENTS.map((event, i) =>
      i % 5 === 4 ? { ...event, banner_category: 'rerun' as BannerCategory } : event
    )
    renderTimeline()
    const reset = () => screen.queryByRole('button', { name: 'Reset filters' })
    expect(reset()).toBeNull()

    showJust('Rerun')
    fireEvent.change(search(), { target: { value: 'Window 1' } })
    expect(cardCount()).toBe(2) // Windows 10 and 15
    expect(reset()).not.toBeNull()

    fireEvent.click(reset()!)
    expect((search() as HTMLInputElement).value).toBe('')
    openFilter()
    expect(box('Standard').checked).toBe(true)
    expect(sessionStorage.getItem(FILTER_KEY)).toBeNull()
    expect(reset()).toBeNull()
  })

  it('holds the row when Reset filters widens the list, like clearing either control', () => {
    renderTimeline()
    fireEvent.change(search(), { target: { value: 'Window 1' } })

    scrollListTo(3) // Window 13, row 12 of the unfiltered list
    fireEvent.click(screen.getByRole('button', { name: 'Reset filters' }))

    expect(screen.getByText(/2099\/1\/13 through/)).toBeInTheDocument()
    expect(cardCount()).toBe(TOTAL_EVENTS)
  })

  it('still restarts the list when a filter is tightened rather than lifted', () => {
    renderTimeline()
    fireEvent.change(search(), { target: { value: 'Window 1' } })
    scrollListTo(3)

    // Narrowing from one query to a stricter one. The reader is asking a new
    // question, so their old place is not worth keeping — and the measurement
    // must not run just because the DOM would answer it.
    fireEvent.change(search(), { target: { value: 'Window 13' } })

    expect(cardCount()).toBe(1)
    expect(screen.getByText(/2099\/1\/13 through/)).toBeInTheDocument()
  })
})

describe('Timeline date formatting', () => {
  it('renders banner windows as YYYY/M/D', () => {
    renderTimeline()
    // 2099-01-01T22:00:00Z through 2099-02-01T21:59:59Z, as local calendar days.
    const start = new Date('2099-01-01T22:00:00Z')
    const end = new Date('2099-02-01T21:59:59Z')
    const expected = `${start.getFullYear()}/${start.getMonth() + 1}/${start.getDate()} through ${end.getFullYear()}/${end.getMonth() + 1}/${end.getDate()}`

    expect(screen.getByText(expected)).toBeInTheDocument()
  })

  it("adds the viewer's times and names the zone once", () => {
    renderTimeline()
    const start = '2099-01-01T22:00:00Z'
    const end = '2099-02-01T21:59:59Z'
    // Found by its dates alone: the times and the zone are child spans, so the
    // line's own text is unchanged (see DateTimeRange).
    const line = screen.getByText(`${formatDate(start)} through ${formatDate(end)}`)

    expect(line.textContent).toContain(`${formatTime(start)} through`)
    expect(line.textContent).toContain(`${formatTime(end)} (${localZoneName(start)})`)
    expect(line.textContent?.match(/\(/g)).toHaveLength(1)
  })
})

/**
 * The grouping rule itself is covered in timelineShared.test.ts. What matters
 * here is that the list actually renders a group as ONE card — the counts, the
 * paging and the "showing X of Y" indicator all measure rows, not raw events.
 */
describe('Timeline concurrent banners', () => {
  /** One per rendered card — the date header appears exactly once per card. */
  function headerCount(): number {
    return screen.getAllByText(/ through /).length
  }

  it('renders two banners opening at the same moment as a single card', () => {
    events = [
      windowAt(1, '2099-03-01T22:00:00Z', '2099-03-08T21:59:59Z'),
      windowAt(2, '2099-03-01T22:00:00Z', '2099-03-08T21:59:59Z'),
    ]
    renderTimeline()

    expect(headerCount()).toBe(1)
    // Both banners still render their own panels and their own add buttons
    // inside that one card — they are separate gacha pools.
    expect(cardCount()).toBe(2)
    expect(screen.getByText(/Showing/)).toHaveTextContent('Showing 1 of 1')
  })

  it('shows the union window, and flags the banner that runs longer', () => {
    // The real 2025 Golden Week shape: the revival outlasts the standard banner
    // it opened alongside.
    events = [
      windowAt(1, '2099-03-01T22:00:00Z', '2099-03-08T21:59:59Z'),
      windowAt(2, '2099-03-01T22:00:00Z', '2099-03-17T21:59:59Z'),
    ]
    renderTimeline()

    const start = new Date('2099-03-01T22:00:00Z')
    const unionEnd = new Date('2099-03-17T21:59:59Z')
    const shortEnd = new Date('2099-03-08T21:59:59Z')
    const fmt = (d: Date) => `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()}`

    // Header covers the whole window...
    expect(
      screen.getByText(`${fmt(start)} through ${fmt(unionEnd)}`),
    ).toBeInTheDocument()
    // ...and the shorter banner says when it actually stops, so the header
    // can't imply you have until the 17th to pull on it.
    expect(
      screen.getByText(`This banner ends ${fmt(shortEnd)}`),
    ).toBeInTheDocument()
  })

  it('says nothing extra when both banners share an end date', () => {
    events = [
      windowAt(1, '2099-03-01T22:00:00Z', '2099-03-08T21:59:59Z'),
      windowAt(2, '2099-03-01T22:00:00Z', '2099-03-08T21:59:59Z'),
    ]
    renderTimeline()

    expect(screen.queryByText(/This banner ends/)).not.toBeInTheDocument()
  })

  it('draws a staggered release as one ordinary card, each side with its own dates', () => {
    // One JP window that global opened in two steps: the uma banner first, the
    // support banner three days later. Two rows in the data, one release.
    const jp = { jp_start_date: '2023-01-10T22:00:00Z', jp_end_date: '2023-01-20T21:59:59Z' }
    const umaHalf = { ...categorised(1, 'standard', ['Hokko Tarumae']), ...jp }
    const supportHalf = {
      ...categorised(2, 'standard', [], ['Agnes Tachyon', 'Tokai Teio']),
      ...jp,
      start_date: '2099-03-04T22:00:00Z',
      end_date: umaHalf.end_date,
    }
    events = [umaHalf, supportHalf]
    renderTimeline()

    const fmt = (iso: string) => {
      const d = new Date(iso)
      return `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()}`
    }

    expect(screen.getByText(/Showing/)).toHaveTextContent('Showing 1 of 1')
    // One section: one of each panel, and neither empty state.
    expect(screen.getAllByText('Featured Umamusume')).toHaveLength(1)
    expect(screen.getAllByText('Featured Support Cards')).toHaveLength(1)
    expect(screen.queryByText('No Support Banner')).not.toBeInTheDocument()
    expect(screen.queryByText('No Umamusume Banner')).not.toBeInTheDocument()
    expect(screen.getByAltText('Hokko Tarumae')).toBeInTheDocument()
    expect(screen.getByAltText('Tokai Teio')).toBeInTheDocument()
    // The header states the span of both, then how the late side differs. The
    // uma side opens with the card, so it gets no note. The note sits in the
    // header rather than a panel: a line inside a panel makes the art row taller.
    expect(
      screen.getByText(`${fmt(umaHalf.start_date)} through ${fmt(umaHalf.end_date)}`),
    ).toBeInTheDocument()
    const note = screen.getByText(`Support Banner starts ${fmt(supportHalf.start_date)}`)
    expect(note.closest('section')).toBeNull()
    expect(screen.queryByText(/Umamusume Banner starts/)).not.toBeInTheDocument()
    expect(screen.queryByText(/This banner/)).not.toBeInTheDocument()
  })

  it('never groups across the past/future boundary', () => {
    // Same start date, but one has already ended. Grouping runs after the
    // filter, so the ended banner must not be dragged into the current view.
    const past = windowAt(1, '2099-03-01T22:00:00Z', '2000-01-01T00:00:00Z')
    const future = windowAt(2, '2099-03-01T22:00:00Z', '2099-03-08T21:59:59Z')
    events = [past, future]
    renderTimeline()

    expect(headerCount()).toBe(1)
    expect(cardCount()).toBe(1)
  })
})

/**
 * Category drives the chrome, count drives the layout.
 *
 * One caveat these tests can't get around: the defects here are CSS effects, and
 * jsdom applies no stylesheets. Every tile is in the DOM either way, so
 * asserting on rendered names would have passed before each fix too. What the
 * band assertions below can check structurally is the ONE-LINE guarantee — a
 * band's tiles are all direct children of a single row, so counting them
 * proves there is no second row to wrap onto. The widths themselves were
 * checked visually at 420 / 1150 / 1280 / 1600.
 *
 * WHICH layout a part has is a fact these tests can read: the component writes
 * it as an attribute (`data-layout` on a panel, `data-shape` on a section's
 * row) and `src/timeline.css` turns it into geometry. What that geometry must
 * never do (clip a panel, pin its rows, change a band at a breakpoint) is
 * guarded where it now lives, in timelineCss.test.ts.
 */
describe('Timeline banner categories', () => {
  /** The grid a named card's tile sits in — compact column layout only. */
  function gridFor(name: string): HTMLElement {
    const grid = screen.getByAltText(name).closest('.tl-grid')
    expect(grid, `no grid around ${name}`).not.toBeNull()
    return grid as HTMLElement
  }

  /**
   * The one-line band a named card sits in, as its scroller and its row.
   *
   * `row.children` is the assertion that matters: a band puts every tile on one
   * flex row, so the child count IS the line length. If the layout ever wraps
   * again, tiles land on a second row and the count stops matching.
   */
  function bandFor(name: string): { scroller: HTMLElement; row: HTMLElement } {
    const scroller = screen.getByAltText(name).closest('.tl-band')
    expect(scroller, `no band scroller around ${name}`).not.toBeNull()
    const row = (scroller as HTMLElement).firstElementChild as HTMLElement
    expect(row).toHaveClass('tl-band-row')
    // A band must never be the two-across grid again — that is what let it wrap.
    expect(row).not.toHaveClass('tl-grid')
    expect(scroller!.closest('.tl-panel')).toHaveAttribute('data-layout', 'band')
    return { scroller: scroller as HTMLElement, row }
  }

  const REVIVAL_UMAS = [
    'Oguri Cap (Christmas)',
    'Gold Ship (Summer)',
    "Gold Ship (Project L'Arc)",
    'Mejiro McQueen (Summer)',
    'Tamamo Cross (Festival)',
    'Curren Chan (Wedding)',
    'Seiun Sky (Ballroom)',
    'Hishi Miracle',
    'Biwa Hayahide (Christmas)',
    'Biwa Hayahide (Mecha)',
    'Nakayama Festa',
  ]

  it('marks a Golden Week revival and leaves a standard banner unmarked', () => {
    events = [
      categorised(1, 'golden_week_revival', ['Oguri Cap (Christmas)']),
      categorised(2, 'standard', ['Yukino Bijin'], ['Smart Falcon']),
    ]
    renderTimeline()

    // Queried by class rather than text: the category filter's dropdown carries
    // the same words in an <option>, and this assertion is about the chip.
    // Exactly one — a badge on every card would be noise, not signal.
    const chips = document.querySelectorAll('.category-chip')
    expect(chips).toHaveLength(1)
    expect(chips[0]).toHaveTextContent('Golden Week')
  })

  it('opens a revival into one row of tiles, with no cap and no clip', () => {
    events = [categorised(1, 'golden_week_revival', REVIVAL_UMAS)]
    renderTimeline()

    const { scroller, row } = bandFor('Hishi Miracle')
    // Eleven umas, eleven tiles, one row — at every width, not just xl.
    expect(row.children).toHaveLength(REVIVAL_UMAS.length)
    // A line too long to fit scrolls inside its own container, which is what
    // keeps it off the page's horizontal scrollbar.
    expect(scroller).toHaveClass('tl-band')
    // The three declarations that used to hide nine of them (a row cap, a
    // clip and size containment) can no longer be typed onto this element:
    // its layout is `.tl-band` in timeline.css, and timelineCss.test.ts fails
    // if any of the three appears there. Nothing here carries a utility
    // that could bring one back either.
    expect(row.className).toBe('tl-band-row')
    expect(scroller.className).toBe('tl-band')
  })

  it('drops the empty art and support columns a revival would leave behind', () => {
    // Every revival we hold has no art and no support cards, so the ordinary
    // three-column section would spend two thirds of a full-width row on
    // placeholders.
    events = [categorised(1, 'golden_week_revival', REVIVAL_UMAS)]
    renderTimeline()

    expect(screen.queryByText('Banner art coming soon')).not.toBeInTheDocument()
    expect(
      screen.queryByText('No Support Banner'),
    ).not.toBeInTheDocument()
  })

  it('still shows a revival its support cards if the data ever grows them', () => {
    // Category picks the shape; the data decides what goes in it.
    events = [
      categorised(1, 'golden_week_revival', ['Oguri Cap (Christmas)'], ['Kitasan Black']),
    ]
    renderTimeline()

    expect(screen.getByAltText('Kitasan Black')).toBeInTheDocument()
  })

  it('labels a rerun without changing its layout', () => {
    events = [categorised(1, 'rerun', ['Gentildonna'], ['Kitasan Black'])]
    renderTimeline()

    expect(screen.getByText('Rerun')).toBeInTheDocument()
    // Still the ordinary three-column section, art placeholder included.
    expect(screen.getByText('Banner art coming soon')).toBeInTheDocument()
    expect(gridFor('Gentildonna').closest('.tl-panel')).toHaveAttribute('data-layout', 'column')
    expect(gridFor('Gentildonna').closest('.tl-row')).toHaveAttribute('data-shape', 'three')
  })

  it('degrades a race-prep batch that has no uma at all', () => {
    // Two of the sheet's 32 race-prep rows carry no uma — the first ever, and
    // an unfilled placeholder. The uma panel must stay and say so.
    events = [
      categorised(1, 'race_prep_support', [], ['Kitasan Black', 'Super Creek']),
    ]
    renderTimeline()

    expect(screen.getByText('10 Select 2 Scout')).toBeInTheDocument()
    expect(screen.getByText('No Umamusume Banner')).toBeInTheDocument()
    expect(screen.getByAltText('Super Creek')).toBeInTheDocument()
  })

  it('opens into bands on card count alone, with no category to go on', () => {
    // The JP launch banner: nine umas and twenty support cards on a `standard`
    // row with no art. No category could have flagged it, so the layout has to
    // key off the counts.
    const umas = Array.from({ length: 9 }, (_, i) => `Launch Uma ${i + 1}`)
    const supports = Array.from({ length: 20 }, (_, i) => `Launch Card ${i + 1}`)
    events = [categorised(1, 'standard', umas, supports)]
    renderTimeline()

    // Both sides get their own horizontal line, each holding all of its cards.
    expect(bandFor('Launch Uma 9').row.children).toHaveLength(9)
    expect(bandFor('Launch Card 20').row.children).toHaveLength(20)
    // ...and every card is present, none capped away.
    expect(screen.getByAltText('Launch Uma 1')).toBeInTheDocument()
    expect(screen.getByAltText('Launch Card 1')).toBeInTheDocument()
    // No art, so no full-width placeholder above the bands.
    expect(screen.queryByText('Banner art coming soon')).not.toBeInTheDocument()
  })

  it('bands only the oversized panel, leaving the other beside the art', () => {
    // A race-prep batch: one uma, ten support cards, banner art. 22 of the 29
    // race-prep rows are exactly this, so it is the shape that matters most.
    const supports = Array.from({ length: 10 }, (_, i) => `Card ${i + 1}`)
    events = [categorised(1, 'race_prep_support', ['Satono Crown'], supports)]
    renderTimeline()

    // The ten that don't fit get the full-width line...
    expect(bandFor('Card 10').row.children).toHaveLength(10)
    // ...and the lone uma keeps its column beside the art, which is where it sat
    // before these support cards were backfilled. Banding the whole section
    // instead threw the art onto its own row and left one tile adrift in a
    // full-width panel.
    expect(screen.getByAltText('Satono Crown').closest('.tl-band')).toBeNull()
    expect(gridFor('Satono Crown').closest('.tl-panel')).toHaveAttribute('data-layout', 'column')
    expect(gridFor('Satono Crown')).toBeInTheDocument()
    expect(screen.getByText('10 Select 2 Scout')).toBeInTheDocument()
  })

  it('drops the support column that banded away, rather than emptying it', () => {
    // The art row must not keep a placeholder slot for the panel that left, or
    // the row renders art | uma | nothing with the band repeating below.
    const supports = Array.from({ length: 10 }, (_, i) => `Card ${i + 1}`)
    events = [categorised(1, 'race_prep_support', ['Satono Crown'], supports)]
    renderTimeline()

    expect(
      screen.queryByText('No Support Banner'),
    ).not.toBeInTheDocument()
    // Exactly one support panel on the card — the band.
    expect(screen.getAllByText('Featured Support Cards')).toHaveLength(1)
  })

  it('keeps an ordinary two-card banner in the compact columns', () => {
    // The overwhelmingly common row must be untouched by all of the above.
    events = [categorised(1, 'standard', ['A', 'B'], ['C', 'D'])]
    renderTimeline()

    expect(gridFor('A').closest('.tl-panel')).toHaveAttribute('data-layout', 'column')
    expect(gridFor('C').closest('.tl-panel')).toHaveAttribute('data-layout', 'column')
    expect(gridFor('A').closest('.tl-row')).toHaveAttribute('data-shape', 'three')
    // Two tiles, two across.
    expect(gridFor('A')).toHaveAttribute('data-columns', '2')
    // Compact sections still show the art placeholder.
    expect(screen.getByText('Banner art coming soon')).toBeInTheDocument()
  })

  it('puts a miscategorised four-uma row on one line rather than a tower', () => {
    // An uncategorised banner with four umas — the miscategorised-row case. It
    // renders plainly, but completely, and on one line: the count alone is
    // enough to open the band, with no category to go on.
    //
    // This used to assert `grid-cols-2` and pass, because a band WAS a
    // two-column grid until xl. That is the bug, not the contract — four umas
    // in a 2×2 block with a gutter of dead space beside them is what the
    // one-line rule replaces.
    events = [categorised(1, 'standard', ['A Uma', 'B Uma', 'C Uma', 'D Uma'])]
    renderTimeline()

    const { row } = bandFor('D Uma')
    expect(row.children).toHaveLength(4)
    expect(row).not.toHaveClass('tl-grid')
  })
})

/**
 * The category filter. The load-bearing rule is that it runs on GROUPS, not on
 * events: a window survives if any of its banners matches, so filtering for
 * revivals keeps the ordinary banner sharing that card rather than presenting a
 * week that looks emptier than it was.
 */
describe('Timeline recommended banners and card purposes', () => {
  /** The feature panel — the <section> — a named card's tile sits in. */
  function panelFor(name: string): HTMLElement {
    const panel = screen.getByAltText(name).closest('section')
    expect(panel, `no panel around ${name}`).not.toBeNull()
    return panel as HTMLElement
  }

  /** A one-uma window whose uma carries a purpose note. */
  function withPurpose(name: string, purpose: string): BannerTimelineForViewing {
    const banner = categorised(1, 'standard', [name])
    banner.banner_umas[0].umas[0].purpose = purpose
    return banner
  }

  it('dresses only the recommended side of a window as an SSR panel', () => {
    const banner = categorised(1, 'standard', ['Rice Shower'], ['Kitasan Black'])
    banner.banner_umas[0].is_recommended = true
    events = [banner]
    renderTimeline()

    const umaPanel = panelFor('Rice Shower')
    expect(umaPanel).toHaveClass('ssr-panel')
    expect(umaPanel.querySelector('.recommended-chip')).toHaveTextContent('Recommended')

    // Per banner: the support side of the same window keeps its ordinary surface.
    const supportPanel = panelFor('Kitasan Black')
    expect(supportPanel).not.toHaveClass('ssr-panel')
    // The ordinary card surface (the site's one card class since the surface tokens).
    expect(supportPanel).toHaveClass('card-panel')
    expect(document.querySelectorAll('.recommended-chip')).toHaveLength(1)
  })

  it('leaves an unrecommended window exactly as it was', () => {
    events = [categorised(1, 'standard', ['Yukino Bijin'], ['Smart Falcon'])]
    renderTimeline()

    expect(document.querySelector('.ssr-panel')).toBeNull()
    expect(document.querySelector('.recommended-chip')).toBeNull()
  })

  it('reads a banner from before the field existed as not recommended', () => {
    const banner = categorised(1, 'standard', ['Rice Shower'])
    // A frontend deployed ahead of the API receives banners without the field.
    Reflect.deleteProperty(banner.banner_umas[0], 'is_recommended')
    events = [banner]
    renderTimeline()

    expect(document.querySelector('.ssr-panel')).toBeNull()
  })

  it("puts a card's purpose on its art, reachable by keyboard and screen reader", () => {
    events = [withPurpose('Gold Ship', 'Great pace parent.')]
    renderTimeline()

    const tile = screen.getByRole('group', { name: 'Gold Ship' })
    expect(tile).toHaveAttribute('tabindex', '0')
    // Faded, never unmounted, so aria-describedby always has something to read.
    expect(tile).toHaveAccessibleDescription('Great pace parent.')
  })

  it('renders a card with no purpose exactly as before', () => {
    events = [categorised(1, 'standard', ['Yukino Bijin'])]
    renderTimeline()

    const artBox = screen.getByAltText('Yukino Bijin').parentElement as HTMLElement
    expect(artBox).not.toHaveAttribute('tabindex')
    expect(artBox).not.toHaveAttribute('aria-describedby')
    expect(screen.queryByRole('tooltip')).toBeNull()
  })

  it('toggles the note on a touch tap, and ignores a mouse click', () => {
    events = [withPurpose('Gold Ship', 'Great pace parent.')]
    renderTimeline()

    const tile = screen.getByRole('group', { name: 'Gold Ship' })
    const note = screen.getByRole('tooltip')
    expect(note).toHaveClass('opacity-0')

    // A mouse is served by :hover in CSS; the tap state is for touch alone.
    fireEvent.pointerUp(tile, { pointerType: 'mouse' })
    expect(note).toHaveClass('opacity-0')

    fireEvent.pointerUp(tile, { pointerType: 'touch' })
    expect(note).toHaveClass('opacity-100')

    fireEvent.pointerUp(tile, { pointerType: 'touch' })
    expect(note).toHaveClass('opacity-0')
  })
})

describe('Timeline tiles link to the Encyclopedia', () => {
  /** The Encyclopedia is public: the links are there with early access or without. */
  function renderAs(earlyAccess: boolean) {
    const value = {
      isLoggedIn: true,
      status: 'ready',
      account: { early_access: earlyAccess, oshi_uma_ids: [] },
    } as unknown as AuthContextType
    return render(
      <AuthContext.Provider value={value}>
        <MemoryRouter initialEntries={['/app/timeline']}>
          <Timeline />
        </MemoryRouter>
      </AuthContext.Provider>,
      { wrapper: TestQueryProvider }
    )
  }

  function withIds(): BannerTimelineForViewing {
    const banner = categorised(1, 'standard', ['Gold Ship'], ['Kitasan Black', 'Any SSR'])
    banner.banner_umas[0].umas[0].game_id = 100701
    banner.banner_umas[0].umas[0].purpose = 'Great pace parent.'
    banner.banner_supports[0].support_cards[0].game_id = 30028
    // A placeholder card: the API sends no id, so it has no page to open.
    banner.banner_supports[0].support_cards[1].game_id = null
    return banner
  }

  it('makes each uma and card a link to its page, keeping the purpose note', () => {
    events = [withIds()]
    renderAs(true)

    const uma = screen.getByRole('link', { name: 'Gold Ship' })
    expect(uma).toHaveAttribute('href', '/app/umas/100701')
    // The link is the one tab stop now, and still reads the note.
    expect(uma).toHaveAccessibleDescription('Great pace parent.')
    expect(screen.queryByRole('group', { name: 'Gold Ship' })).toBeNull()

    expect(screen.getByRole('link', { name: 'Kitasan Black' })).toHaveAttribute('href', '/app/cards/30028')
    expect(screen.queryByRole('link', { name: 'Any SSR' })).toBeNull()
  })

  it('links the tiles for an account without early access too', () => {
    events = [withIds()]
    renderAs(false)

    const uma = screen.getByRole('link', { name: 'Gold Ship' })
    expect(uma).toHaveAttribute('href', '/app/umas/100701')
    expect(uma).toHaveAccessibleDescription('Great pace parent.')
    expect(screen.queryByRole('link', { name: 'Any SSR' })).toBeNull()
  })
})

describe('Timeline legend race notes', () => {
  it('puts a batch on the card of the banner it arrives with, and nowhere else', () => {
    events = [
      categorised(1, 'standard', ['Rice Shower']),
      categorised(2, 'standard', ['Kitasan Black']),
    ]
    legendRaces = [
      {
        id: 4,
        name: '2nd Anniversary',
        image: null,
        banner_timeline: 2,
        start_date: '2099-03-03T22:00:00Z',
        is_predicted: true,
        applied_offset_days: 0,
        umas: [{ id: 50, name: 'Hishi Amazon', image: null, rarity: 3 }],
      },
    ]
    renderTimeline()

    const notes = screen.getAllByRole('link', { name: /join(s)? Daily Legend Races/ })
    expect(notes).toHaveLength(1)
    expect(notes[0]).toHaveAttribute('href', '/app/legend-races?release=4')
    // Banner 2's card holds Kitasan Black; banner 1's holds Rice Shower.
    const card = notes[0].closest('.my-3') as HTMLElement
    expect(card).toContainElement(screen.getByAltText('Kitasan Black'))
    expect(card).not.toContainElement(screen.getByAltText('Rice Shower'))
  })
})

describe('Timeline Legend Race events', () => {
  function legendEvent(overrides: Partial<LegendRaceEvent> = {}): LegendRaceEvent {
    const race = (id: number, name: string, start: string): LegendRace => ({
      id, uma_id: id, name, game_id: null, portrait: null, image: null,
      start_date: start, end_date: null, carat_amount: 250, ssr_shard_amount: 0, sr_shard_amount: 0,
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
      races: [
        race(1, 'Mejiro Palmer', '2099-01-02T22:00:00Z'),
        race(2, 'Daiwa Scarlet', '2099-01-05T15:00:00Z'),
      ],
      banner_timeline: 2,
      on_timeline: true,
      ...overrides,
    }
  }

  it('puts the whole event, every race, under the banner running at its start', () => {
    events = [
      categorised(1, 'standard', ['Rice Shower']),
      categorised(2, 'standard', ['Kitasan Black']),
    ]
    legendRaceEvents = [legendEvent()]
    renderTimeline()

    const rows = screen.getAllByRole('region', { name: /^Legend Race Event:/ })
    expect(rows).toHaveLength(1)
    const row = rows[0]
    expect(row).toHaveAccessibleName('Legend Race Event: 16th Legend Race')
    expect(row).toHaveTextContent('Mejiro Palmer')
    expect(row).toHaveTextContent('Daiwa Scarlet')
    expect(row).toHaveTextContent('Race 2 of 2.')
    // The event is named on each of its bars, as text: it has no other page.
    expect(within(row).getAllByText('16th Legend Race')).toHaveLength(2)
    expect(within(row).queryByRole('link', { name: '16th Legend Race' })).toBeNull()
    const card = row.closest('.my-3') as HTMLElement
    expect(card).toContainElement(screen.getByAltText('Kitasan Black'))
    expect(card).not.toContainElement(screen.getByAltText('Rice Shower'))
  })

  it('draws a bar per race: her picture, then her name with what the race pays under it, then her portrait', () => {
    // The owner, 2026-12-02: the bars read as the story rows beside them do.
    events = [categorised(2, 'standard', ['Kitasan Black'])]
    const base = legendEvent()
    legendRaceEvents = [{
      ...base,
      races: [
        { ...base.races[0], image: '/106401-banner.webp', portrait: '/palmer.png', game_id: 106401, uma_id: 56, sr_shard_amount: 1 },
        { ...base.races[1], image: '/100901-logo.webp', image_is_logo: true, portrait: '/scarlet.png', uma_id: 206, ssr_shard_amount: 1 },
      ],
    }]
    renderTimeline()

    const row = screen.getByRole('region', { name: 'Legend Race Event: 16th Legend Race' })
    const [first, second] = within(row).getAllByRole('listitem')
    expect(within(row).getAllByRole('listitem')).toHaveLength(2)

    // The race's own art comes first, alone: her portrait is at the far end
    // of the bar for a banner and a name logo alike.
    const pictures = [...first.querySelectorAll('img')].map((img) => img.getAttribute('src'))
    expect(pictures).toEqual(['/106401-banner.webp', '/palmer.png'])
    expect(first.querySelector('.tl-legend-art')).toHaveAttribute('data-kind', 'banner')
    expect(second.querySelector('.tl-legend-art')).toHaveAttribute('data-kind', 'logo')

    expect(within(first).getByRole('heading', { level: 4, name: 'Mejiro Palmer' })).toBeInTheDocument()
    expect(first).toHaveTextContent('Race 1 of 2.')
    expect(first).toHaveTextContent('Event rewards250 carats1 SR shard')
    expect(second).toHaveTextContent('Event rewards250 carats1 SSR shard')

    // Her portrait is the link to her page, and a click or a tap opens her card.
    const her = within(first).getByRole('link', { name: 'Mejiro Palmer' })
    expect(her).toBe(first.lastElementChild)
    expect(her).toHaveAttribute('href', '/app/umas/106401')
    expect(her).toHaveAttribute('data-hover-card', 'uma:56')
    expect(her).toHaveAttribute('data-hover-card-tap', 'on')
    // With no page to open she is plain art that still opens the card.
    expect(within(second).queryByRole('link', { name: 'Daiwa Scarlet' })).toBeNull()
    expect(second.lastElementChild).toHaveAttribute('data-hover-card', 'uma:206')
  })

  /** The banner cards wearing the arrival ring (the bars wear one of their own). */
  const ringedCards = () => document.querySelectorAll('.tl-card.outline-brand')

  it("lands a link to the event on its bars, not on the banner card", () => {
    events = [
      categorised(1, 'standard', ['Rice Shower']),
      categorised(2, 'standard', ['Kitasan Black']),
    ]
    legendRaceEvents = [legendEvent()]
    const scrollIntoView = vi.fn()
    Element.prototype.scrollIntoView = scrollIntoView
    try {
      renderTimeline('/app/timeline?focus=legend-70')

      const row = screen.getByRole('region', { name: 'Legend Race Event: 16th Legend Race' })
      expect(row.className).toContain('outline-brand')
      // The card above it keeps no ring: the bars are the target.
      expect(ringedCards()).toHaveLength(0)
      expect(scrollIntoView.mock.instances[0]).toBe(row)
    } finally {
      delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView
    }
  })

  it('treats a link to an event the Timeline does not draw as no link at all', () => {
    events = [categorised(2, 'standard', ['Kitasan Black'])]
    legendRaceEvents = [legendEvent({ on_timeline: false }), legendEvent({ id: 71, banner_timeline: null })]
    for (const id of [70, 71, 999]) {
      const { unmount } = renderTimeline(`/app/timeline?focus=legend-${id}`)
      expect(document.querySelectorAll('.outline-brand')).toHaveLength(0)
      expect(screen.getByAltText('Kitasan Black')).toBeInTheDocument()
      unmount()
    }
  })

  it('leaves out an event an editor hid, or one with no banner running', () => {
    events = [categorised(2, 'standard', ['Kitasan Black'])]
    legendRaceEvents = [legendEvent({ on_timeline: false }), legendEvent({ id: 71, banner_timeline: null })]
    renderTimeline()

    expect(screen.queryByRole('region', { name: /^Legend Race Event:/ })).toBeNull()
  })

  it('keeps a hidden event in Admin view, its switch off', async () => {
    const { publishAdminTimelineEvents } = await import('../services/adminTimelineEvents')
    events = [categorised(2, 'standard', ['Kitasan Black'])]
    legendRaceEvents = [legendEvent({ on_timeline: false })]
    act(() => publishAdminTimelineEvents({ hidden: [], setShown: vi.fn(), startFrom: vi.fn() }))
    try {
      renderTimeline()
      const row = screen.getByRole('region', { name: 'Legend Race Event: 16th Legend Race' })
      expect(within(row).getByRole('switch', { name: 'Show on Timeline' })).toHaveAttribute('aria-checked', 'false')
      expect(row).toHaveTextContent('Hidden from players')
    } finally {
      act(() => publishAdminTimelineEvents(null))
    }
  })
})

describe('Timeline story events', () => {
  function teatime(overrides: Partial<StoryEvent> = {}): StoryEvent {
    return {
      id: 7,
      game_id: 1022,
      name: 'Sweet Memories Teatime',
      image: null,
      banner_timeline: 2,
      start_date: '2099-01-02T22:00:00Z',
      end_date: '2099-02-02T21:59:59Z',
      claim_end_date: '2099-02-05T21:59:59Z',
      is_predicted: false,
      applied_offset_days: 0,
      carat_amount: 2160,
      uma_ticket_amount: 2,
      support_ticket_amount: 2,
      ssr_shard_amount: 3,
      sr_shard_amount: 0,
      cards: [{
        id: 90, name: 'Hishi Akebono', title: '[Fondente Smile]', image: null, rarity: 3,
        purpose: '', game_id: 30133, must_get: true, note: '',
      }],
      ...overrides,
    }
  }

  function renderAs(earlyAccess: boolean) {
    const value = {
      isLoggedIn: true,
      status: 'ready',
      account: { early_access: earlyAccess, oshi_uma_ids: [] },
    } as unknown as AuthContextType
    // The tap popup draws the site's hover card, which reads TanStack Query
    // (App.tsx's QueryProvider in the app).
    return render(
      <TestQueryProvider>
        <AuthContext.Provider value={value}>
          <MemoryRouter initialEntries={['/app/timeline']}>
            <Timeline />
          </MemoryRouter>
        </AuthContext.Provider>
      </TestQueryProvider>
    )
  }

  it('puts the row under the card of the banner it runs with, and nowhere else', () => {
    events = [
      categorised(1, 'standard', ['Rice Shower']),
      categorised(2, 'standard', ['Kitasan Black']),
    ]
    storyEvents = [teatime()]
    renderTimeline()

    const rows = screen.getAllByRole('region', { name: /^Story event:/ })
    expect(rows).toHaveLength(1)
    const row = rows[0]
    expect(row).toHaveAccessibleName('Story event: Sweet Memories Teatime')
    const card = row.closest('.my-3') as HTMLElement
    expect(card).toContainElement(screen.getByAltText('Kitasan Black'))
    expect(card).not.toContainElement(screen.getByAltText('Rice Shower'))
    // Its rewards, only the ones it pays, and the free card with its mark.
    expect(row).toHaveTextContent('2,160 carats')
    expect(row).toHaveTextContent('3 SSR shards')
    expect(row).not.toHaveTextContent('SR shards0')
    expect(row).toHaveTextContent('Must get')
    expect(row).toHaveTextContent('SSR, free, 5 copies')
    // No claim date: players misread it as the start.
    expect(row).toHaveTextContent('Runs with this banner.')
    expect(row).not.toHaveTextContent('Claim rewards')
  })

  it('calls an event with no English name "Story event"', () => {
    events = [categorised(2, 'standard', ['Kitasan Black'])]
    storyEvents = [teatime({ name: '', is_predicted: true })]
    renderTimeline()

    const row = screen.getByRole('region', { name: 'Story event: Story event' })
    expect(row).toHaveTextContent('Estimated')
  })

  it("finds the banner by a free card's name", () => {
    events = [
      categorised(1, 'standard', ['Rice Shower']),
      categorised(2, 'standard', ['Kitasan Black']),
    ]
    storyEvents = [teatime()]
    renderTimeline()

    fireEvent.change(screen.getByPlaceholderText('Search characters or events...'), {
      target: { value: 'akebono' },
    })
    expect(screen.getByAltText('Kitasan Black')).toBeInTheDocument()
    expect(screen.queryByAltText('Rice Shower')).toBeNull()
  })

  it("links the card to its page, and a tap opens its details instead", () => {
    events = [categorised(2, 'standard', ['Kitasan Black'])]
    storyEvents = [teatime()]
    renderAs(true)

    const tile = screen.getByRole('link', { name: /Hishi Akebono/ })
    expect(tile).toHaveAttribute('href', '/app/cards/30133')
    // A computer gets the site's shared card on a click, the one every tile opens...
    expect(tile).toHaveAttribute('data-hover-card', 'card:90')
    // ...and a mouse never opens the row's own tap popup beside it.
    fireEvent.pointerDown(tile, { pointerType: 'mouse' })
    fireEvent.pointerUp(tile, { pointerType: 'mouse' })
    expect(screen.queryByText('Open Encyclopedia')).toBeNull()

    fireEvent.pointerDown(tile, { pointerType: 'touch' })
    fireEvent.pointerUp(tile, { pointerType: 'touch' })
    const click = new MouseEvent('click', { bubbles: true, cancelable: true })
    tile.dispatchEvent(click)
    // The tap did not navigate; the details are open, with the way to the page.
    expect(click.defaultPrevented).toBe(true)
    // The drawn popup is aria-hidden (a screen reader reads the card's own
    // description), so it is found by its text.
    expect(screen.getByText('Open Encyclopedia').closest('a')).toHaveAttribute('href', '/app/cards/30133')
  })

  it('links the card for an account without early access too, as the banner tiles do', () => {
    events = [categorised(2, 'standard', ['Kitasan Black'])]
    storyEvents = [teatime()]
    renderAs(false)

    const tile = screen.getByRole('link', { name: /Hishi Akebono/ })
    expect(tile).toHaveAttribute('href', '/app/cards/30133')
    expect(tile).toHaveAttribute('data-hover-card', 'card:90')
  })

  /** A main story chapter that gives a card and an uma outfit (notes/story-events-plan-2.md). */
  function finale(overrides: Partial<StoryEvent> = {}): StoryEvent {
    return teatime({
      id: 8,
      kind: 'main_story',
      game_id: 7,
      name: 'Act 1, Finale Part 2',
      end_date: null,
      claim_end_date: null,
      carat_amount: 0,
      uma_ticket_amount: 0,
      support_ticket_amount: 0,
      ssr_shard_amount: 0,
      cards: [{
        id: 91, name: 'Special Week', title: '[Take Hold of Our Dreams!]', image: null, rarity: 3,
        purpose: '', game_id: 30105, must_get: false, note: '',
      }],
      umas: [{
        id: 199, name: 'Special Week (Commander)', title: '[Ruler of Japan]', image: null,
        portrait: null, portrait_layers: null, rarity: 3, purpose: '', game_id: 100103,
        must_get: false, note: '',
      }],
      ...overrides,
    })
  }

  it("labels a main story chapter's row by its kind and draws its uma as a framed tile", () => {
    events = [categorised(2, 'standard', ['Kitasan Black'])]
    storyEvents = [finale(), teatime()]
    renderTimeline()

    const rows = screen.getAllByRole('region', { name: /^(Story event|Main story):/ })
    // The story event stacks first, the chapter under it.
    expect(rows.map((row) => row.getAttribute('aria-label'))).toEqual([
      'Story event: Sweet Memories Teatime',
      'Main story: Act 1, Finale Part 2',
    ])
    const chapter = rows[1]
    expect(chapter).toHaveTextContent('Added with this banner. Read it any time.')
    expect(chapter).not.toHaveTextContent('Event rewards')
    expect(chapter).toHaveTextContent('SSR, free, 5 copies')
    expect(chapter).toHaveTextContent('3★ uma, free')

    const umaTile = screen.getByRole('link', { name: /Special Week \(Commander\)/ })
    expect(umaTile).toHaveAttribute('href', '/app/umas/100103')
    expect(umaTile).toHaveAttribute('data-hover-card', 'uma:199')
    // Every uma is FramedUma (frontend-ui.md).
    expect(umaTile.querySelector('.uma-frame')).not.toBeNull()
  })

  it("finds the banner by a free uma's name", () => {
    events = [
      categorised(1, 'standard', ['Rice Shower']),
      categorised(2, 'standard', ['Kitasan Black']),
    ]
    storyEvents = [finale()]
    renderTimeline()

    fireEvent.change(screen.getByPlaceholderText('Search characters or events...'), {
      target: { value: 'commander' },
    })
    expect(screen.getByAltText('Kitasan Black')).toBeInTheDocument()
    expect(screen.queryByAltText('Rice Shower')).toBeNull()
  })

  it("draws any kind's picture in the row's one slot, and no box without one", () => {
    events = [categorised(2, 'standard', ['Kitasan Black'])]
    storyEvents = [finale({ image: 'https://example.test/main-story-7.png' })]
    renderTimeline()
    const withPicture = screen.getByRole('region', { name: /^Main story:/ })
    expect(withPicture.querySelector('img[src="https://example.test/main-story-7.png"]')).not.toBeNull()
  })

  it('draws a row with no picture without an empty box', () => {
    events = [categorised(2, 'standard', ['Kitasan Black'])]
    storyEvents = [finale({ kind: 'anniversary', name: '', umas: [], end_date: '2099-03-01T12:00:00Z' })]
    renderTimeline()
    const row = screen.getByRole('region', { name: 'Anniversary missions: Anniversary missions' })
    // Only the free card's own placeholder; nothing stands in for the picture.
    expect(row.querySelectorAll('img')).toHaveLength(0)
    expect(row.firstElementChild?.tagName).toBe('DIV')
    expect(row).toHaveTextContent('Missions and login bonus. Ends 2099/3/1.')
  })
})

describe('Timeline free pulls', () => {
  /** The feature panel — the <section> — a named card's tile sits in. */
  function panelFor(name: string): HTMLElement {
    const panel = screen.getByAltText(name).closest('section')
    expect(panel, `no panel around ${name}`).not.toBeNull()
    return panel as HTMLElement
  }

  it('captions a side of the window with its free pulls, and only that side', () => {
    const banner = categorised(1, 'standard', ['Rice Shower'], ['Kitasan Black'])
    banner.banner_umas[0].free_pulls = 30
    events = [banner]
    renderTimeline()

    const chip = panelFor('Rice Shower').querySelector('.free-pulls-chip')
    expect(chip).toHaveTextContent('30 free pulls')
    expect(chip).toHaveAttribute('title', '30 free pulls on this banner')
    // Per banner: the support side of the same window has none.
    expect(panelFor('Kitasan Black').querySelector('.free-pulls-chip')).toBeNull()
  })

  it('renders nothing at all for a banner with no free pulls', () => {
    events = [categorised(1, 'standard', ['Yukino Bijin'], ['Smart Falcon'])]
    renderTimeline()

    expect(document.querySelector('.free-pulls-chip')).toBeNull()
  })

  it('sits beside the Recommended chip rather than displacing it', () => {
    const banner = categorised(1, 'standard', ['Rice Shower'])
    banner.banner_umas[0].is_recommended = true
    banner.banner_umas[0].free_pulls = 10
    events = [banner]
    renderTimeline()

    const panel = panelFor('Rice Shower')
    expect(panel.querySelector('.recommended-chip')).toHaveTextContent('Recommended')
    expect(panel.querySelector('.free-pulls-chip')).toHaveTextContent('10 free pulls')
  })

  it('lets the Recommended word give way only when free pulls share the line', () => {
    // Alone, the gold pill keeps its word (and may truncate). Beside the
    // free-pulls chip it steps down to the star by container width instead of
    // clipping to "Rec…", so the word is screen-reader-only until there is room.
    const alone = categorised(1, 'standard', ['Yukino Bijin'])
    alone.banner_umas[0].is_recommended = true
    const shared = categorised(2, 'standard', ['Rice Shower'])
    shared.banner_umas[0].is_recommended = true
    shared.banner_umas[0].free_pulls = 120
    events = [alone, shared]
    renderTimeline()

    const word = (name: string) => panelFor(name).querySelector('.recommended-chip > span')
    expect(word('Yukino Bijin')).toHaveClass('truncate')
    expect(word('Rice Shower')).toHaveClass('sr-only')
    expect(word('Rice Shower')).not.toHaveClass('truncate')
  })
})

describe('Timeline filter', () => {
  const showing = () => screen.getByText(/Showing/)

  const leagueOfHeroes = {
    ...raceEvent(10, '07'),
    name: 'League of Heroes 1',
    event_type: 'league_of_heroes',
    loh_number: 1,
  } as unknown as TimelineEvent

  /** An event under a banner; `kind_label` makes it one of the admin's own kinds. */
  function eventOf(id: number, banner: number, name: string, fields: Partial<StoryEvent> = {}): StoryEvent {
    return {
      id, kind: 'story', kind_label: null, kind_order: null, game_id: id, name, image: null,
      banner_timeline: banner, start_date: '2099-03-01T22:00:00Z', end_date: '2099-03-09T21:59:59Z',
      claim_end_date: null, is_predicted: false, applied_offset_days: 0,
      carat_amount: 0, uma_ticket_amount: 0, support_ticket_amount: 0, ssr_shard_amount: 0, sr_shard_amount: 0,
      cards: [], umas: [], ...fields,
    }
  }
  const umaStory = (id: number, banner: number, name: string, fields: Partial<StoryEvent> = {}) =>
    eventOf(id, banner, name, { kind: 'uma_story', kind_label: 'Uma story', kind_order: 20, ...fields })

  const twoTypes = () => [
    categorised(1, 'standard', ['Yukino Bijin']),
    categorised(2, 'rerun', ['Gentildonna']),
  ]

  it('offers only what the data contains, every type under Banners', () => {
    events = [
      categorised(1, 'standard', ['Yukino Bijin']),
      categorised(2, 'golden_week_revival', ['Oguri Cap (Christmas)']),
      raceEvent(9, '05'),
    ]
    scenarios = [scenario(1, 'Grand Masters')]
    // Neither of these can draw a card, so neither may put a box in the menu.
    campaigns = [
      campaign(1, 'Trainer Support Pack', 'campaign'),
      { ...campaign(2, 'Undated Campaign'), start_date: null, main_start_date: null },
    ]
    renderTimeline()
    openFilter()

    expect(boxLabels()).toEqual(['Banners', 'Standard', 'Golden Week', 'Champions Meetings', 'Scenarios'])
    expect(screen.getAllByRole('checkbox').every((input) => (input as HTMLInputElement).checked)).toBe(true)
  })

  it('hides itself when there is nothing to choose between', () => {
    events = [categorised(1, 'standard', ['Yukino Bijin'])]
    renderTimeline()

    expect(filterButton()).toBeNull()
  })

  it('sits with the search box, ahead of it', () => {
    events = twoTypes()
    renderTimeline()

    const filter = filterButton()!
    const search = screen.getByPlaceholderText(/search characters or events/i)

    expect(filter.parentElement).toBe(search.parentElement?.parentElement)
    expect(filter.compareDocumentPosition(search) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('takes several boxes at once, and stays open while they are ticked', () => {
    events = [...twoTypes(), raceEvent(9, '05'), leagueOfHeroes]
    renderTimeline()
    expect(showing()).toHaveTextContent('Showing 4 of 4')

    tick('Rerun', 'League of Heroes')
    expect(showing()).toHaveTextContent('Showing 2 of 2')
    expect(screen.getByAltText('Yukino Bijin')).toBeInTheDocument()
    expect(screen.getByText('Champions Meeting 9')).toBeInTheDocument()
    expect(screen.queryByAltText('Gentildonna')).not.toBeInTheDocument()
    expect(box('Rerun')).toBeInTheDocument()

    // Banners is now partly on: a click fills it, the next one clears it.
    expect(box('Banners').indeterminate).toBe(true)
    fireEvent.click(box('Banners'))
    expect(screen.getByAltText('Gentildonna')).toBeInTheDocument()
    fireEvent.click(box('Banners'))
    expect(showing()).toHaveTextContent('Showing 1 of 1')
    expect(screen.getByText('Champions Meeting 9')).toBeInTheDocument()
  })

  it('closes on Escape and on a press outside', () => {
    events = twoTypes()
    renderTimeline()
    openFilter()
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryAllByRole('checkbox')).toHaveLength(0)

    openFilter()
    fireEvent.pointerDown(document.body)
    expect(screen.queryAllByRole('checkbox')).toHaveLength(0)
  })

  it('marks the button only while something differs from the default', () => {
    events = twoTypes()
    renderTimeline()
    const marked = () => filterButton()!.querySelector('[data-filter-changed]') !== null
    expect(marked()).toBe(false)

    tick('Rerun')
    expect(marked()).toBe(true)
    expect(filterButton()).toHaveAccessibleName('Filter events, changed')

    // Ticked back by hand is the default again: no mark and no Reset.
    tick('Rerun')
    expect(marked()).toBe(false)
    expect(screen.queryByRole('button', { name: 'Reset filters' })).toBeNull()
  })

  it('keeps a whole window when only one of its banners matches', () => {
    // The Golden Week shape: a revival and an ordinary banner opening together.
    // Filtering for revivals must not strip the neighbour off the shared card.
    const revival = categorised(1, 'golden_week_revival', ['Oguri Cap (Christmas)'])
    const alongside = {
      ...categorised(2, 'standard', ['Copano Rickey (Parade)']),
      start_date: revival.start_date,
      end_date: revival.end_date,
    }
    events = [revival, alongside]
    renderTimeline()

    showJust('Golden Week')

    expect(screen.getByAltText('Oguri Cap (Christmas)')).toBeInTheDocument()
    expect(screen.getByAltText('Copano Rickey (Parade)')).toBeInTheDocument()
  })

  it('narrows to markers of one kind, and the search box still works inside it', () => {
    events = [categorised(1, 'standard', ['Yukino Bijin']), raceEvent(9, '05')]
    scenarios = [scenario(1, 'Grand Masters')]
    campaigns = [campaign(1, '4th Anniversary'), campaign(2, 'Summer Festival')]
    renderTimeline()
    expect(showing()).toHaveTextContent('Showing 5 of 5')

    showJust('Campaigns')
    expect(showing()).toHaveTextContent('Showing 2 of 2')
    expect(screen.queryByText('Grand Masters')).not.toBeInTheDocument()

    fireEvent.change(screen.getByPlaceholderText(/search characters or events/i), { target: { value: 'summer' } })
    expect(screen.getByText('Summer Festival')).toBeInTheDocument()
    expect(screen.queryByText('4th Anniversary')).not.toBeInTheDocument()
  })

  it('splits markers past from future on their start instant', () => {
    // A scenario has no end date, so "past" can only mean "already launched".
    events = [categorised(1, 'standard', ['Yukino Bijin'])]
    scenarios = [
      { ...scenario(1, 'Grand Masters'), start_date: '2099-05-01T22:00:00Z' },
      { ...scenario(2, 'Legacy Scenario'), start_date: '2000-01-01T22:00:00Z' },
    ]
    renderTimeline()

    showJust('Scenarios')
    expect(screen.getByText('Grand Masters')).toBeInTheDocument()
    expect(screen.queryByText('Legacy Scenario')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /show past events/i }))

    expect(screen.getByText('Legacy Scenario')).toBeInTheDocument()
    expect(screen.queryByText('Grand Masters')).not.toBeInTheDocument()
  })

  it('resets the paged position, which could otherwise outrun the result', () => {
    localStorage.setItem('uma-planner-timeline-view', 'paged')
    sessionStorage.setItem('uma-planner-timeline-page', '2')
    events = [
      ...Array.from({ length: 12 }, (_, i) => categorised(i + 1, 'standard', [`Uma ${i + 1}`])),
      categorised(13, 'rerun', ['Gentildonna']),
    ]
    renderTimeline()
    expect(screen.getAllByText(/Page/)[0]).toHaveTextContent('Page 2 of 2')

    showJust('Rerun')

    expect(sessionStorage.getItem('uma-planner-timeline-page')).toBe('1')
    expect(screen.getByAltText('Gentildonna')).toBeInTheDocument()
  })

  describe('Show only', () => {
    /** One plain, one recommended, one with free pulls on its support side, one with both. */
    function fourBanners() {
      const plain = categorised(1, 'standard', ['Plain Uma'])
      const starred = categorised(2, 'standard', ['Starred Uma'])
      starred.banner_umas[0].is_recommended = true
      const generous = categorised(3, 'standard', ['Generous Uma'], ['Kitasan Black'])
      generous.banner_supports[0].free_pulls = 30
      const both = categorised(4, 'rerun', ['Both Uma'])
      both.banner_umas[0].is_recommended = true
      both.banner_umas[0].free_pulls = 10
      return [plain, starred, generous, both]
    }

    it('is offered only when some banner qualifies', () => {
      events = twoTypes()
      renderTimeline()
      openFilter()
      expect(boxLabels()).not.toContain('Recommended')
      expect(boxLabels()).not.toContain('Free pulls')
    })

    it('leaves the qualifying banners and nothing else, both together meaning both', () => {
      events = [...fourBanners(), raceEvent(9, '05')]
      scenarios = [scenario(1, 'Grand Masters')]
      renderTimeline()

      tick('Recommended')
      expect(showing()).toHaveTextContent('Showing 2 of 2')
      expect(screen.getByAltText('Starred Uma')).toBeInTheDocument()
      expect(screen.queryByText('Champions Meeting 9')).not.toBeInTheDocument()
      expect(screen.queryByText('Grand Masters')).not.toBeInTheDocument()

      tick('Free pulls')
      expect(showing()).toHaveTextContent('Showing 1 of 1')
      expect(screen.getByAltText('Both Uma')).toBeInTheDocument()

      tick('Recommended')
      expect(showing()).toHaveTextContent('Showing 2 of 2')
      expect(screen.getByAltText('Generous Uma')).toBeInTheDocument()
    })

    it('works with the banner types', () => {
      events = fourBanners()
      renderTimeline()
      tick('Recommended', 'Rerun')
      expect(showing()).toHaveTextContent('Showing 1 of 1')
      expect(screen.getByAltText('Starred Uma')).toBeInTheDocument()
    })

    it('never disagrees with Banners: the box moved last wins', () => {
      events = fourBanners()
      renderTimeline()
      tick('Recommended', 'Banners')
      expect(box('Recommended').checked).toBe(false)
      tick('Recommended')
      expect(box('Banners').checked).toBe(true)
      expect(showing()).toHaveTextContent('Showing 2 of 2')
    })

    describe('Paid banners', () => {
      const paid = (id: number, kind?: 'step_up' | 'scout' | 'stamp') =>
        ({ id, kind, name: `Paid ${id}`, card_type: 'uma' as const, banner_count: 1 })

      /** One without any, one step-up (from before the API sent a kind), one scout, one with a scout and stamps. */
      function paidBanners() {
        const [plain, stepUp, scout, two] = ['Plain', 'Step', 'Scout', 'Two'].map((name, i) =>
          categorised(i + 1, 'standard', [`${name} Uma`]))
        stepUp.banner_step_ups = [paid(1)]
        scout.banner_step_ups = [paid(2, 'scout')]
        two.banner_step_ups = [paid(3, 'scout'), paid(4, 'stamp')]
        return [plain, stepUp, scout, two]
      }

      it('lists the kinds the data has, and shows the cards with any ticked one', () => {
        events = paidBanners()
        renderTimeline()
        openFilter()
        expect(boxLabels()).toEqual(['Banners', 'Paid Banners', 'Step-Ups', 'Paid Scouts', 'Stamp Banners'])

        tick('Paid Banners')
        expect(showing()).toHaveTextContent('Showing 3 of 3')
        expect(screen.queryByAltText('Plain Uma')).not.toBeInTheDocument()

        tick('Paid Scouts')
        expect(box('Paid Banners').indeterminate).toBe(true)
        expect(showing()).toHaveTextContent('Showing 2 of 2')
        expect(screen.queryByAltText('Scout Uma')).not.toBeInTheDocument()

        tick('Step-Ups')
        expect(showing()).toHaveTextContent('Showing 1 of 1')
        expect(screen.getByAltText('Two Uma')).toBeInTheDocument()

        tick('Stamp Banners')
        expect(showing()).toHaveTextContent('Showing 4 of 4')
      })

      it('must hold beside the other Show only boxes', () => {
        events = paidBanners()
        const [plain, stepUp] = events as ReturnType<typeof paidBanners>
        plain.banner_umas[0].is_recommended = true
        stepUp.banner_umas[0].is_recommended = true
        renderTimeline()
        tick('Paid Banners', 'Recommended')
        expect(showing()).toHaveTextContent('Showing 1 of 1')
        expect(screen.getByAltText('Step Uma')).toBeInTheDocument()
      })

      it('is one box by its own name when there is one kind', () => {
        events = paidBanners().slice(0, 2)
        renderTimeline()
        openFilter()
        expect(boxLabels()).toEqual(['Banners', 'Step-Ups'])
      })
    })
  })

  describe('event types', () => {
    it('lists each kind the data has, a kind the admin added included', () => {
      events = [categorised(1, 'standard', ['Yukino Bijin'])]
      storyEvents = [
        eventOf(1, 1, 'Aptitude day', { kind: 'trainer_test', kind_label: 'Trainer Aptitude Test', kind_order: 80 }),
        eventOf(2, 1, 'Sweet Memories'),
        eventOf(3, 1, 'Fan event', { kind: 'special' }),
      ]
      optionalStoryEvents = [umaStory(4, 1, 'Biwa Hayahide')]
      renderTimeline()
      openFilter()

      expect(boxLabels()).toEqual(['Banners', 'Story events', 'Special events', 'Uma story', 'Trainer Aptitude Test'])
      expect(box('Trainer Aptitude Test').checked).toBe(true)
    })

    it('leaves a kind off until it is ticked, then draws every one, picture or not', () => {
      events = [categorised(1, 'standard', ['Yukino Bijin'])]
      storyEvents = [eventOf(1, 1, 'Sweet Memories')]
      optionalStoryEvents = [umaStory(4, 1, 'Biwa Hayahide', { image: 'biwa.png' }), umaStory(5, 1, 'Daiwa Scarlet')]
      renderTimeline()
      expect(screen.queryByText('Biwa Hayahide')).not.toBeInTheDocument()

      openFilter()
      expect(box('Uma story').checked).toBe(false)
      expect(box('Uma story').indeterminate).toBe(false)
      tick('Uma story')

      expect(screen.getByRole('region', { name: 'Uma story: Biwa Hayahide' }).querySelector('img')).not.toBeNull()
      expect(screen.getByRole('region', { name: 'Uma story: Daiwa Scarlet' }).querySelector('img')).toBeNull()

      tick('Story events')
      expect(screen.queryByText('Sweet Memories')).not.toBeInTheDocument()
      expect(screen.getByAltText('Yukino Bijin')).toBeInTheDocument()
    })

    it('starts a kind that shows only some of its events as a dash', () => {
      const gift = { kind: 'login_gift', kind_label: 'Login gift', kind_order: 10 }
      events = [categorised(1, 'standard', ['Yukino Bijin'])]
      storyEvents = [eventOf(1, 1, 'Pictured gift', gift)]
      optionalStoryEvents = [eventOf(2, 1, 'Plain gift', gift)]
      renderTimeline()
      openFilter()
      expect(box('Login gift').indeterminate).toBe(true)
      expect(filterButton()!.querySelector('[data-filter-changed]')).toBeNull()

      tick('Login gift')
      expect(screen.getByText('Plain gift')).toBeInTheDocument()
      tick('Login gift')
      expect(screen.queryByText('Pictured gift')).not.toBeInTheDocument()

      fireEvent.click(screen.getByRole('button', { name: 'Reset filters' }))
      expect(screen.getByText('Pictured gift')).toBeInTheDocument()
      expect(screen.queryByText('Plain gift')).not.toBeInTheDocument()
    })

    it("finds a banner by an event's name only while its kind is on", () => {
      events = [...twoTypes()]
      optionalStoryEvents = [umaStory(4, 1, 'Biwa Hayahide')]
      renderTimeline()
      const search = screen.getByPlaceholderText(/search characters or events/i)
      fireEvent.change(search, { target: { value: 'biwa' } })
      expect(screen.getByText('No events found.')).toBeInTheDocument()

      tick('Uma story')
      expect(screen.getByAltText('Yukino Bijin')).toBeInTheDocument()
    })

    it('draws the events by themselves when Banners is off, with their own days', () => {
      events = [categorised(1, 'standard', ['Yukino Bijin']), categorised(9, 'standard', ['Gentildonna'])]
      storyEvents = [
        eventOf(1, 1, 'Sweet Memories'),
        eventOf(2, 9, 'Later story', { start_date: '2099-03-09T22:00:00Z', end_date: null }),
      ]
      renderTimeline()
      expect(screen.getAllByText('Runs with this banner.')).toHaveLength(2)

      tick('Banners')
      expect(showing()).toHaveTextContent('Showing 2 of 2')
      expect(screen.queryByAltText('Yukino Bijin')).not.toBeInTheDocument()
      expect(screen.getByText(/^Starts 2099\/3\/\d+\. Ends 2099\/3\/\d+\.$/)).toBeInTheDocument()
      expect(screen.queryByText('Runs with this banner.')).not.toBeInTheDocument()

      fireEvent.change(screen.getByPlaceholderText(/search characters or events/i), { target: { value: 'later' } })
      expect(showing()).toHaveTextContent('Showing 1 of 1')
    })
  })

  describe('kept for the tab', () => {
    it('survives a trip to another page', () => {
      events = twoTypes()
      const { unmount } = renderTimeline()
      showJust('Rerun')
      unmount()

      renderTimeline()
      openFilter()

      expect(box('Rerun').checked).toBe(true)
      expect(box('Standard').checked).toBe(false)
      expect(screen.queryByAltText('Yukino Bijin')).not.toBeInTheDocument()
      expect(screen.getByAltText('Gentildonna')).toBeInTheDocument()
    })

    it.each([
      ['the old one-word filter', 'rerun'],
      ['an old marker filter', 'marker:scenario'],
      ['one the data no longer offers', '{"choices":{"event:gone":true},"only":["free_pulls"]}'],
      ['nonsense', '{"choices":7,"only":{"a":1}}'],
      ['a bare number', '3'],
    ])('reads %s as the default', (_, stored) => {
      sessionStorage.setItem(FILTER_KEY, stored)
      events = twoTypes()
      renderTimeline()

      expect(showing()).toHaveTextContent('Showing 2 of 2')
      expect(filterButton()).toHaveAccessibleName('Filter events')
      expect(screen.queryByRole('button', { name: 'Reset filters' })).toBeNull()
    })
  })
})

/**
 * Deep links from the calculator sheet.
 *
 * The link names a target and this route resolves it — see utils/timelineFocus
 * for why a `#hash` cannot: the list is windowed and hides the past by default,
 * so the element the browser would scroll to usually isn't in the DOM.
 */
describe('Timeline deep links', () => {
  /** The one card wearing the arrival ring, if any. */
  function highlighted(): NodeListOf<Element> {
    return document.querySelectorAll(`.${TIMELINE_FOCUS_HIGHLIGHT.split(' ').join('.')}`)
  }

  /**
   * The end-of-list scroll padding, if it is being rendered.
   *
   * Matched on the className rather than by a CSS selector: the class carries
   * Tailwind's arbitrary-value brackets (`h-[100dvh]`), which are not legal in
   * a selector without escaping every one of them.
   */
  function tailroom(): Element[] {
    return Array.from(document.querySelectorAll('div[aria-hidden="true"]')).filter(
      (el) => el.className === FOCUS_TAILROOM
    )
  }

  it('lands on a past Champions Meeting from the PvP page, with the ring', () => {
    // Ended long ago, so it only renders once the Timeline flips to the past.
    const pastCm = {
      id: 42,
      name: 'Champions Meeting 5 Virgo Cup',
      event_type: 'champions_meeting',
      cm_number: 5,
      start_date: '2020-01-01T00:00:00Z',
      end_date: '2020-01-08T00:00:00Z',
      is_predicted: false,
      jp_start_date: null,
      jp_end_date: null,
      global_start_date: '2020-01-01T00:00:00Z',
      global_end_date: '2020-01-08T00:00:00Z',
      schedule_offset_days: 0,
      applied_offset_days: 0,
      image: null,
      track: 'Hanshin', surface_type: 'Turf', distance: 'Mile', length: '1600m',
      track_condition: 'TBD', season: 'TBD', weather: 'TBD', direction: 'TBD',
    } satisfies ChampionsMeeting
    events = [pastCm, ...BASE_EVENTS]
    renderTimeline('/app/timeline?focus=cm-42')

    expect(highlighted()).toHaveLength(1)
    expect(highlighted()[0].textContent).toContain('Champions Meeting 5 Virgo Cup')
    expect(screen.getByRole('button', { name: /show current\/future events/i })).toBeInTheDocument()
  })

  it('reveals a whole chunk BELOW a target that lands on a chunk boundary', () => {
    // Window 10 is the last row of the first chunk. Revealing only its own
    // chunk leaves nothing under it, and a scroller with nothing left to
    // scroll cannot lift the card to the top however it is asked to — which
    // is what made the landing look intermittent rather than broken.
    renderTimeline('/app/timeline?focus=banner-10')

    expect(cardCount()).toBe(20)
  })

  it('pads the end of the list so the last rows can still reach the top', () => {
    // Window 25 is the last of 25: no amount of revealing puts anything below
    // it, so the padding is the only thing that can give it room.
    renderTimeline('/app/timeline?focus=banner-25')

    expect(tailroom()).toHaveLength(1)
  })

  it('adds no padding when the list already runs on past the target', () => {
    renderTimeline('/app/timeline?focus=banner-10')

    // A screen of dead air under every deep link would be a worse bug than
    // the one the padding fixes.
    expect(tailroom()).toHaveLength(0)
  })

  it('reveals a target that sits far past the first infinite-scroll chunk', () => {
    // Window 25 is the last of 25 — two appends away under normal scrolling.
    renderTimeline('/app/timeline?focus=banner-25')

    expect(cardCount()).toBe(25)
    expect(screen.getByText(/2099\/1\/25 through/)).toBeInTheDocument()
  })

  it('shows the past half of the calendar when the target has already ended', () => {
    events = [...BASE_EVENTS, windowAt(99, '2020-01-01T22:00:00Z', '2020-02-01T21:59:59Z')]
    renderTimeline('/app/timeline?focus=banner-99')

    // The default view would have hidden the only card the link exists to reach.
    expect(cardCount()).toBe(1)
    expect(screen.getByText(/2020\/1\/1 through/)).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: /show current\/future events/i })
    ).toBeInTheDocument()
  })

  it('rings exactly the card that was linked to', () => {
    renderTimeline('/app/timeline?focus=banner-3')

    expect(highlighted()).toHaveLength(1)
  })

  it('scrolls the target into view once it has rendered', () => {
    // jsdom implements no scrollIntoView at all, which is why the component
    // guards the call — installing one here is what lets it run.
    const scrollIntoView = vi.fn()
    Element.prototype.scrollIntoView = scrollIntoView
    renderTimeline('/app/timeline?focus=banner-3')

    expect(scrollIntoView).toHaveBeenCalled()
    delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView
  })

  /**
   * Stand-ins for the three browser APIs the settle loop drives.
   *
   * jsdom has a real `requestAnimationFrame`, but it fires on a timer a test
   * would have to wait out; driving the queue by hand makes "one frame passed"
   * an assertion rather than a sleep. `getBoundingClientRect` is jsdom's
   * all-zero stub otherwise, i.e. a page that never shifts — precisely the one
   * condition under which this loop has nothing to do, so leaving it in place
   * would test nothing.
   *
   * Torn down from an afterEach rather than at the end of each test, so a
   * failing assertion can't leak a patched Element.prototype into the rest of
   * the file.
   */
  let harness: ReturnType<typeof installLayoutHarness> | null = null

  function installLayoutHarness() {
    const originalRect = Element.prototype.getBoundingClientRect
    const scrollIntoView = vi.fn()
    Element.prototype.scrollIntoView = scrollIntoView

    let top = 0
    Element.prototype.getBoundingClientRect = function (): DOMRect {
      return {
        top, y: top, bottom: 0, left: 0, right: 0, width: 0, height: 0, x: 0,
        toJSON: () => ({}),
      } as DOMRect
    }

    const queue: FrameRequestCallback[] = []
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => queue.push(cb))
    vi.stubGlobal('cancelAnimationFrame', () => {})

    return {
      scrollIntoView,
      /** Move the focused card, as an image loading above it would. */
      shiftTo(next: number) { top = next },
      /** Run whatever the loop queued for the next frame. */
      frame() {
        const pending = queue.splice(0, queue.length)
        act(() => { pending.forEach((cb) => cb(0)) })
      },
      restore() {
        Element.prototype.getBoundingClientRect = originalRect
        delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView
        vi.unstubAllGlobals()
      },
    }
  }

  afterEach(() => {
    harness?.restore()
    harness = null
  })

  it('scrolls instantly, so nothing can grow under a running animation', () => {
    harness = installLayoutHarness()
    renderTimeline('/app/timeline?focus=banner-3')

    // No `behavior: "smooth"`. A smooth scroll fixes its destination when it
    // is called, and lazy images above the target load *because* the animation
    // drags the viewport past them — so it always landed short.
    //
    // `start` rather than `center`: cards are tall enough that centring one
    // leaves its heading halfway down the screen.
    expect(harness.scrollIntoView).toHaveBeenCalledWith({ block: 'start' })
  })

  it('re-aligns the target when late content shifts it', () => {
    harness = installLayoutHarness()
    renderTimeline('/app/timeline?focus=banner-3')
    expect(harness.scrollIntoView).toHaveBeenCalledTimes(1)

    // An image above the target finishes decoding and pushes it down the page.
    harness.shiftTo(500)
    harness.frame()

    expect(harness.scrollIntoView).toHaveBeenCalledTimes(2)
  })

  it('stops correcting once the target holds still', () => {
    harness = installLayoutHarness()
    renderTimeline('/app/timeline?focus=banner-3')

    harness.frame()
    harness.frame()
    // Two stable frames is the exit condition, so by this third one the loop
    // must have queued nothing. One that never stops leaves the page twitching
    // and the reader unable to scroll away from the card.
    harness.frame()

    expect(harness.scrollIntoView).toHaveBeenCalledTimes(1)
  })

  it('gives up the moment the reader scrolls for themselves', () => {
    harness = installLayoutHarness()
    renderTimeline('/app/timeline?focus=banner-3')

    act(() => { window.dispatchEvent(new WheelEvent('wheel')) })
    harness.shiftTo(500)
    harness.frame()

    // Hauling the page back under someone who has taken over is just a
    // different way of losing their place.
    expect(harness.scrollIntoView).toHaveBeenCalledTimes(1)
  })

  it('opens on the page holding the target in paged mode', () => {
    localStorage.setItem('uma-planner-timeline-view', 'paged')
    renderTimeline('/app/timeline?focus=banner-25')

    expect(screen.getAllByText(/Page/)[0]).toHaveTextContent('Page 3 of 3')
  })

  it('hands the list back as soon as the reader uses a control', () => {
    localStorage.setItem('uma-planner-timeline-view', 'paged')
    renderTimeline('/app/timeline?focus=banner-25')

    fireEvent.click(screen.getAllByRole('button', { name: /previous/i })[0])

    // The focus target would otherwise keep forcing page 3 and make the button
    // look broken.
    expect(screen.getAllByText(/Page/)[0]).toHaveTextContent('Page 2 of 3')
    expect(highlighted()).toHaveLength(0)
  })

  it('renders the ordinary timeline for a focus it cannot resolve', () => {
    renderTimeline('/app/timeline?focus=banner-9999')

    expect(cardCount()).toBe(10)
    expect(highlighted()).toHaveLength(0)
  })

  it('ignores a malformed focus parameter rather than breaking the route', () => {
    renderTimeline('/app/timeline?focus=not-a-target')

    expect(cardCount()).toBe(10)
  })
})

/**
 * The month headings: "March 2099" before the first card of each month.
 *
 * The heading sits INSIDE its row, so the list keeps one child per row; the
 * keys, the scroll tripwire and the deep-link anchor all count on that.
 */
describe('Timeline month headings', () => {
  function monthHeadings(): string[] {
    return [...document.querySelectorAll('.tl-month')].map((h) => h.textContent ?? '')
  }

  it('puts one heading before the first card of each month, and none between cards of the same month', () => {
    // categorised() opens on day `id` of March 2099; the race in March too; the
    // scenario in May.
    events = [
      categorised(1, 'standard', ['A'], ['B']),
      categorised(2, 'standard', ['C'], ['D']),
      raceEvent(1, '20'),
    ]
    scenarios = [scenario(4, 'Grand Masters')]
    renderTimeline()

    expect(monthHeadings()).toEqual(['March 2099', 'May 2099'])
  })

  it('is a heading a screen reader can jump to, above the card it introduces', () => {
    events = [categorised(1, 'standard', ['A'], ['B'])]
    renderTimeline()

    const heading = screen.getByRole('heading', { level: 2, name: 'March 2099' })
    const row = heading.parentElement as HTMLElement
    // One row: the heading, then the card's wrapper.
    expect(row.children).toHaveLength(2)
    expect(row.firstElementChild).toBe(heading)
    expect(row.querySelector('.tl-card')).not.toBeNull()
  })

  it('keeps the list at one child per row, with or without a heading', () => {
    events = [
      categorised(1, 'standard', ['A'], ['B']),
      categorised(2, 'standard', ['C'], ['D']),
    ]
    renderTimeline()

    const rows = [...document.querySelectorAll('.tl-card')].map((card) => card.parentElement?.parentElement)
    expect(new Set(rows).size).toBe(2)
    // Only the first row carries the heading.
    expect(rows[0]?.querySelector('.tl-month')).not.toBeNull()
    expect(rows[1]?.querySelector('.tl-month')).toBeNull()
  })

  it('says the month again at the top of a filtered list', () => {
    events = [
      categorised(1, 'standard', ['A'], ['B']),
      categorised(2, 'rerun', ['C'], ['D']),
    ]
    renderTimeline()
    expect(monthHeadings()).toEqual(['March 2099'])

    // With the first card filtered away, the one left is now first, and says so.
    showJust('Rerun')
    expect(monthHeadings()).toEqual(['March 2099'])
    expect(document.querySelectorAll('.tl-card')).toHaveLength(1)
  })
})

describe('Timeline SR and R rate-ups', () => {
  /** A one-SSR support banner with SRs and Rs beside it, each with the display the API resolved. */
  function withRateUps(others: Array<[number, string, 1 | 2, 'named' | 'picture' | 'hidden']>) {
    const row = categorised(2, 'standard', ['Neo Universe'], ['Symboli Rudolf'])
    row.banner_supports[0].other_rate_ups = others.map(([id, name, rarity, display]) => ({
      ...card<SupportCard>(id, name), rarity, game_id: 20000 + id, display,
    }))
    events = [row]
  }

  it("draws a pictured SR as a tile beside the SSR, and lists the rest under the card", () => {
    withRateUps([[61, 'Gold Ship', 2, 'picture'], [91, 'Katsuragi Ace', 1, 'named']])
    renderTimeline()
    expect(screen.getByAltText('Gold Ship')).toBeInTheDocument()
    expect(screen.queryByAltText('Katsuragi Ace')).toBeNull()
    const row = screen.getByRole('region', { name: 'Also on rate-up' })
    expect(row).toHaveTextContent('R Katsuragi Ace')
    expect(row).not.toHaveTextContent('Gold Ship')
    // A link to the card's page that opens the card popup on a click.
    const link = screen.getByRole('link', { name: 'Katsuragi Ace' })
    expect(link).toHaveAttribute('href', '/app/cards/20091')
    expect(link).toHaveAttribute('data-hover-card', 'card:91')
  })

  it('leaves a hidden one off the Timeline, and draws no row with nothing to list', () => {
    withRateUps([[91, 'Katsuragi Ace', 1, 'hidden']])
    renderTimeline()
    expect(screen.queryByRole('region', { name: 'Also on rate-up' })).toBeNull()
    expect(screen.queryByText('Katsuragi Ace')).toBeNull()
  })

  it("finds the banner by a listed SR's name", () => {
    withRateUps([[56, 'Mejiro Dober', 2, 'named']])
    events = [...events, categorised(3, 'standard', ['Kitasan Black'])]
    renderTimeline()
    fireEvent.change(screen.getByPlaceholderText('Search characters or events...'), {
      target: { value: 'dober' },
    })
    expect(screen.getByAltText('Neo Universe')).toBeInTheDocument()
    expect(screen.queryByAltText('Kitasan Black')).toBeNull()
  })
})
