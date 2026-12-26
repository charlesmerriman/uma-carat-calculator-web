/**
 * Admin mode's "JP dates" on the Timeline: a switch under the bar's Tools, off
 * by default and remembered, that shows when each banner, Champions Meeting
 * and League of Heroes ran on the JP server. A player's cards never change,
 * and the day is the JP one wherever the editor is.
 */
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { BannerTimelineForViewing, ChampionsMeeting, LeagueOfHeroes, TimelineEvent } from '../types'
import { clearAdminFlags, resetAdminModeStoreForTests, setAdminMode, setAdminView, useAdminView } from '../services/adminModeStore'
import SCHEMA from './fixtures/siteAdmin/schema.json'

vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }))

let events: TimelineEvent[] = []
vi.mock('../services/CalculatorContext', () => ({
  useCalculatorDataSafe: () => null,
  useCalculatorData: () => ({
    organizedTimelineData: events,
    userPlannedBannerData: [],
    umaBannerData: [],
    supportBannerData: [],
    stagedBanners: [],
    setStagedBanners: vi.fn(),
    scenarioData: [],
    anniversaryEventData: [],
    dailyLegendRaceData: [],
    storyEventData: [],
    optionalStoryEventData: [],
    legendRaceEventData: [],
  }),
}))

const { Timeline } = await import('../components/timeline/Timeline')
const { AdminBar } = await import('../components/admin/AdminBar')
const { AdminJpDates } = await import('../components/admin/AdminJpDates')
const { resetAdminJpDatesForTests } = await import('../components/admin/adminJpDates')

const KEY = 'uma-planner-admin-jp-dates'

// ── Fixtures: Global dates in 2099, so nothing here is "past" ────────────────

function banner(id: number, name: string, overrides: Partial<BannerTimelineForViewing> = {}): BannerTimelineForViewing {
  const side = { name: '', admin_comments: '', free_pulls: 0, is_recommended: false }
  const day = String(id).padStart(2, '0')
  return {
    id, name, banner_category: 'standard', event_type: 'banner_timeline',
    start_date: `2099-01-${day}T22:00:00Z`, end_date: `2099-02-${day}T21:59:59Z`, is_predicted: false, image: null,
    jp_start_date: null, jp_end_date: null,
    banner_umas: [{ ...side, id, umas: [{ id: id * 10, name, image: 'a.png', game_id: 100100 + id }] }],
    banner_supports: [], anniversary_event: null, banner_step_ups: [],
    ...overrides,
  } as unknown as BannerTimelineForViewing
}

const race = (event_type: 'champions_meeting' | 'league_of_heroes', name: string, start: string, end: string) => ({
  id: 1, name, event_type, cm_number: 1, loh_number: 1,
  start_date: '2099-03-01T22:00:00Z', end_date: '2099-03-10T21:59:59Z', is_predicted: true, image: null,
  jp_start_date: start, jp_end_date: end, track: 'Tokyo', surface_type: 'Turf', distance: 'Mile', length: '1600',
}) as unknown as ChampionsMeeting | LeagueOfHeroes

/** The launch card: two banners that opened together on Global and a week apart on JP. */
const OPERA = banner(1, 'T.M. Opera O', { jp_start_date: '2021-03-02T22:00:00Z', jp_end_date: '2021-03-09T21:59:59Z' })
const LAUNCH = banner(2, 'Special Week', {
  start_date: OPERA.start_date, jp_start_date: '2021-02-24T22:00:00Z', jp_end_date: '2021-03-02T21:59:59Z',
})
const BOURBON = banner(3, 'Mihono Bourbon', { jp_start_date: '2021-03-09T22:00:00Z', jp_end_date: '2021-03-18T21:59:59Z' })
const UNDATED = banner(4, 'No JP Dates')
// The early Champions Meetings are stored at midnight UTC, the League of Heroes like a banner.
const CM = race('champions_meeting', 'Taurus Cup', '2021-05-14T00:00:00Z', '2021-05-20T00:00:00Z')
const LOH = race('league_of_heroes', 'League of Heroes 1', '2023-05-12T22:00:00Z', '2023-05-21T21:59:59Z')

/** What AdminChrome does with these two: both only while Admin view is on. */
const Chrome = () => (useAdminView() ? <><AdminBar /><AdminJpDates /></> : null)
const Page = () => (useLocation().pathname === '/app/timeline' ? <div data-testid="page"><Timeline /></div> : <p>Elsewhere</p>)

