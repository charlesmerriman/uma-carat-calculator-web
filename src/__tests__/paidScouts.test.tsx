/**
 * Guaranteed scouts: the paid banners that aren't step-ups (utils/paidBanner.ts).
 * The step-ups' own numbers are pinned in their own files, which this change
 * left as they were.
 */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { BannerArt } from '../components/carat-calculator/BannerArt'
import { BannerRow } from '../components/carat-calculator/BannerRow'
import { bannerSelectWords } from '../components/carat-calculator/BannerSheetOption'
import { BannerTypeBadge } from '../components/carat-calculator/BannerTypeBadge'
import { setSimple } from '../components/carat-calculator/sim-show/simulatorView'
import { ScoutList } from '../components/selectors/ScoutList'
import { formatStepUpChip } from '../components/timeline/timelineShared'
import { DEFAULT_CONSTANTS } from '../constants/gameConstants'
import { projectBannerResources } from '../hooks/useBannerResources'
import { guestPlanToState } from '../services/guestPlanStore'
import type { GuestPlan, GuestPlanCatalogue } from '../services/guestPlanStore'
import { DEFAULT_GUEST_STATS } from '../services/guestMigration'
import { ownedCopiesOf } from '../test/ownedCopies'
import { TestQueryProvider } from '../test/TestQueryProvider'
import type { BannerStepUp, BannerTimeline, UserPlannedBanner, UserStats } from '../types'
import {
  bannerSearchTerms,
  bannersForRowType,
  comparePlannedBanners,
  plannedBannerTarget,
  plannedCountDate,
  plannedPaidPool,
} from '../utils/bannerHelpers'
import { bannerRowFigures } from '../utils/bannerRowFigures'
import { buildScoutChips } from '../utils/countChips'
import { applyScoutStrategy, getScoutCountStatus, paidCountText, paidKind, scoutGroups } from '../utils/paidBanner'
import { planTotalsLine } from '../utils/planTotals'

// The rows' dropdown, reduced to what these tests read: the chosen name and the
// options offered.
vi.mock('react-select', () => ({
  default: ({ value, options }: { value: { label: string } | null; options: { label: string }[] }) => (
    <div>
      <span data-testid="chosen">{value?.label ?? 'nothing'}</span>
      <span data-testid="offered">{options.map((option) => option.label).join('|')}</span>
    </div>
  ),
}))
afterEach(cleanup)

const day = (n: number, time: string): string => {
  const d = new Date()
  d.setUTCDate(d.getUTCDate() + n)
  return `${d.toISOString().split('T')[0]}T${time}Z`
}

const timeline = (startDay: number, endDay: number): BannerTimeline => ({
  id: 1,
  name: 'Window',
  banner_category: 'standard',
  start_date: day(startDay, '22:00:00'),
  end_date: day(endDay, '21:59:59'),
  is_predicted: false,
  jp_start_date: null,
  jp_end_date: null,
  global_start_date: null,
  global_end_date: null,
  schedule_offset_days: 0,
  applied_offset_days: 0,
  image: '',
})

const scoutBanner = (over: Partial<BannerStepUp> = {}): BannerStepUp => ({
  id: 1,
  kind: 'scout',
  banner_timeline: timeline(5, 15),
  anniversary_event: null,
  name: 'New Year Scouts',
  card_type: 'support',
  banner_count: 10,
  groups: '',
  max_steps: 10,
  jp_cutoff_date: null,
  image: null,
  admin_comments: '',
  order: 0,
  ...over,
})

const row = (scouts: number, banner = scoutBanner(), over: Partial<UserPlannedBanner> = {}): UserPlannedBanner =>
  ({ id: banner.id, number_of_pulls: scouts, reserved_copies: 0, banner_step_up: banner, ...over }) as UserPlannedBanner

const stats = (over: Partial<UserStats> = {}): UserStats => ({ ...DEFAULT_GUEST_STATS, daily_carat: false, ...over })

const project = (rows: UserPlannedBanner[], over: Partial<UserStats> = {}) =>
  projectBannerResources({
    userStatsData: stats(over),
    clubRankData: [],
    teamTrialsRankData: [],
    championsMeetingRankData: [],
    leagueOfHeroesRankData: [],
    userPlannedBannerData: rows,
    anniversaryEventData: [],
    userPlannedPurchaseData: [],
    incomeLedger: [],
    careerPeriods: [],
    constants: DEFAULT_CONSTANTS,
  }).rows

