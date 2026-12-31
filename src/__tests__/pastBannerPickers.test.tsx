import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { BannerRow } from '../components/carat-calculator/BannerRow'
import { StagedBannerRow } from '../components/carat-calculator/StagedBannerRow'
import { UncapCrystalsPanel } from '../components/carat-calculator/UncapCrystalsPanel'
import { DEFAULT_CONSTANTS } from '../constants/gameConstants'
import { EMPTY_BANNER_RESOURCES } from '../hooks/bannerResources'
import { CalculatorContext } from '../services/CalculatorContext'
import { DEFAULT_GUEST_STATS } from '../services/guestMigration'
import { ownedCopiesOf } from '../test/ownedCopies'
import type { BannerSupport, CalculatorContextType, UserPlannedBanner, UserStats } from '../types'

/**
 * Which banners the three pickers offer: the ones that were not over when the
 * balances are from (notes/planner-dates-plan.md, PR 10). Seen on Dec 22.
 */

// Only the options matter, so the menu is a flat list of them.
vi.mock('react-select', () => ({
  default: ({ options }: { options: { label: string }[] }) => (
    <ul>{options.map((option) => <li key={option.label} data-testid="option">{option.label}</li>)}</ul>
  ),
}))

const banner = (id: number, name: string, start: string, end: string) => ({
  id, name, admin_comments: '', support_cards: [], free_pulls: 0, is_recommended: false,
  banner_timeline: { id, name, start_date: start, end_date: end },
}) as unknown as BannerSupport

const BANNERS = [
  banner(1, 'Ended Dec 5', '2026-11-25T22:00:00Z', '2026-12-05T21:59:59Z'),
  banner(2, 'Ended Dec 10', '2026-12-01T22:00:00Z', '2026-12-10T21:59:59Z'),
  banner(3, 'Ends Jan 28', '2027-01-10T22:00:00Z', '2027-01-28T21:59:59Z'),
]

const EMPTY_ROW: UserPlannedBanner = { tempId: 99, number_of_pulls: 0, reserved_copies: 0, initialBannerType: 'Support' }

const pickers: Record<string, (stats: UserStats) => React.ReactNode> = {
  'a row': (stats) => (
    <BannerRow
      plannedBanner={EMPTY_ROW}
      userPlannedBannerData={[EMPTY_ROW]}
      clubRankData={[]}
      teamTrialsRankData={[]}
      championsMeetingRankData={[]}
      userStatsData={stats}
      umaBannerData={[]}
      supportBannerData={BANNERS}
      userStepUpSelectionData={[]}
      stepUpBannerData={[]}
      constants={DEFAULT_CONSTANTS}
      setUserPlannedBannerData={vi.fn()}
      onDelete={vi.fn()}
      pullSources={{ tickets: true, paid: true }}
      ownedCopies={ownedCopiesOf()}
      resources={EMPTY_BANNER_RESOURCES}
      initialBannerType="Support"
    />
  ),
  'a new row': () => (
    <StagedBannerRow
      stagedBanner={EMPTY_ROW}
      setStagedBanner={vi.fn()}
      onConfirm={vi.fn()}
      onDiscard={vi.fn()}
      umaBannerData={[]}
      supportBannerData={BANNERS}
      stepUpBannerData={[]}
      userPlannedBannerData={[]}
      stagedBanners={[EMPTY_ROW]}
      constants={DEFAULT_CONSTANTS}
    />
  ),
  'the uncap estimate': () => <UncapCrystalsPanel />,
}

/** The names on offer. A row draws its menu twice, for a phone and a desktop. */
function offered(name: string, balances_at: string | null) {
  const stats = { ...DEFAULT_GUEST_STATS, balances_at }
  const calculator = {
    userStatsData: stats, supportBannerData: BANNERS, calculationConstants: DEFAULT_CONSTANTS,
    incomeLedger: [], championsMeetingRankData: [], leagueOfHeroesRankData: [], characterNicknames: {},
  } as unknown as CalculatorContextType
  render(
    <MemoryRouter>
      <CalculatorContext.Provider value={calculator}>{pickers[name](stats)}</CalculatorContext.Provider>
    </MemoryRouter>
  )
  return [...new Set(screen.getAllByTestId('option').map((option) => option.textContent))]
}

describe.each(Object.keys(pickers))('the banners %s offers', (name) => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-22T18:00:00Z') })
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('with no date: the ones still open', () => {
    expect(offered(name, null)).toEqual(['Ends Jan 28'])
  })

  it('with a date: the ones that have ended since as well, and none from before it', () => {
    expect(offered(name, '2026-12-07T18:00:00Z')).toEqual(['Ended Dec 10', 'Ends Jan 28'])
  })
})
