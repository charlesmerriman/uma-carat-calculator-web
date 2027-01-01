/**
 * A Timeline row draws again only when something it shows changed
 * (components/timeline/TimelineRowView.tsx), and it always does then.
 *
 * Two halves. The first counts draws: a press of a Stage button, or ten more
 * cards, must leave every other card alone. The second is the risk that comes
 * with skipping a draw, an old card left on screen: every input a card has is
 * changed here AFTER the first draw, one at a time, and the card must follow.
 * A new input belongs in the second half.
 */
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { useEffect, useMemo, useState } from 'react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { TIMELINE_FOCUS_HIGHLIGHT } from '../components/timeline/timelineShared'
import { DEFAULT_CONSTANTS } from '../constants/gameConstants'
import { resetAdminModeStoreForTests, setAdminMode, setAdminView, clearAdminFlags } from '../services/adminModeStore'
import { publishAdminTimelineEvents } from '../services/adminTimelineEvents'
import { AuthContext, type AuthContextType } from '../services/AuthContext'
import { CalculatorContext } from '../services/CalculatorContext'
import { DEFAULT_GUEST_STATS } from '../services/guestMigration'
import { forgetMotionMode, setMotionMode } from '../services/motionStore'
import { publishJpDatesDrawing } from '../services/jpDatesSlot'
import { TestQueryProvider } from '../test/TestQueryProvider'
import type {
  BannerStepUp, BannerSupport, BannerTimelineForViewing, ChampionsMeeting, ChampionsMeetingRank, DailyLegendRaceRelease,
  IncomeLedgerRow, LegendRaceEvent, Scenario, StoryEvent, UserPlannedBanner, UserStats,
} from '../types'
import type { CalculatorContextType } from '../types/calculator'

const { reveal, drawn } = vi.hoisted(() => {
  let latest: ((entries: Array<{ isIntersecting: boolean }>) => void) | null = null
  // Timeline.tsx looks for this once, at import.
  globalThis.IntersectionObserver = class {
    constructor(callback: typeof latest) { latest = callback }
    observe() {}
    unobserve() {}
    disconnect() {}
    takeRecords() { return [] }
  } as unknown as typeof IntersectionObserver
  return { reveal: () => latest?.([{ isIntersecting: true }]), drawn: [] as string[] }
})

vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }))

// One small part of every full card, and one of every compact row. Neither is
// memo'd, so each draws exactly as often as its card does, whatever the reason.
vi.mock('../components/timeline/CopyTimelineLink', async (original) => {
  const real = await original<typeof import('../components/timeline/CopyTimelineLink')>()
  return {
    CopyTimelineLink: (props: Parameters<typeof real.CopyTimelineLink>[0]) => {
      drawn.push(`${props.focus.kind}-${props.focus.id}`)
      return <real.CopyTimelineLink {...props} />
    },
  }
})
vi.mock('../components/timeline/CompactCard', async (original) => {
  const real = await original<typeof import('../components/timeline/CompactCard')>()
  return {
    ...real,
    CompactLine: (props: Parameters<typeof real.CompactLine>[0]) => {
      drawn.push(props.name)
      return <real.CompactLine {...props} />
    },
  }
})

const { Timeline } = await import('../components/timeline/Timeline')

// ── Fixtures ──────────────────────────────────────────────────────────────────

const pad = (n: number) => String(n).padStart(2, '0')
const card = (id: number, name: string, extra: object = {}) =>
  ({ id, name, image: `${name}.png`, admin_comments: '', recommendation: '', purpose: '', first_jp_date: null, ...extra })

function banner(id: number, start = `2099-01-${pad(id)}T22:00:00Z`, end = `2099-02-${pad(id)}T21:59:59Z`) {
  const side = { admin_comments: '', free_pulls: 0, is_recommended: false }
  return {
    id, name: `Window ${id}`, banner_category: 'standard', event_type: 'banner_timeline', start_date: start, end_date: end,
    is_predicted: false, jp_start_date: null, jp_end_date: null, image: null, anniversary_event: null, banner_step_ups: [],
    banner_umas: [{ ...side, id, name: `Uma banner ${id}`, umas: [card(id, `Uma ${id}`)] }],
    banner_supports: [{ ...side, id: id + 500, name: `Support banner ${id}`, support_cards: [card(id + 500, `Card ${id}`)] }],
  } as unknown as BannerTimelineForViewing
}