describe('what a scout costs', () => {
  const buy = (plannedScouts: number, paidCarats: number, bannerCount = 10) =>
    applyScoutStrategy({ plannedScouts, paidCarats, bannerCount, constants: DEFAULT_CONSTANTS })

  it('is the same price every time, and over-planning shows the shortfall', () => {
    expect(buy(1, 9000).caratsSpent).toBe(1500)
    expect(buy(5, 9000).caratsSpent).toBe(7500)
    // The plan's own example: 3 scouts with 4,000 paid carats is 500 short.
    expect(buy(3, 4000)).toMatchObject({ caratsSpent: 4500, paidCarats: -500, maxPossibleSteps: 2, chargeableSteps: 3 })
  })

  it('never charges for more than the batch sells', () => {
    expect(buy(9, 100_000, 2)).toMatchObject({ caratsSpent: 3000, maxPossibleSteps: 2, chargeableSteps: 2 })
  })

  it('buys nothing with nothing', () => {
    expect(buy(0, 0)).toMatchObject({ caratsSpent: 0, maxPossibleSteps: 0 })
    expect(buy(1, NaN).maxPossibleSteps).toBe(0)
  })
})

describe('a scout in the projection', () => {
  it('spends paid carats and leaves everything else alone', () => {
    const later = scoutBanner({ id: 2, banner_timeline: timeline(20, 30) })
    const [first, second] = project([row(3), row(0, later)], {
      current_carat: 30_000, current_paid_carat: 6000, support_ticket: 40,
    })
    expect(first).toMatchObject({ paidCaratsSpent: 4500, freeCaratsSpent: 0, ticketsSpent: 0, maxPossibleSteps: 4, chargeableSteps: 3 })
    expect(second.paidCarats).toBe(first.paidCarats - 4500)
    expect(second.supportTickets).toBe(first.supportTickets)
  })

  it('takes no copies, whatever the row still says', () => {
    const [first] = project([row(1, scoutBanner(), { reserved_copies: 2 })], { ssr_crystals: 5 })
    expect(first.reservedFunding).toEqual({ selectors: 0, crystals: 0, unfunded: 0 })
  })

  it('never counts past 30 days, and only then has a date of its own', () => {
    const long = scoutBanner({ banner_timeline: timeline(5, 60) })
    const date = plannedCountDate(row(1, long))
    expect(date?.toISOString().slice(0, 10)).toBe(day(35, '00:00:00').slice(0, 10))
    expect(plannedCountDate(row(1))).toBeNull()
    expect(plannedCountDate(row(1, long, { count_to: 'start' }))?.toISOString()).toBe(new Date(long.banner_timeline.start_date).toISOString())
    // Free pulls left over from the banner the row had before: a scout has none, so it is the cap again.
    expect(plannedCountDate(row(1, long, { count_to: 'free_pulls' }))).toEqual(date)
    // A step-up in the same window still counts to its end.
    expect(plannedCountDate(row(1, { ...long, kind: 'step_up' }))).toBeNull()
  })

  it('shows its cost and its own ceiling', () => {
    const planned = row(3)
    const [resources] = project([planned], { current_paid_carat: 4000 })
    const figures = bannerRowFigures(planned, resources, { tickets: true, paid: true }, true, new Date())
    expect(figures.countStatus).toBe('over')
    // The two carat boxes between them are every row's.
    const [cost, , , most] = figures.stats
    expect([cost.label, cost.value, most.label, most.value]).toEqual(['Cost', '4,500', 'Max Scouts', '2'])
  })
})

