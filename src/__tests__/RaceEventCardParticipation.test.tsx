import { useEffect, useState } from 'react'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest'
import { MemoryRouter } from 'react-router-dom'
import { RaceEventCard } from '../components/timeline/RaceEventCard'
import { DEFAULT_CONSTANTS } from '../constants/gameConstants'
import { AuthContext, type AuthContextType } from '../services/AuthContext'
import { CalculatorContext } from '../services/CalculatorContext'
import { TestQueryProvider } from '../test/TestQueryProvider'
import { DEFAULT_GUEST_STATS } from '../services/guestMigration'
import { useProjectionLedger } from '../hooks/useProjectionLedger'
import { createIncomeProjection } from '../utils/incomeProjection'
import type { CalculatorContextType, ChampionsMeeting, ChampionsMeetingRank, UserStats } from '../types'
import type { IncomeLedgerRow } from '../types/ledger'
import type { PvpRun } from '../types/pvpRun'

/**
 * The "taking part" switch on a race card: drawn while the event's payout is
 * still ahead, and flipping it writes the skip onto the stats block, which is
 * the only thing the projection reads (utils/raceParticipation). The "Your
 * rewards" panel beside it (hooks/useRaceRewards) shares its bounds.
 */

const meeting = (id: number, end: string): ChampionsMeeting => ({
  id,
  name: `Champions Meeting ${id}`,
  event_type: 'champions_meeting',
  cm_number: id,
  start_date: '2099-01-10T00:00:00Z',
  end_date: end,
  is_predicted: false,
  jp_start_date: null,
  jp_end_date: null,
  global_start_date: '2099-01-10T00:00:00Z',
  global_end_date: end,
  schedule_offset_days: 0,
  applied_offset_days: 0,
  image: null,
  track: null,
  surface_type: null,
  distance: null,
  length: null,
  track_condition: null,
  season: null,
  weather: null,
  direction: null,
} as unknown as ChampionsMeeting)

const ledgerRow = (id: number, date: string): IncomeLedgerRow => ({
  date,
  kind: 'champions_meeting',
  source_id: id,
  name: 'CM',
  is_predicted: false,
  event_number: id,
  carats: 0,
  uma_tickets: 0,
  support_tickets: 0,
  ssr_shards: 0,
  ssr_crystals: 0,
  sr_shards: 0,
  sr_crystals: 0,
})

// A CM that pays day by day (backend race_payouts.py): days 1 to 4, then the
// finals; tickets with day 4.
const PAYOUTS = [
  '2099-01-11T00:00:00Z', '2099-01-12T00:00:00Z', '2099-01-13T00:00:00Z',
  '2099-01-14T00:00:00Z', '2099-01-16T00:00:00Z',
]

// One far-future CM and one long past, so the test never depends on today,
// and a far-future one with its payout days.
const LEDGER = [
  ledgerRow(1, '2099-01-16T00:00:00Z'),
  ledgerRow(2, '2001-01-16T00:00:00Z'),
  { ...ledgerRow(3, PAYOUTS[4]), payouts: PAYOUTS, tickets_at: PAYOUTS[3], shards_at: PAYOUTS[3] },
  // A meeting with ticket amounts (CM 5 on), paying on the same days.
  { ...ledgerRow(23, PAYOUTS[4]), payouts: PAYOUTS, tickets_at: PAYOUTS[3], shards_at: PAYOUTS[3] },
]

const CHAMPION = {
  id: 1,
  name: 'Champion',
  income_amount: 3300,
  uma_ticket_amount: 5,
  support_ticket_amount: 5,
  ssr_shard_amount: 0,
  sr_shard_amount: 0,
  day_amounts: [130, 130, 270, 270, 2500],
  rewards: [],
  finals_league: 'graded',
  finals_group: 'A',
  finals_place: 1,
} as ChampionsMeetingRank
const SECOND = {
  ...CHAMPION,
  id: 2,
  name: 'Second',
  income_amount: 2400,
  uma_ticket_amount: 4,
  support_ticket_amount: 4,
  day_amounts: [130, 130, 170, 170, 1800],
  finals_place: 2,
} as ChampionsMeetingRank

