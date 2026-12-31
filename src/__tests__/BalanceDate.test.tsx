import { useEffect, useState } from 'react'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { BannerRow } from '../components/carat-calculator/BannerRow'
import { IncomeForm } from '../components/carat-calculator/IncomeForm'
import { DEFAULT_CONSTANTS } from '../constants/gameConstants'
import { EMPTY_BANNER_RESOURCES } from '../hooks/bannerResources'
import { AuthContext, type AuthContextType } from '../services/AuthContext'
import { CalculatorContext } from '../services/CalculatorContext'
import { DEFAULT_GUEST_STATS } from '../services/guestMigration'
import { ownedCopiesOf } from '../test/ownedCopies'
import type { CalculatorContextType, UserPlannedBanner, UserStats } from '../types'

/** "Balances as of" in Current Resources, and what asks about it. */

vi.mock('react-select', () => ({ default: () => null }))

const NOW = new Date(2026, 11, 22, 18, 0, 0)
const DEC_7 = new Date(2026, 11, 7, 23, 59, 59).toISOString()

let stats: UserStats | null = null

function Screen({ start, children }: { start: Partial<UserStats>; children: (stats: UserStats) => React.ReactNode }) {
  const [held, setHeld] = useState<UserStats | null>({ ...DEFAULT_GUEST_STATS, ...start })
  useEffect(() => {
    stats = held
  }, [held])
  const calculator = {
    userStatsData: held, setUserStatsData: setHeld, calculationConstants: DEFAULT_CONSTANTS, resetGuestPlan: vi.fn(),
    clubRankData: [], teamTrialsRankData: [], championsMeetingRankData: [], leagueOfHeroesRankData: [],
    incomeLedger: [], fullIncomeLedger: [], careerPeriods: [], supportBannerData: [], umaBannerData: [], hintBookStock: [],
  } as unknown as CalculatorContextType
  return (
    <AuthContext.Provider value={{ isLoggedIn: false, account: null } as unknown as AuthContextType}>
      <CalculatorContext.Provider value={calculator}>{children(held!)}</CalculatorContext.Provider>
    </AuthContext.Provider>
  )
}

const income = (start: Partial<UserStats> = {}) =>
  render(<Screen start={start}>{() => <IncomeForm />}</Screen>, { wrapper: MemoryRouter })

const field = () => screen.getByLabelText<HTMLInputElement>('Balances as of')
const clear = () => screen.queryByRole('button', { name: 'Clear the balance date' })
const type = (label: string, value: string) => fireEvent.change(screen.getByRole('spinbutton', { name: label }), { target: { value } })

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: NOW })
})
afterEach(() => {
  vi.useRealTimers()
})