describe('the words and lists', () => {
  it('reads a banner with no kind as a step-up, as an older API sends it', () => {
    expect(paidKind({})).toBe('step_up')
    expect(paidKind(undefined)).toBe('step_up')
    expect(paidCountText(1, {})).toBe('1 step')
    expect(paidCountText(3, scoutBanner())).toBe('3 scouts')
  })

  it('has no round to stop part-way through', () => {
    expect([getScoutCountStatus(0, 2), getScoutCountStatus(1, 2), getScoutCountStatus(3, 2)]).toEqual(['neutral', 'ok', 'over'])
  })

  it('offers one scout more or fewer, and the limit once there is one', () => {
    expect(buildScoutChips(10).deltas.map((chip) => chip.next(0))).toEqual([0, 1])
    expect(buildScoutChips(10).presets.map((chip) => chip.label)).toEqual(['Limit 10'])
    expect(buildScoutChips(Infinity).presets).toEqual([])
  })

  it('splits the paid banners by pool, step-ups and scouts together', () => {
    const uma = scoutBanner({ id: 2, card_type: 'uma', kind: 'step_up' })
    const support = scoutBanner({ id: 3 })
    const catalogue = { umaBannerData: [], supportBannerData: [], stepUpBannerData: [uma, support] }
    expect(bannersForRowType('StepUp', catalogue, 'uma')).toEqual([uma])
    expect(bannersForRowType('StepUp', catalogue, 'support')).toEqual([support])
    expect(plannedPaidPool({ initialPaidPool: 'uma' })).toBe('uma')
    // The banner it holds wins over what it was staged for.
    expect(plannedPaidPool({ ...row(1), initialPaidPool: 'uma' })).toBe('support')
    expect(bannerSelectWords('StepUp', 'uma')).toEqual({ placeholder: 'Select a paid uma banner…', sheetTitle: 'Paid Uma Banners' })
    expect(bannerSelectWords('Support')).toEqual({ placeholder: 'Select a support banner…', sheetTitle: 'Support Banners' })
  })

  it('is found by its groups', () => {
    const banner = scoutBanner({ groups: 'Sprint, Mile, ' })
    expect(scoutGroups(banner)).toEqual(['Sprint', 'Mile'])
    expect(bannerSearchTerms(banner, 'StepUp')).toEqual(['Sprint', 'Mile'])
  })

  it('sorts after the step-ups of its window', () => {
    const rows = [
      row(1, scoutBanner({ id: 1 })),
      row(1, scoutBanner({ id: 2, card_type: 'uma' })),
      row(1, scoutBanner({ id: 3, kind: 'step_up' })),
    ]
    expect([...rows].sort(comparePlannedBanners).map((planned) => planned.id)).toEqual([3, 2, 1])
  })

  it('is counted apart from pulls and steps', () => {
    expect(planTotalsLine(230, 6, 3)).toBe('230 pulls, 6 steps, 3 scouts')
    expect(planTotalsLine(0, 0, 1)).toBe('1 scout')
    expect(planTotalsLine(0, 0)).toBe('0 pulls')
  })

  it('has its own part in the Timeline tag', () => {
    const scouts = [
      { kind: 'scout' as const, card_type: 'uma' as const, banner_count: 8 },
      { kind: 'scout' as const, card_type: 'support' as const, banner_count: 5 },
    ]
    expect(formatStepUpChip(scouts)).toBe('8 ★3 + 5 SSR Paid Scouts')
    expect(formatStepUpChip([{ card_type: 'uma', banner_count: 2 }, ...scouts])).toBe('2 ★3 Step-Up, 8 ★3 + 5 SSR Paid Scouts')
  })

  it('is listed on the campaign card with its count and groups', () => {
    render(<ScoutList scouts={[scoutBanner({ groups: 'Speed, Wit' })]} />)
    expect(screen.getByText('New Year Scouts')).toBeInTheDocument()
    expect(screen.getByText('10 scouts')).toBeInTheDocument()
    expect(screen.getByText('Speed, Wit')).toBeInTheDocument()
  })
})

describe('the row before and after a banner is picked', () => {
  it('says PAID until the pick makes it a step-up or a scout', () => {
    const { rerender } = render(<BannerTypeBadge type="StepUp" unpicked />)
    expect(screen.getByText('PAID')).toBeInTheDocument()
    rerender(<BannerTypeBadge type="StepUp" />)
    expect(screen.getByText('STEP UP')).toBeInTheDocument()
    rerender(<BannerTypeBadge type="StepUp" paid="scout" />)
    expect(screen.getByText('SCOUT')).toBeInTheDocument()
    // An empty uma row has always known what it is.
    rerender(<BannerTypeBadge type="Uma" unpicked />)
    expect(screen.getByText('UMA')).toBeInTheDocument()
  })

  it("draws a scout's pool without the campaign's cutoff, which is a step-up's", () => {
    const art = (banner: BannerStepUp) => (
      <BannerArt target={plannedBannerTarget(row(1, banner))} userStepUpSelectionData={[]} umaBannerData={[]} supportBannerData={[]} />
    )
    const { rerender } = render(art(scoutBanner({ jp_cutoff_date: '2023-07-31' })))
    expect(screen.getByText('SSR')).toBeInTheDocument()
    expect(screen.queryByText(/≤/)).toBeNull()
    rerender(art(scoutBanner({ jp_cutoff_date: '2023-07-31', kind: 'step_up' })))
    expect(screen.getByText(/≤/)).toBeInTheDocument()
  })
})