const CM = {
  id: 3, name: 'Taurus Cup', event_type: 'champions_meeting', cm_number: 3, start_date: '2099-01-10T00:00:00Z',
  end_date: '2099-01-17T00:00:00Z', is_predicted: false, jp_start_date: null, jp_end_date: null, image: null, track: null,
  surface_type: null, distance: null, length: null,
} as unknown as ChampionsMeeting

const PAYOUTS = [11, 12, 13, 14, 16].map((day) => `2099-01-${day}T00:00:00Z`)
const LEDGER = [{
  date: PAYOUTS[4], kind: 'champions_meeting', source_id: 3, name: 'CM', is_predicted: false, event_number: 3, carats: 0,
  uma_tickets: 0, support_tickets: 0, ssr_shards: 0, ssr_crystals: 0, sr_shards: 0, sr_crystals: 0,
  payouts: PAYOUTS, tickets_at: PAYOUTS[3], shards_at: PAYOUTS[3],
}] as IncomeLedgerRow[]
const rank = (id: number, name: string, finals: number) => ({
  id, name, income_amount: 800 + finals, uma_ticket_amount: 5, support_ticket_amount: 5, ssr_shard_amount: 0, sr_shard_amount: 0,
  day_amounts: [130, 130, 270, 270, finals], rewards: [], finals_league: 'graded', finals_group: 'A', finals_place: id,
}) as unknown as ChampionsMeetingRank
const RANKS = [rank(1, 'Champion', 2500), rank(2, 'Second', 1800)]

const storyEvent = (id: number, name: string, bannerId: number) => ({
  id, game_id: id, name, image: null, banner_timeline: bannerId, start_date: '2099-01-01T22:00:00Z', end_date: '2099-01-20T21:59:59Z',
  claim_end_date: null, is_predicted: false, applied_offset_days: 0, carat_amount: 100, uma_ticket_amount: 0,
  support_ticket_amount: 0, ssr_shard_amount: 0, sr_shard_amount: 0, cards: [],
}) as StoryEvent

const LEGEND = {
  id: 70, name: '16th Legend Race', image: null, start_date: '2099-01-02T22:00:00Z', end_date: '2099-01-08T14:59:59Z',
  is_predicted: false, carat_amount: 250, ssr_shard_amount: 0, sr_shard_amount: 0, banner_timeline: 2, on_timeline: true,
  races: [{ id: 1, uma_id: 56, name: 'Mejiro Palmer', game_id: null, portrait: null, image: null, start_date: '2099-01-02T22:00:00Z', end_date: null, carat_amount: 250, ssr_shard_amount: 0, sr_shard_amount: 0 }],
} as unknown as LegendRaceEvent

const RELEASE = {
  id: 4, name: 'Batch 4', start_date: '2099-01-01T22:00:00Z', banner_timeline: 1, is_predicted: false, umas: [card(56, 'Mejiro Palmer')],
} as unknown as DailyLegendRaceRelease

// ── The page, over a calculator the tests can change ──────────────────────────

type Data = Partial<CalculatorContextType>
let patch: (next: Data) => void
let setAccount: (account: object) => void

const windows = (count: number) => Array.from({ length: count }, (_, i) => banner(i + 1))
/** The planner's own record of each banner, which is what gets staged. */
const flat = (events: BannerTimelineForViewing[]) => ({
  organizedTimelineData: events,
  umaBannerData: events.flatMap((event) => (event.banner_umas ?? []).map((row) => ({ ...row, banner_timeline: event }))),
  supportBannerData: events.flatMap((event) => (event.banner_supports ?? []).map((row) => ({ ...row, banner_timeline: event }))),
}) as unknown as Data

const NOTHING = {
  userPlannedBannerData: [], scenarioData: [], anniversaryEventData: [], dailyLegendRaceData: [], storyEventData: [],
  optionalStoryEventData: [], legendRaceEventData: [], stepUpBannerData: [], calculationConstants: DEFAULT_CONSTANTS,
  incomeLedger: LEDGER, fullIncomeLedger: LEDGER, championsMeetingRankData: RANKS, leagueOfHeroesRankData: [],
  userLegendRaceMarkData: [],
}

