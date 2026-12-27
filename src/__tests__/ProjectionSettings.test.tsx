import { useEffect, useState } from 'react'
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, it, expect, vi } from 'vitest'
import { ProjectionSettings } from '../components/carat-calculator/ProjectionSettings'
import { CalculatorContext } from '../services/CalculatorContext'
import { AuthContext, type AuthContextType } from '../services/AuthContext'
import { DEFAULT_GUEST_STATS } from '../services/guestMigration'
import { DEFAULT_CONSTANTS } from '../constants/gameConstants'
import type { CalculationConstants, CalculatorContextType, CareerPeriod, UserStats } from '../types'
import { formatDate } from '../utils/dateFormat'

/**
 * The projection settings, as the last row of the Income & Resources panel
 * (the navbar's gear until 2026-11-24). Closed, the row has to say what is on
 * without being opened; open, a switch writes straight onto the stats block,
 * which is the only thing the projection reads.
 */

let latestStats: UserStats | null = null
const resetGuestPlan = vi.fn()

function Harness({ stats: initial, signedIn = true, constants = DEFAULT_CONSTANTS, careers = false }: { stats?: Partial<UserStats>; signedIn?: boolean; constants?: CalculationConstants; careers?: boolean | CareerPeriod[] }) {
  const [stats, setStats] = useState<UserStats | null>({ ...DEFAULT_GUEST_STATS, ...initial })
  // Reported after render, where the test reads it.
  useEffect(() => {
    latestStats = stats
  }, [stats])
  const calculator = {
    userStatsData: stats,
    setUserStatsData: setStats,
    calculationConstants: constants,
    // The provider's gate: null while careers are closed (careersAccess.test.tsx).
    careerPeriods: careers === true ? [] : careers || null,
    resetGuestPlan,
  } as unknown as CalculatorContextType
  const auth = { isLoggedIn: signedIn, account: null } as unknown as AuthContextType
  return (
    <AuthContext.Provider value={auth}>
      <CalculatorContext.Provider value={calculator}>
        <ProjectionSettings />
      </CalculatorContext.Provider>
    </AuthContext.Provider>
  )
}

const header = () => screen.getByRole('button', { name: /Projection settings/ })
const open = () => fireEvent.click(header())