describe('the balance date in Current Resources', () => {
  it('starts empty, and changing a balance then asks nothing', () => {
    income()
    expect(field()).toHaveValue('')
    expect(clear()).toBeNull()
    type('Carats', '9000')
    expect(stats).toMatchObject({ current_carat: 9000, balances_at: null })
    expect(screen.queryByRole('status')).toBeNull()
  })

  it('stores the end of a picked day, and the moment for "Use now"', () => {
    income()
    fireEvent.change(field(), { target: { value: '2026-12-07' } })
    expect(stats?.balances_at).toBe(DEC_7)
    expect(field()).toHaveValue('2026-12-07')
    fireEvent.click(screen.getByRole('button', { name: 'Use now' }))
    expect(stats?.balances_at).toBe(NOW.toISOString())
    expect(field()).toHaveValue('2026-12-22')
    fireEvent.click(clear()!)
    expect(stats?.balances_at).toBeNull()
    expect(field()).toHaveValue('')
  })

  it('leaves the stored day alone while a year is being typed, and puts it back if abandoned', () => {
    income({ balances_at: DEC_7 })
    fireEvent.change(field(), { target: { value: '0002-12-07' } })
    expect(field()).toHaveValue('0002-12-07')
    expect(stats?.balances_at).toBe(DEC_7)
    fireEvent.blur(field())
    expect(field()).toHaveValue('2026-12-07')
  })

  it("clears with the browser's own clear", () => {
    income({ balances_at: DEC_7 })
    fireEvent.change(field(), { target: { value: '' } })
    expect(stats?.balances_at).toBe(DEC_7)
    fireEvent.blur(field())
    expect(stats?.balances_at).toBeNull()
  })

  it('asks once a balance changes under a set date, and moves it only when told to', () => {
    income({ balances_at: DEC_7 })
    expect(screen.queryByRole('status')).toBeNull()
    type('Uma Tickets', '4')
    // The box above shows the day, so only a screen reader gets it again, in the button's name.
    const button = within(screen.getByRole('status')).getByRole('button', { name: 'Balances as of 2026/12/7. Set to today' })
    expect(screen.getByText('Balances as of 2026/12/7.')).toHaveClass('sr-only')
    expect(stats).toMatchObject({ uma_ticket: 4, balances_at: DEC_7 })
    fireEvent.click(button)
    expect(stats).toMatchObject({ uma_ticket: 4, balances_at: NOW.toISOString() })
    expect(screen.queryByRole('status')).toBeNull()
    // The date is from today now, so the offer is the time, not the day.
    act(() => vi.setSystemTime(new Date(NOW.getTime() + 60 * 60 * 1000)))
    type('Uma Tickets', '5')
    expect(screen.getByRole('button', { name: /Set to now$/ })).toBeInTheDocument()
  })
})

describe('what was pulled on a running banner', () => {
  const planned = {
    tempId: 1, number_of_pulls: 250, reserved_copies: 0, initialBannerType: 'Uma',
    banner_uma: {
      id: 10, name: 'Test Uma Banner', admin_comments: '', umas: [], free_pulls: 120, is_recommended: false,
      banner_timeline: { id: 1, name: 'T', start_date: '2026-12-01T22:00:00Z', end_date: '2026-12-29T21:59:59Z', banner_category: 'standard' },
    },
  } as unknown as UserPlannedBanner

  const row = (balances_at: string | null) => {
    render(
      <Screen start={{ balances_at }}>
        {(held) => (
          <BannerRow
            plannedBanner={planned} userPlannedBannerData={[planned]} clubRankData={[]} teamTrialsRankData={[]} championsMeetingRankData={[]}
            userStatsData={held} umaBannerData={[]} supportBannerData={[]} userStepUpSelectionData={[]} stepUpBannerData={[]}
            constants={DEFAULT_CONSTANTS} setUserPlannedBannerData={vi.fn()} onDelete={vi.fn()} pullSources={{ tickets: true, paid: true }} ownedCopies={ownedCopiesOf()}
            resources={{ ...EMPTY_BANNER_RESOURCES, maxPossiblePulls: 500, dailyPullDays: 29, dailyPullsAllowed: 29 }} initialBannerType="Uma"
          />
        )}
      </Screen>,
      { wrapper: MemoryRouter }
    )
    const [toggle] = screen.getAllByRole('button', { name: /row options and note/i })
    if (toggle.getAttribute('aria-expanded') !== 'true') fireEvent.click(toggle)
  }
  const change = (name: string) => {
    const [box] = screen.getAllByRole('spinbutton', { name })
    fireEvent.change(box, { target: { value: '30' } })
  }

  it.each(['Pulled so far on this banner', 'Free pulls you have left on this banner'])('asks the same after "%s" changes', (name) => {
    row(DEC_7)
    expect(screen.queryByRole('status')).toBeNull()
    change(name)
    expect(screen.getAllByRole('status')[0]).toHaveTextContent('Balances as of 2026/12/7.')
    fireEvent.click(screen.getAllByRole('button', { name: 'Set to today' })[0])
    expect(stats?.balances_at).toBe(NOW.toISOString())
    expect(screen.queryByRole('status')).toBeNull()
  })

  it('asks nothing with no date set', () => {
    row(null)
    change('Pulled so far on this banner')
    expect(screen.queryByRole('status')).toBeNull()
  })
})
