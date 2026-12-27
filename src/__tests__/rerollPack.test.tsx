import { useState } from 'react'
import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { IncomeForm } from '../components/carat-calculator/IncomeForm'
import { DEFAULT_CONSTANTS } from '../constants/gameConstants'
import { AuthContext, type AuthContextType } from '../services/AuthContext'
import { CalculatorContext } from '../services/CalculatorContext'
import { DEFAULT_GUEST_STATS } from '../services/guestMigration'
import type { CalculatorContextType, CareerPeriod, UserStats } from '../types'
import { formatDate } from '../utils/dateFormat'

/** The Reroll Pack in Purchases: for whoever careers are open to, once the game's pack has a date. */

vi.mock('react-select', () => ({ default: () => null }))

let latest: UserStats
function Panel({ careerPeriods }: { careerPeriods: CareerPeriod[] | null }) {
  const [stats, setStats] = useState<UserStats | null>({ ...DEFAULT_GUEST_STATS, careers_enabled: true })
  const calculator = {
    userStatsData: stats,
    setUserStatsData: (next: UserStats) => {
      latest = next
      setStats(next)
    },
    calculationConstants: DEFAULT_CONSTANTS, resetGuestPlan: vi.fn(),
    clubRankData: [], teamTrialsRankData: [], championsMeetingRankData: [], leagueOfHeroesRankData: [],
    incomeLedger: [], fullIncomeLedger: [], careerPeriods, supportBannerData: [], umaBannerData: [], hintBookStock: [],
  } as unknown as CalculatorContextType
  return (
    <MemoryRouter>
      <AuthContext.Provider value={{ isLoggedIn: false, account: null } as unknown as AuthContextType}>
        <CalculatorContext.Provider value={calculator}><IncomeForm /></CalculatorContext.Provider>
      </AuthContext.Provider>
    </MemoryRouter>
  )
}

const pack = (start: string): CareerPeriod[] => [{ kind: 'reroll_pack', value: 0, start, end: null }]
const box = () => screen.queryByRole('checkbox', { name: 'Reroll Pack' })

describe('the Reroll Pack', () => {
  it("isn't drawn with careers closed to the visitor, nor while the pack has no date", () => {
    const { unmount } = render(<Panel careerPeriods={null} />)
    expect(screen.getByRole('checkbox', { name: 'Daily Carat Pack' })).toBeInTheDocument()
    expect(box()).toBeNull()
    expect(screen.queryByText('Early access')).toBeNull()
    unmount()
    render(<Panel careerPeriods={[]} />)
    expect(box()).toBeNull()
  })

  it('starts off, says from when, and saves', () => {
    const start = new Date(Date.now() + 300 * 86_400_000).toISOString()
    render(<Panel careerPeriods={pack(start)} />)
    expect(box()).not.toBeChecked()
    // Its own, and the one on the Careers tile below.
    expect(screen.getAllByText('Early access')).toHaveLength(2)
    expect(screen.getByText(`from ${formatDate(start)}`)).toBeInTheDocument()
    fireEvent.click(box()!)
    expect(latest.reroll_pack).toBe(true)
    expect(box()).toBeChecked()
  })

  it('drops the date once the pack is on sale', () => {
    render(<Panel careerPeriods={pack('2026-01-01T22:00:00Z')} />)
    expect(box()).toBeInTheDocument()
    expect(screen.queryByText(/^from /)).toBeNull()
  })
})