describe('ProjectionSettings', () => {
  it('starts closed, and the closed row says how many settings are on and names them', () => {
    render(<Harness />)
    expect(header()).toHaveAttribute('aria-expanded', 'false')
    // The defaults: the four everyday switches on, the two daily-pull ones off.
    expect(header()).toHaveTextContent('4 of 6 on')
    expect(header()).toHaveTextContent('Tickets on banners · Misc earnings · Discounted pulls · Full-price pulls')
    // Closed means out of reach, not just out of sight.
    expect(screen.queryByRole('checkbox', { name: 'Misc Earnings' })).not.toBeInTheDocument()
  })

  it('opens to one switch per setting, and a switch writes the stats block', () => {
    render(<Harness />)
    open()
    expect(header()).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getAllByRole('checkbox')).toHaveLength(6)

    fireEvent.click(screen.getByRole('checkbox', { name: 'Discounted Paid Pulls' }))
    expect(latestStats?.discounted_paid_pulls).toBe(false)
    expect(header()).toHaveTextContent('3 of 6 on')

    fireEvent.click(screen.getByRole('checkbox', { name: 'Daily Pull on Every Uma Banner' }))
    expect(latestStats?.daily_pulls_other_uma_banners).toBe(true)
    expect(header()).toHaveTextContent('4 of 6 on')
  })

  it('reads a setting the API did not send as its default', () => {
    // A field newer than the deployed backend arrives undefined. The default-on
    // ones count as on and the default-off ones as off, as the projection assumes.
    render(<Harness stats={{ discounted_paid_pulls: undefined, daily_pulls_other_uma_banners: undefined } as Partial<UserStats>} />)
    expect(header()).toHaveTextContent('4 of 6 on')
    open()
    expect(screen.getByRole('checkbox', { name: 'Discounted Paid Pulls' })).toBeChecked()
    expect(screen.getByRole('checkbox', { name: 'Daily Pull on Every Uma Banner' })).not.toBeChecked()
  })

  it('says so when everything is off', () => {
    render(
      <Harness
        stats={{ spend_tickets_on_banners: false, misc_earnings: false, discounted_paid_pulls: false, full_price_paid_pulls: false }}
      />,
    )
    expect(header()).toHaveTextContent('0 of 6 on')
    expect(header()).toHaveTextContent('Everything is off')
  })

  it('shows the misc earnings amount only while Misc Earnings is on', () => {
    render(<Harness />)
    open()
    expect(screen.getByLabelText('Misc earnings carats per month')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('checkbox', { name: 'Misc Earnings' }))
    expect(screen.queryByLabelText('Misc earnings carats per month')).not.toBeInTheDocument()
  })

  it('says nothing of careers to anyone they are closed to, whatever is saved', () => {
    const constants = { ...DEFAULT_CONSTANTS, misc_earnings_monthly: 2700 }
    render(<Harness constants={constants} stats={{ careers_enabled: true, careers_per_day: 8, races_per_career: 12, rerolls_per_career: 1 }} />)
    expect(header()).toHaveTextContent('4 of 6 on')
    expect(header()).not.toHaveTextContent('Careers')
    open()
    expect(screen.getAllByRole('checkbox')).toHaveLength(6)
    expect(screen.queryByText('Early access')).not.toBeInTheDocument()
    expect(screen.getByText('Roughly 90 carats a day from gifts and team trials, starting 30 days out.')).toBeInTheDocument()
    expect(screen.getByLabelText('Misc earnings carats per month')).toHaveValue('2700')
    // Another switch leaves the saved settings alone.
    fireEvent.click(screen.getByRole('checkbox', { name: 'Discounted Paid Pulls' }))
    expect(latestStats).toMatchObject({ careers_enabled: true, careers_per_day: 8 })
  })

  it('starts careers off, and asks for its three numbers once it is on', () => {
    render(<Harness careers />)
    expect(header()).toHaveTextContent('4 of 7 on')
    open()
    expect(screen.getByText('Early access')).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: 'Careers' })).not.toBeChecked()
    expect(screen.getByText('Carats spent on TP refills and won in races.')).toBeInTheDocument()
    expect(screen.queryByLabelText('Careers a day')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('checkbox', { name: 'Careers' }))
    // On with nothing typed counts nothing, so the line has no figures yet.
    expect(latestStats).toMatchObject({ careers_enabled: true, careers_per_day: 0 })
    expect(screen.getByText('Carats spent on TP refills and won in races.')).toBeInTheDocument()

    const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } })
    type('Careers a day', '8')
    type('Races per career', '12')
    expect(screen.getByText('32 carats spent and 22 won on a normal day.')).toBeInTheDocument()
    type('Rerolls per career', '1')
    expect(screen.getByText('112 carats spent and 22 won on a normal day.')).toBeInTheDocument()
    expect(latestStats).toMatchObject({ careers_per_day: 8, races_per_career: 12, rerolls_per_career: 1 })
  })

  it('stops each careers box at its most, the rerolls at what the game allows', () => {
    render(<Harness careers stats={{ careers_enabled: true, rerolls_per_career: 3 }} />)
    open()
    // Saved while more were allowed: shown as the projection reads it.
    expect(screen.getByLabelText('Rerolls per career')).toHaveValue('1')
    for (const label of ['Careers a day', 'Races per career', 'Rerolls per career']) {
      fireEvent.change(screen.getByLabelText(label), { target: { value: '999' } })
    }
    expect(latestStats).toMatchObject({ careers_per_day: 100, races_per_career: 100, rerolls_per_career: 1 })
  })

  it('takes the 3 rerolls to come, counts 1 until the day, and says so only when more are typed', () => {
    const start = new Date(Date.now() + 300 * 86_400_000).toISOString()
    const { unmount } = render(
      <Harness careers={[{ kind: 'max_rerolls', value: 3, start, end: null }]} stats={{ careers_enabled: true, careers_per_day: 8, races_per_career: 12, rerolls_per_career: 1 }} />,
    )
    open()
    const note = `1 until ${formatDate(start)}`
    const normal = '112 carats spent and 22 won on a normal day.'
    expect(screen.queryByText(note)).not.toBeInTheDocument()
    expect(screen.getByText(normal)).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Rerolls per career'), { target: { value: '9' } })
    expect(latestStats?.rerolls_per_career).toBe(3)
    expect(screen.getByText(note)).toBeInTheDocument()
    expect(screen.getByText(normal)).toBeInTheDocument()
    unmount()

    // Once the day has come, the same three all count.
    render(<Harness careers={[{ kind: 'max_rerolls', value: 3, start: '2026-01-01T22:00:00Z', end: null }]} stats={latestStats!} />)
    expect(screen.queryByText(/until/)).not.toBeInTheDocument()
    expect(screen.getByText('592 carats spent and 22 won on a normal day.')).toBeInTheDocument()
  })

  it('leaves misc earnings as they are with careers on', () => {
    const constants = { ...DEFAULT_CONSTANTS, misc_earnings_monthly: 2700 }
    render(<Harness careers stats={{ careers_enabled: true, careers_per_day: 3, custom_misc_earnings_monthly: 3000 }} constants={constants} />)
    open()
    expect(screen.getByText('Roughly 100 carats a day from gifts and team trials, starting 30 days out.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Use our estimate (2700)' }))
    expect(latestStats?.custom_misc_earnings_monthly).toBeNull()
    expect(screen.getByLabelText('Misc earnings carats per month')).toHaveValue('2700')
  })

  it('lets a guest clear their plan in two presses, and never offers it signed in', () => {
    resetGuestPlan.mockClear()
    const { unmount } = render(<Harness signedIn={false} />)
    open()
    fireEvent.click(screen.getByRole('button', { name: 'Clear plan and start over' }))
    // The first press only asks.
    expect(resetGuestPlan).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Clear plan' }))
    expect(resetGuestPlan).toHaveBeenCalledTimes(1)
    unmount()

    render(<Harness signedIn />)
    // Still open: the row remembers until a reload.
    expect(header()).toHaveAttribute('aria-expanded', 'true')
    expect(screen.queryByRole('button', { name: 'Clear plan and start over' })).not.toBeInTheDocument()
  })
})