function Page({ initial, url }: { initial: Data; url: string }) {
  const [data, setData] = useState<Data>(initial)
  const [stagedBanners, setStagedBanners] = useState<UserPlannedBanner[]>([])
  const [userStatsData, setUserStatsData] = useState<UserStats | null>({ ...DEFAULT_GUEST_STATS, champions_meeting_rank: 1 })
  const [account, setAccountState] = useState<object | null>(null)
  useEffect(() => {
    patch = (next) => act(() => {
      const { stagedBanners: staged, userStatsData: stats, ...rest } = next
      if (staged) setStagedBanners(staged)
      if (stats) setUserStatsData((prev) => ({ ...prev!, ...stats }))
      setData((prev) => ({ ...prev, ...rest }))
    })
    setAccount = (next) => act(() => setAccountState(next))
  }, [])
  const auth = useMemo(() => ({ isLoggedIn: false, account }) as unknown as AuthContextType, [account])
  // A new object on every draw, as the provider's is, of parts that keep theirs.
  const value = { ...NOTHING, ...data, stagedBanners, setStagedBanners, userStatsData, setUserStatsData } as unknown as CalculatorContextType
  return (
    <TestQueryProvider>
      <AuthContext.Provider value={auth}>
        <CalculatorContext.Provider value={value}>
          <MemoryRouter initialEntries={[url]}><Timeline /></MemoryRouter>
        </CalculatorContext.Provider>
      </AuthContext.Provider>
    </TestQueryProvider>
  )
}

function draw(events: unknown[] = windows(3), more: Data = {}, { url = '/app/timeline', compact = false } = {}) {
  if (compact) localStorage.setItem('uma-planner-timeline-compact', 'on')
  render(<Page initial={{ ...flat(events as BannerTimelineForViewing[]), ...more }} url={url} />)
  drawn.length = 0
}

const rowEls = () => [...document.querySelectorAll<HTMLElement>('[data-row-key]')]
const rowOf = (text: string) => {
  const found = rowEls().find((element) => element.textContent?.includes(text))
  expect(found, `no row with ${text}`).toBeDefined()
  return found!
}
/** The two buttons of a card: its uma banner's, then its support banner's. */
const stageButtons = (text: string) => within(rowOf(text)).getAllByRole('button', { name: /stage|calculator|ended/i })
const search = (value: string) =>
  fireEvent.change(screen.getByPlaceholderText('Search characters or events...'), { target: { value } })

beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
  resetAdminModeStoreForTests()
})
afterEach(() => {
  act(() => {
    clearAdminFlags()
    publishAdminTimelineEvents(null)
    publishJpDatesDrawing(null)
  })
  vi.useRealTimers()
  forgetMotionMode()
})

// ── How often ─────────────────────────────────────────────────────────────────

describe('a row is left alone', () => {
  it('when another card is staged', () => {
    draw(windows(10))
    const before = rowEls()
    fireEvent.click(stageButtons('Uma 4')[0])
    expect(stageButtons('Uma 4')[0]).toHaveTextContent('Already staged')
    expect(drawn).toEqual(['banner-4'])
    expect(rowEls()).toEqual(before)
  })

  it('when ten more arrive', () => {
    draw(windows(25))
    const before = rowEls()
    expect(before).toHaveLength(10)
    act(reveal)
    expect(rowEls()).toHaveLength(20)
    // The same ten elements, and only the new ten drawn.
    expect(rowEls().slice(0, 10)).toEqual(before)
    expect(drawn).toEqual(Array.from({ length: 10 }, (_, i) => `banner-${i + 11}`))
  })

  it('when a compact row is staged or opened', () => {
    draw(windows(6), {}, { compact: true })
    fireEvent.click(stageButtons('Uma 2')[0])
    expect(new Set(drawn).size).toBe(1)
    drawn.length = 0
    fireEvent.click(within(rowOf('Uma 5')).getByRole('button', { name: /^Show more/ }))
    expect(drawn).toEqual(['banner-5'])
  })

  it('with the animations too, whose code arrives after the list', async () => {
    act(() => setMotionMode('normal'))
    draw(windows(6), {}, { compact: true })
    await waitFor(() => expect(document.querySelector('.tl-readout [data-figure]')).not.toBeNull())
    expect(drawn).toEqual([])
    fireEvent.click(stageButtons('Uma 2')[0])
    expect(new Set(drawn).size).toBe(1)
    drawn.length = 0
    fireEvent.click(within(rowOf('Uma 5')).getByRole('button', { name: /^Show more/ }))
    expect(drawn).toEqual(['banner-5'])
  })

  it('when the calculator changes something no card shows', () => {
    draw([...windows(4), CM], { userPlannedBannerData: [] })
    patch({ saveStatus: 'saving' } as unknown as Data)
    expect(drawn).toEqual([])
  })

  it('keeps its element when a search or a filter changes the rows around it', () => {
    draw(windows(8))
    const kept = rowOf('Uma 5')
    search('Uma 5')
    expect(rowEls()).toEqual([kept])
    search('')
    expect(rowOf('Uma 5')).toBe(kept)
  })
})