let latestStats: UserStats | null = null

interface CardProps { event: ChampionsMeeting; stats?: Partial<UserStats>; mainResources?: boolean }

const RANKS = [CHAMPION, SECOND]
let projectionLedger: IncomeLedgerRow[] = []

// The provider's part: the full ledger, and the projection's made from it by the same hook.
function Card({ event, stats: initial, mainResources = true }: CardProps) {
  const [stats, setStats] = useState<UserStats | null>({ ...DEFAULT_GUEST_STATS, ...initial })
  // Reported after render, where the test reads it.
  const incomeLedger = useProjectionLedger(LEDGER, stats, mainResources, DEFAULT_CONSTANTS, RANKS)
  useEffect(() => {
    latestStats = stats
    projectionLedger = incomeLedger
  }, [stats, incomeLedger])
  const value = {
    userStatsData: stats,
    setUserStatsData: setStats,
    incomeLedger,
    fullIncomeLedger: LEDGER,
    calculationConstants: DEFAULT_CONSTANTS,
    championsMeetingRankData: RANKS,
    leagueOfHeroesRankData: [],
  } as unknown as CalculatorContextType
  return (
    <CalculatorContext.Provider value={value}>
      <MemoryRouter>
        <RaceEventCard event={event} today={new Date('2099-01-01T00:00:00Z')} />
      </MemoryRouter>
    </CalculatorContext.Provider>
  )
}

function Harness({ signedIn = false, ...card }: CardProps & { signedIn?: boolean }) {
  return (
    <TestQueryProvider>
      <AuthContext.Provider value={{ isLoggedIn: signedIn } as AuthContextType}>
        <Card {...card} />
      </AuthContext.Provider>
    </TestQueryProvider>
  )
}

describe('RaceEventCard taking-part switch', () => {
  it('defaults to taking part, and switching off records the skip', () => {
    render(<Harness event={meeting(1, '2099-01-17T00:00:00Z')} />)
    const toggle = screen.getByRole('checkbox', { name: 'Taking part in Champions Meeting 1' })
    expect(toggle).toBeChecked()
    expect(screen.queryByText(/skipping this one/)).toBeNull()

    fireEvent.click(toggle)
    expect(latestStats?.skipped_race_events).toEqual({ champions_meeting: [1] })
    expect(toggle).not.toBeChecked()
    expect(screen.getByText(/skipping this one/)).toBeInTheDocument()

    fireEvent.click(toggle)
    expect(latestStats?.skipped_race_events).toEqual({})
  })

  it('is not drawn once the payout is behind the projection', () => {
    render(<Harness event={meeting(2, '2001-01-17T00:00:00Z')} />)
    expect(screen.queryByRole('checkbox')).toBeNull()
  })

  it('is not drawn outside the calculator provider', () => {
    render(
      <MemoryRouter>
        <RaceEventCard event={meeting(1, '2099-01-17T00:00:00Z')} today={new Date('2099-01-01T00:00:00Z')} />
      </MemoryRouter>,
      { wrapper: TestQueryProvider }
    )
    expect(screen.queryByRole('checkbox')).toBeNull()
  })
})

describe('RaceEventCard rewards panel', () => {
  it('lists what the event pays at the chosen finish, and shows it left out once skipped', () => {
    render(<Harness event={meeting(3, '2099-01-17T00:00:00Z')} stats={{ champions_meeting_rank: 1 }} />)
    expect(screen.getByText('Your Rewards')).toBeInTheDocument()
    expect(screen.getByText('carats as Champion')).toBeInTheDocument()
    expect(screen.getByText('3,300')).toBeInTheDocument()
    const days = within(screen.getByRole('list', { name: 'Carats by payout day' })).getAllByRole('listitem')
    expect(days.map((day) => day.textContent?.match(/\+[\d,]+$/)?.[0])).toEqual(['+130', '+130', '+270', '+270', '+2,500'])
    expect(screen.getByText('5 uma, 5 support')).toBeInTheDocument()
    // This rank pays no shards, so there is no shards line.
    expect(screen.queryByText(/Shards:/)).toBeNull()

    fireEvent.click(screen.getByRole('checkbox', { name: 'Taking part in Champions Meeting 3' }))
    expect(screen.getByText('carats left out')).toBeInTheDocument()
  })

  it('is not drawn with no finish picked', () => {
    render(<Harness event={meeting(3, '2099-01-17T00:00:00Z')} />)
    expect(screen.getByRole('checkbox')).toBeInTheDocument()
    expect(screen.queryByText('Your Rewards')).toBeNull()
  })

  it('is not drawn once the payout is behind the projection', () => {
    render(<Harness event={meeting(2, '2001-01-17T00:00:00Z')} stats={{ champions_meeting_rank: 1 }} />)
    expect(screen.queryByText('Your Rewards')).toBeNull()
  })
})