const draw = (path = '/app/timeline') => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <MemoryRouter initialEntries={[path]}><Page /><Chrome /></MemoryRouter>
  </QueryClientProvider>,
)

const lines = () => [...document.querySelectorAll('.admin-jp')].map((line) => line.textContent)
/** The page's elements and words, without the inline styles the entrance animation is still writing. */
const markup = () => screen.getByTestId('page').innerHTML.replace(/ style="[^"]*"/g, '')
const card = (name: string) => screen.getAllByText(name)[0].closest<HTMLElement>('.tl-card')
async function press() {
  if (!screen.queryByRole('button', { name: 'JP dates' })) fireEvent.click(await screen.findByRole('button', { name: 'Tools' }))
  const row = screen.getByRole('button', { name: 'JP dates' })
  const was = row.getAttribute('aria-pressed')
  fireEvent.click(row)
  return was
}

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn(async (url: string) => ({
    ok: true, status: 200, json: async () => (String(url).includes('schema') ? SCHEMA : { checks: [], built_at: '' }),
  })))
  localStorage.clear()
  sessionStorage.clear()
  resetAdminModeStoreForTests()
  resetAdminJpDatesForTests()
  events = [OPERA, LAUNCH, BOURBON, UNDATED, CM, LOH]
  act(() => {
    setAdminMode(true)
    setAdminView(true)
  })
})

afterEach(() => {
  act(() => clearAdminFlags())
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

describe('JP dates on the Timeline', () => {
  it('is off until pressed, then remembered, and off again leaves the page as it was', async () => {
    draw()
    const before = markup()
    expect(lines()).toEqual([])
    expect(await press()).toBe('false')
    expect(lines()).toHaveLength(5)
    expect(localStorage.getItem(KEY)).toBe('true')
    expect(await press()).toBe('true')
    expect(markup()).toBe(before)
    expect(localStorage.getItem(KEY)).toBeNull()
  })

  // The Global dates follow the viewer's zone; the JP day must not. At 22:00 UTC it is
  // already the next day in Tokyo, and midnight UTC is still the day before in the US.
  it.each(['America/Los_Angeles', 'UTC', 'Asia/Tokyo'])('gives the JP day in %s, in both views', async (zone) => {
    vi.stubEnv('TZ', zone)
    localStorage.setItem(KEY, 'true')
    const expected = [
      'JP2021-03-02 to 2021-03-09', 'JP2021-02-24 to 2021-03-02', 'JP2021-03-09 to 2021-03-18',
      'JP2021-05-14 to 2021-05-20', 'JP2023-05-12 to 2023-05-21',
    ]
    const { unmount } = draw()
    await waitFor(() => expect(lines()).toEqual(expected))
    unmount()
    localStorage.setItem('uma-planner-timeline-compact', 'on')
    draw()
    await waitFor(() => expect(lines()).toEqual(expected))
  })

  it('gives each banner its own dates on a card whose banners ran apart on JP', async () => {
    localStorage.setItem(KEY, 'true')
    draw()
    await waitFor(() => expect(lines()).not.toEqual([]))
    const places = [...card('T.M. Opera O')!.querySelectorAll('.admin-jp')].map((line) => line.getAttribute('data-place'))
    expect(places).toEqual(['section', 'section'])
    expect(card('Mihono Bourbon')!.querySelector('.admin-jp')).toHaveAttribute('data-place', 'card')
  })

  it('shows nothing on a banner without JP dates', async () => {
    localStorage.setItem(KEY, 'true')
    draw()
    await waitFor(() => expect(lines()).not.toEqual([]))
    expect(card('No JP Dates')!.querySelector('.admin-jp')).toBeNull()
  })

  it('never reaches a player: nothing with Admin view off, though the switch was left on', async () => {
    localStorage.setItem(KEY, 'true')
    draw()
    await waitFor(() => expect(lines()).not.toEqual([]))
    act(() => setAdminView(false))
    expect(lines()).toEqual([])
    expect(screen.queryByRole('button', { name: 'Tools' })).toBeNull()
  })

  it("is the Timeline's own tool: no other page lists it", async () => {
    draw('/app/legend-races')
    await screen.findByText('Elsewhere')
    expect(screen.queryByRole('button', { name: 'Tools' })).toBeNull()
  })
})
