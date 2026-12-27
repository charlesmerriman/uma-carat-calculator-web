import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import { EstimatePanel } from '../components/carat-calculator/EstimatePanel'
import { DEFAULT_CONSTANTS } from '../constants/gameConstants'
import { CalculatorContext } from '../services/CalculatorContext'
import { DEFAULT_GUEST_STATS } from '../services/guestMigration'
import type { CalculatorContextType } from '../types'

const calculator = {
  userStatsData: DEFAULT_GUEST_STATS, setUserStatsData: () => {}, umaBannerData: [], supportBannerData: [], incomeLedger: [], hintBookStock: [],
  championsMeetingRankData: [], leagueOfHeroesRankData: [], calculationConstants: DEFAULT_CONSTANTS,
} as unknown as CalculatorContextType

const show = () => render(<CalculatorContext.Provider value={calculator}><EstimatePanel /></CalculatorContext.Provider>)
const half = (name: string) => screen.getByRole('button', { name })

describe('the Uncap Crystals and Hint Books switch', () => {
  beforeEach(() => sessionStorage.clear())

  it('opens on Uncap Crystals, and shows one of the two at a time', () => {
    show()
    expect(half('Uncap Crystals')).toHaveAttribute('aria-pressed', 'true')
    expect(screen.queryByRole('table')).not.toBeInTheDocument()

    fireEvent.click(half('Hint Books'))
    expect(half('Hint Books')).toHaveAttribute('aria-pressed', 'true')
    expect(half('Uncap Crystals')).toHaveAttribute('aria-pressed', 'false')
    expect(screen.getByRole('table')).toBeInTheDocument()
    expect(screen.queryByText('SSR')).not.toBeInTheDocument()
  })

  it('comes back to the half that was on', () => {
    const { unmount } = show()
    fireEvent.click(half('Hint Books'))
    unmount()
    show()
    expect(half('Hint Books')).toHaveAttribute('aria-pressed', 'true')
  })
})