// What the days earned is runCarats.test.ts's; here, which boxes show it.
describe('RaceEventCard rewards panel with CM Runs logged', () => {
  const CM = meeting(23, '2099-01-17T00:00:00Z')
  const ticket = (day: number, number: number, wins: number | null): PvpRun => ({
    kind: 'cm', event: 23, stage: 'day', day, ticket: number, runners: [],
    races: wins === null ? [] : [1, 2, 3, 4, 5].map((race) => ({ race, winner: race <= wins ? 0 : null })),
    finals_group: '', placement: null, note: '', skipped: wins === null, team: null, updated_at: '',
  })
  const day = (number: number, wins: Array<number | null>) => wins.map((count, index) => ticket(number, index + 1, count))
  const final = (extra: Partial<PvpRun>): PvpRun => ({ ...ticket(1, 1, null), skipped: false, stage: 'final', day: null, ticket: null, finals_league: 'graded', round_two_group: 'A', ...extra })
  // Day 1 is 120, Day 2 is 120, Day 3 is 295, and Day 4 has one ticket to log.
  const DAYS = [...day(1, [5, 4, 3, null]), ...day(2, [5, 4, 4, 2]), ...day(3, [4, 3, 3, 5]), ...day(4, [3, 4, 2])]

  let runs: PvpRun[] = []
  const fetchMock = vi.fn()
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    fetchMock.mockImplementation(async () => new Response(JSON.stringify(runs), { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
    fetchMock.mockReset()
  })

  const boxes = () => within(screen.getByRole('list', { name: 'Carats by payout day' })).getAllByRole('listitem')
  const amounts = () => boxes().map((box) => box.textContent?.match(/([+−][\d,]+|–)$/)?.[0])
  const heading = () => screen.getByText('Your Rewards').parentElement!.nextElementSibling!.textContent
  const faded = () => boxes().map((box) => box.className.includes('opacity-50'))
  // On Day 3's payout day: the first two are behind the projection.
  const DURING = '2099-01-13T12:00:00Z'
  const AFTER = '2099-02-01T00:00:00Z'

  it('shows what a logged day earned, unfaded, and keeps the rest typical', async () => {
    vi.setSystemTime(new Date(DURING))
    // Day 2 isn't fully logged. Day 3 is, and the planner still counts its payout, as logged.
    runs = [...day(1, [5, 4, 3, null]), ...day(2, [5, 4, 4]), ...day(3, [4, 3, 3, 5]), final({})]
    render(<Harness signedIn event={CM} stats={{ champions_meeting_rank: 1 }} />)
    await waitFor(() => expect(amounts()).toEqual(['+120', '+130', '+295', '+270', '+2,500']))
    expect(faded()).toEqual([false, true, false, false, false])
    expect(within(boxes()[0]).getByLabelText('Paid')).toBeInTheDocument()
    expect(screen.getByText('3,315')).toBeInTheDocument()
    expect(screen.getByText('carats as Champion')).toBeInTheDocument()
    expect(screen.getByRole('checkbox')).toBeInTheDocument()
  })

  it('ignores the log on an event the player is not taking part in', async () => {
    vi.setSystemTime(new Date(DURING))
    runs = [...DAYS, final({})]
    render(<Harness signedIn event={CM} stats={{ champions_meeting_rank: 1, skipped_race_events: { champions_meeting: [23] } }} />)
    await waitFor(() => expect(fetchMock).toHaveBeenCalled())
    await waitFor(() => expect(amounts()).toEqual(['+130', '+130', '+270', '+270', '+2,500']))
    expect(screen.getByText('carats left out')).toBeInTheDocument()
  })

  it('keeps the panel on a finished event that was logged, with a dash on a day that is not whole', async () => {
    vi.setSystemTime(new Date(AFTER))
    runs = [...DAYS, final({ finals_group: 'A', placement: 2 })]
    // No finish picked: it shows only what was logged.
    render(<Harness signedIn event={CM} />)
    expect(await screen.findByText('carats earned')).toBeInTheDocument()
    expect(screen.getByText('2,335')).toBeInTheDocument()
    expect(amounts()).toEqual(['+120', '+120', '+295', '–', '+1,800'])
    expect(faded()).toEqual([false, false, false, false, false])
    expect(screen.getByText('4 uma, 4 support')).toBeInTheDocument()
    // The switch keeps its own rule.
    expect(screen.queryByRole('checkbox')).toBeNull()
  })

  it('shows 0 and no tickets for a missed Finals', async () => {
    vi.setSystemTime(new Date(AFTER))
    runs = [...DAYS, final({ missed_finals: true })]
    render(<Harness signedIn event={CM} />)
    expect(await screen.findByText('carats earned')).toBeInTheDocument()
    expect(screen.getByText('535')).toBeInTheDocument()
    expect(amounts()).toEqual(['+120', '+120', '+295', '–', '+0'])
    expect(screen.queryByText(/Tickets:/)).toBeNull()
  })

  it('has no panel on a finished event with nothing whole, or another event\'s log', async () => {
    vi.setSystemTime(new Date(AFTER))
    runs = [...day(1, [5, 4]), final({}), ...DAYS.map((run) => ({ ...run, event: 22 })), ...DAYS.map((run) => ({ ...run, kind: 'loh' as const }))]
    render(<Harness signedIn event={CM} stats={{ champions_meeting_rank: 1 }} />)
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1))
    expect(screen.queryByText('Your Rewards')).toBeNull()
  })

  it('says a Finals was missed as soon as the player does, with the payout still ahead', async () => {
    vi.setSystemTime(new Date('2099-01-15T12:00:00Z'))
    runs = [final({ missed_finals: true })]
    render(<Harness signedIn event={CM} stats={{ champions_meeting_rank: 1 }} />)
    await waitFor(() => expect(amounts()).toEqual(['+130', '+130', '+270', '+270', '+0']))
    expect(heading()).toBe('800 carats')
    expect(screen.queryByText(/Tickets:/)).toBeNull()
  })

  it('keeps a finished event on what the planner counts since the balance date', async () => {
    // Balances from after Day 1's payout: the planner counts Days 2 to 4 and the Finals, so
    // Day 4, one ticket short, is the typical 270 here too. Day 1 is a dash when not logged.
    const since = { champions_meeting_rank: 1, balances_at: '2099-01-11T12:00:00Z' }
    vi.setSystemTime(new Date(AFTER))
    runs = [...DAYS, final({ finals_group: 'A', placement: 2 })]
    const { unmount } = render(<Harness signedIn event={CM} stats={since} />)
    await waitFor(() => expect(amounts()).toEqual(['+120', '+120', '+295', '+270', '+1,800']))
    // Only Day 1 is in the balance: the planner counts the other four, 2,485.
    expect(boxes().map((box) => within(box).queryByLabelText('Paid') !== null)).toEqual([true, false, false, false, false])
    expect(faded()).toEqual([false, false, false, false, false])
    // It finished 2nd, so the heading doesn't say "as Champion", though Day 4 is still that finish's.
    expect(heading()).toBe('2,605 carats')
    unmount()

    runs = [...day(2, [5, 4, 4, 2]), final({})]
    render(<Harness signedIn event={CM} stats={since} />)
    await waitFor(() => expect(amounts()).toEqual(['–', '+120', '+270', '+270', '+2,500']))
    expect(heading()).toBe('3,160 carats as Champion')
  })

  it('reads no runs for a plan with separate resources: another game account', async () => {
    vi.setSystemTime(new Date(DURING))
    runs = [...DAYS, final({})]
    render(<Harness signedIn mainResources={false} event={CM} stats={{ champions_meeting_rank: 1 }} />)
    await waitFor(() => expect(fetchMock).toHaveBeenCalled())
    await act(async () => {})
    expect(amounts()).toEqual(['+130', '+130', '+270', '+270', '+2,500'])
  })

  // The rule the panel is for: a box the planner counts is the number it counts, whatever was
  // logged, picked or dated.
  const LOGS: Array<[string, () => PvpRun[]]> = [
    ['nothing', () => []],
    ['a few days', () => [...day(1, [5, 4, 3, null]), ...day(2, [5, 4, 4]), ...day(3, [4, 3, 3, 5]), final({})]],
    ['the Finals', () => [...DAYS, final({ finals_group: 'A', placement: 2 })]],
    ['a missed Finals', () => [...DAYS, final({ missed_finals: true })]],
  ]
  const DATES = [null, '2099-01-10T12:00:00Z', '2099-01-12T06:00:00Z', '2099-01-14T06:00:00Z']
  const CLOCKS = ['2099-01-12T23:30:00Z', DURING, '2099-01-15T12:00:00Z', AFTER]
  it.each(LOGS)("shows the projection's own numbers with %s logged", async (_name, log) => {
    runs = log()
    for (const clock of CLOCKS) for (const balances_at of DATES) for (const champions_meeting_rank of [1, null]) {
      const label = `${clock}, balances ${balances_at}, finish ${champions_meeting_rank}`
      vi.setSystemTime(new Date(clock))
      fetchMock.mockClear()
      const { unmount } = render(<Harness signedIn event={CM} stats={{ champions_meeting_rank, balances_at }} />)
      await waitFor(() => expect(fetchMock, label).toHaveBeenCalledTimes(1))
      // Not a typical amount agreeing with a typical amount.
      if (runs.length) await waitFor(() => expect(projectionLedger.find((row) => row.source_id === 23)?.logged_carats, label).toBeDefined())
      const projection = createIncomeProjection({
        userStatsData: latestStats!, incomeLedger: projectionLedger.filter((row) => row.source_id === 23), championsMeetingRankData: RANKS,
        clubRankData: [], teamTrialsRankData: [], leagueOfHeroesRankData: [], anniversaryEventData: [], userPlannedPurchaseData: [],
        careerPeriods: null, constants: DEFAULT_CONSTANTS,
      })
      const upTo = (end: number) => projection.incomeBreakdownTo(new Date(end)).parts.find((part) => part.key === 'champions_meeting')!.freeCarats
      const shown = screen.queryByText('Your Rewards') ? amounts() : null
      // No panel only where nothing was logged: an event that is over, or no finish to price it.
      if (!shown) expect(runs.length === 0 && (clock === AFTER || champions_meeting_rank === null), label).toBe(true)
      else PAYOUTS.forEach((at, index) => {
        const planner = upTo(Date.parse(at)) - upTo(Date.parse(at) - 1)
        const box = Number(shown[index]!.replace('–', '0').replace('−', '-').replace(/[+,]/g, ''))
        expect(new Date(at) >= projection.racesFrom ? box : 0, `${label}, payout ${index + 1}`).toBe(planner)
      })
      unmount()
    }
  })

  it('asks for nothing as a guest, or before the event starts', () => {
    vi.setSystemTime(new Date(DURING))
    const { unmount } = render(<Harness event={CM} stats={{ champions_meeting_rank: 1 }} />)
    expect(amounts()).toEqual(['+130', '+130', '+270', '+270', '+2,500'])
    expect(faded()).toEqual([true, true, false, false, false])
    unmount()
    vi.setSystemTime(new Date('2099-01-01T00:00:00Z'))
    render(<Harness signedIn event={CM} stats={{ champions_meeting_rank: 1 }} />)
    expect(amounts()).toEqual(['+130', '+130', '+270', '+270', '+2,500'])
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