// ── What a skipped draw must never hide ───────────────────────────────────────

describe('a banner card follows', () => {
  it('its uma and its support banner being staged, then planned, then neither', () => {
    draw()
    const labels = () => stageButtons('Uma 2').map((button) => button.textContent)
    fireEvent.click(stageButtons('Uma 2')[1])
    expect(labels()).toEqual(['Stage banner', 'Already staged'])
    patch({ userPlannedBannerData: [{ id: 1, banner_uma: { id: 2 }, number_of_pulls: 0 }] as unknown as UserPlannedBanner[], stagedBanners: [] })
    expect(labels()).toEqual(['Already in calculator', 'Stage banner'])
    patch({ userPlannedBannerData: [] })
    expect(labels()).toEqual(['Stage banner', 'Stage banner'])
  })

  it('the banner data its button stages from', () => {
    draw(windows(2), { umaBannerData: [] })
    fireEvent.click(stageButtons('Uma 1')[0])
    expect(stageButtons('Uma 1')[0]).toHaveTextContent('Stage banner')
    patch(flat(windows(2)))
    fireEvent.click(stageButtons('Uma 1')[0])
    expect(stageButtons('Uma 1')[0]).toHaveTextContent('Already staged')
  })

  it('its paid banner pictures', () => {
    const event = { ...banner(1), banner_step_ups: [{ id: 9, kind: 'scout', name: 'Uma Scouts', card_type: 'uma', banner_count: 2 }] }
    draw([event])
    expect(screen.queryByRole('button', { name: /mile/i })).toBeNull()
    patch({
      stepUpBannerData: [{
        id: 9, kind: 'scout', name: 'Uma Scouts', card_type: 'uma', banner_count: 2, order: 1, max_steps: 2, image: null,
        banner_timeline: { id: 1, start_date: event.start_date, end_date: event.end_date }, anniversary_event: 14, jp_cutoff_date: null,
        admin_comments: '', game_banners: [{ id: 1, game_id: 50201, label: 'Mile', image: '/mile.webp', card_game_ids: [] }],
      }] as unknown as BannerStepUp[],
    })
    expect(screen.getByRole('button', { name: /mile/i })).toBeInTheDocument()
  })

  it("the rates of its SRs: the planner's record of the banner, and the constants", () => {
    const event = banner(1)
    const others = [{ ...card(61, 'Gold Ship'), rarity: 2, game_id: 20061, display: 'named' }]
    event.banner_supports[0].other_rate_ups = others as unknown as BannerSupport['other_rate_ups']
    draw([event])
    const row = () => screen.getByRole('region', { name: 'Also on rate-up' }).textContent
    expect(row()).toContain('Gold Ship 2.25%')
    patch({ calculationConstants: { ...DEFAULT_CONSTANTS, support_rate_up_rate_2: 0.01 } })
    expect(row()).toContain('Gold Ship 1%')
    const full = flat([event]).supportBannerData as BannerSupport[]
    patch({ supportBannerData: [{ ...full[0], rate_overrides: { 61: 0.015 } }] as unknown as BannerSupport[] })
    expect(row()).toContain('Gold Ship 1.5%')
  })

  it('its events: the filter, new data, and the ones only Admin view shows', () => {
    draw(windows(2), { storyEventData: [storyEvent(1, 'Teatime', 1)], legendRaceEventData: [LEGEND] })
    expect(rowOf('Uma 1')).toHaveTextContent('Teatime')
    expect(rowOf('Uma 2')).toHaveTextContent('16th Legend Race')
    fireEvent.click(screen.getByRole('button', { name: /^filter events/i }))
    fireEvent.click(screen.getByRole('checkbox', { name: 'Story events' }))
    expect(rowOf('Uma 1')).not.toHaveTextContent('Teatime')
    fireEvent.click(screen.getByRole('checkbox', { name: 'Story events' }))
    patch({ storyEventData: [storyEvent(1, 'Renamed', 1)], legendRaceEventData: [] })
    expect(rowOf('Uma 1')).toHaveTextContent('Renamed')
    expect(rowOf('Uma 2')).not.toHaveTextContent('16th Legend Race')
    act(() => publishAdminTimelineEvents({ hidden: [storyEvent(2, 'Kept back', 1)], setShown: vi.fn(), startFrom: vi.fn() }))
    expect(rowOf('Uma 1')).toHaveTextContent('Kept back')
  })

  it('the umas marked on Legend Races, and the batch that joins with it', () => {
    draw(windows(2), { legendRaceEventData: [LEGEND] })
    expect(document.body).not.toHaveTextContent('marked')
    patch({ dailyLegendRaceData: [RELEASE] })
    expect(rowOf('Uma 1')).toHaveTextContent('1 uma joins Daily Legend Races')
    patch({ userLegendRaceMarkData: [56] })
    expect(rowOf('Uma 1')).toHaveTextContent('1 marked')
    expect(rowOf('Uma 2')).toHaveTextContent('marked')
    patch({ userLegendRaceMarkData: [] })
    expect(document.body).not.toHaveTextContent('marked')
  })

  it('the account, once it loads: a favorite gets its frame', () => {
    draw()
    expect(document.querySelectorAll('[data-oshi]')).toHaveLength(0)
    setAccount({ oshis: [], oshi_slots: 1, oshi_uma_ids: [2] })
    expect(rowOf('Uma 2').querySelectorAll('[data-oshi]')).toHaveLength(1)
    expect(document.querySelectorAll('[data-oshi]')).toHaveLength(1)
  })

  it('Admin view and its JP dates', () => {
    draw()
    act(() => { setAdminMode(true); setAdminView(true) })
    expect(rowOf('Uma 1').querySelector('[data-admin="banneruma:1"]')).not.toBeNull()
    act(() => publishJpDatesDrawing(() => <i>JP dates here</i>))
    expect(rowOf('Uma 1')).toHaveTextContent('JP dates here')
    act(() => { publishJpDatesDrawing(null); clearAdminFlags() })
    expect(rowOf('Uma 1')).not.toHaveTextContent('JP dates here')
    expect(document.querySelector('[data-admin]')).toBeNull()
  })

  it('its month heading, when the row that opened the month goes', () => {
    draw(windows(3))
    expect(rowOf('Uma 3')).not.toHaveTextContent('January 2099')
    search('Uma 3')
    expect(rowOf('Uma 3')).toHaveTextContent('January 2099')
  })

  it('a deep link being answered: the ring goes', () => {
    draw(windows(3), {}, { url: '/app/timeline?focus=banner-2' })
    const ring = () => rowEls().map((element) => element.querySelector('.tl-card')?.className.includes(TIMELINE_FOCUS_HIGHLIGHT))
    expect(ring()).toEqual([false, true, false])
    search('Uma')
    expect(ring()).toEqual([false, false, false])
  })
})