describe('a banner an editor hid', () => {
  const hidden = scoutBanner({ id: 9, name: 'Hidden Scouts' })

  it("still resolves a guest's row, which only holds its id", () => {
    const plan = {
      version: 1, savedAt: 0, stats: null, purchases: [], stepUpSelections: [], campaignNotes: [],
      banners: [{ number_of_pulls: 2, reserved_copies: 0, banner_uma: null, banner_support: null, banner_step_up: 9 }],
    } as unknown as GuestPlan
    const catalogue = {
      banner_uma_data: [], banner_support_data: [], banner_step_up_data: [], banner_step_up_hidden_data: [hidden],
      club_rank_data: [], team_trials_rank_data: [], champions_meeting_rank_data: [], league_of_heroes_rank_data: [],
    } as GuestPlanCatalogue
    expect(guestPlanToState(plan, catalogue).banners).toMatchObject([{ number_of_pulls: 2, banner_step_up: { id: 9 } }])
    // And without the second list it is what it always was: gone.
    expect(guestPlanToState(plan, { ...catalogue, banner_step_up_hidden_data: undefined }).banners).toEqual([])
  })

  it('is named on its row, counted, and offered to nobody', async () => {
    const planned = row(3, hidden)
    const [resources] = project([planned], { current_paid_carat: 6000 })
    render(
      <BannerRow
        plannedBanner={planned}
        userPlannedBannerData={[planned]}
        clubRankData={[]}
        teamTrialsRankData={[]}
        championsMeetingRankData={[]}
        userStatsData={stats({ current_paid_carat: 6000 })}
        umaBannerData={[]}
        supportBannerData={[]}
        userStepUpSelectionData={[]}
        stepUpBannerData={[scoutBanner({ id: 3, name: 'On Sale' }), scoutBanner({ id: 4, name: 'Uma Scouts', card_type: 'uma' })]}
        constants={DEFAULT_CONSTANTS}
        setUserPlannedBannerData={vi.fn()}
        onDelete={vi.fn()}
        pullSources={{ tickets: true, paid: true }}
        ownedCopies={ownedCopiesOf()}
        resources={resources}
      />,
      { wrapper: ({ children }) => <TestQueryProvider><MemoryRouter>{children}</MemoryRouter></TestQueryProvider> }
    )
    expect(screen.getAllByTestId('chosen')[0]).toHaveTextContent('Hidden Scouts')
    expect(screen.getAllByTestId('offered')[0].textContent).toBe('On Sale')
    // In place of odds, on both layouts, and no copies to reserve.
    expect(screen.getAllByText('3 guaranteed SSR')).toHaveLength(2)
    expect(screen.queryByText('Hide odds')).toBeNull()
    expect(screen.getAllByLabelText('Number of scouts')).toHaveLength(2)
    for (const field of screen.getAllByLabelText('Copies obtained without pulling')) expect(field).toBeDisabled()

    // Read off at once: the show over a run is simulatorShow.test.tsx's.
    setSimple(true)
    // Its simulator has no strip to end in and no card to name: the guaranteed ones, and what else came.
    fireEvent.click(document.querySelector('.lucide-sliders-horizontal')!.closest('button')!)
    fireEvent.click(screen.getAllByRole('button', { name: 'Simulate' })[0])
    const dialog = within(await screen.findByRole('dialog', { name: 'Simulated: Hidden Scouts' }))
    expect(dialog.getByText('3 guaranteed SSR')).toBeInTheDocument()
    vi.spyOn(Math, 'random').mockReturnValue(0.1)
    fireEvent.click(dialog.getByRole('button', { name: 'Pull all' }))
    expect(dialog.getByText('Pulls 10, 20, 30').parentElement).toHaveTextContent('SSR')
    expect(dialog.getByRole('heading', { name: 'SR 27' })).toBeInTheDocument()
    expect(dialog.queryByText('Simulated result')).toBeNull()
    setSimple(false)
    vi.restoreAllMocks()
  })
})