describe('a race card follows', () => {
  const race = () => rowOf('Taurus Cup')
  const taking = () => within(race()).queryByRole('checkbox', { name: 'Taking part in Taurus Cup' })

  it('taking part, on the card and from the planner', () => {
    draw([banner(1), CM])
    fireEvent.click(taking()!)
    expect(race()).toHaveTextContent('carats left out')
    patch({ userStatsData: { skipped_race_events: {} } as UserStats })
    expect(taking()).toBeChecked()
    expect(race()).not.toHaveTextContent('carats left out')
  })

  it('the finish picked, what finishes pay, and the logged amounts on the ledger', () => {
    draw([CM])
    expect(race()).toHaveTextContent('3,300')
    patch({ userStatsData: { champions_meeting_rank: 2 } as UserStats })
    expect(race()).toHaveTextContent('2,600')
    patch({ championsMeetingRankData: [RANKS[0], rank(2, 'Second', 1900)] })
    expect(race()).toHaveTextContent('2,700')
    patch({ incomeLedger: [{ ...LEDGER[0], logged_carats: [100, null, null, null, null] }] as unknown as IncomeLedgerRow[] })
    expect(race()).toHaveTextContent('2,670')
  })

  it('the full ledger, which says whether there is a payout to skip', () => {
    draw([CM])
    expect(taking()).not.toBeNull()
    patch({ fullIncomeLedger: [] })
    expect(taking()).toBeNull()
  })

  it('the clock: once the payout is behind, the next draw of the list drops the switch', () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2099-01-15T12:00:00Z'))
    draw([banner(1), CM])
    expect(taking()).not.toBeNull()
    vi.setSystemTime(new Date('2099-01-17T01:00:00Z'))
    fireEvent.click(stageButtons('Uma 1')[0])
    expect(taking()).toBeNull()
  })
})

describe('a compact row follows', () => {
  it('its own banners being staged, and being opened and folded', () => {
    draw(windows(3), {}, { compact: true })
    fireEvent.click(stageButtons('Uma 2')[0])
    expect(stageButtons('Uma 2')[0]).toHaveTextContent('Staged')
    fireEvent.click(within(rowOf('Uma 2')).getByRole('button', { name: /^Show more/ }))
    expect(stageButtons('Uma 2')[0]).toHaveTextContent('Already staged')
    fireEvent.click(within(rowOf('Uma 2')).getByRole('button', { name: /^Show less/ }))
    expect(within(rowOf('Uma 2')).queryByRole('button', { name: /^Show less/ })).toBeNull()
  })

  it('the search, which names the SR it found, by a nickname too', () => {
    const event = banner(1)
    event.banner_supports[0].other_rate_ups = [
      { ...card(61, 'Gold Ship'), rarity: 2, game_id: 20061, display: 'named', character_id: 1007 },
    ] as unknown as BannerSupport['other_rate_ups']
    draw([event, banner(2)], {}, { compact: true })
    expect(rowOf('Uma 1')).not.toHaveTextContent('Gold Ship')
    search('gold')
    expect(rowOf('Uma 1')).toHaveTextContent('SR Gold Ship')
    search('Uma 1')
    expect(rowOf('Uma 1')).not.toHaveTextContent('Gold Ship')
    search('golshi')
    expect(rowEls()).toHaveLength(0)
    patch({ characterNicknames: { 1007: ['Golshi'] } })
    expect(rowOf('Uma 1')).toHaveTextContent('SR Gold Ship')
  })

  it('its place in the Running now block, and the full view being switched back on', () => {
    const open = (id: number) => banner(id, '2020-01-01T22:00:00Z', `2099-02-${pad(id)}T21:59:59Z`)
    const places = () => rowEls().map((element) => element.dataset.place)
    draw([open(1), { ...open(2), start_date: '2020-01-02T22:00:00Z' }, banner(3)], {}, { compact: true })
    const before = places()
    expect(before[0]).toBe('first')
    search('Uma 2')
    expect(places()).not.toContain(before[1])
    search('')
    fireEvent.click(screen.getByRole('button', { name: 'Full view' }))
    expect(places()).toEqual([undefined, undefined, undefined])
    expect(document.querySelector('.tl-mini')).toBeNull()
  })

  it('a marker sharing the list stays put while a card is staged', () => {
    const scenario = { id: 1, name: 'Grand Live', image: null, banner_timeline: null, start_date: '2099-01-02T22:00:00Z', is_predicted: false, applied_offset_days: 0 }
    draw(windows(2), { scenarioData: [scenario] as unknown as Scenario[] })
    fireEvent.click(stageButtons('Uma 2')[0])
    expect(drawn).toEqual(['banner-2'])
  })
})
