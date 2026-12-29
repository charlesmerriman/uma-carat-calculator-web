// The Simulate button and its window, driven by hand: the run plays, can be
// skipped and run again, and never touches the plan. What a run gives and how
// lucky it was are planRun.test.ts and planLuck.test.ts.
import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SimulatePlanButton } from '../components/carat-calculator/plan-run/SimulatePlanButton'
import { PLAN_RESULTS } from '../components/carat-calculator/plan-run/planResults'
import { DEFAULT_CONSTANTS } from '../constants/gameConstants'
import { DEFAULT_GUEST_STATS } from '../services/guestMigration'
import { projectBannerResources } from '../hooks/useBannerResources'
import { CalculatorContext } from '../services/CalculatorContext'
import { ownedCopiesOf } from '../test/ownedCopies'
import { inputOf, scoutRow, stampRow, stepUpRow, supportRow, umaRow } from '../test/plannedRows'
import { seeded } from '../test/seededRuns'
import type { CalculatorContextType, UserPlannedBanner, UserStats } from '../types'

const stats: UserStats = { ...DEFAULT_GUEST_STATS, current_carat: 60_000, spend_tickets_on_banners: false }

function show(banners: UserPlannedBanner[], planName: string | null = 'Main plan') {
  const setUserPlannedBannerData = vi.fn()
  const data = {
    userStatsData: stats, userPlannedBannerData: banners, setUserPlannedBannerData, calculationConstants: DEFAULT_CONSTANTS,
    clubRankData: [], teamTrialsRankData: [], championsMeetingRankData: [], leagueOfHeroesRankData: [], anniversaryEventData: [],
    userPlannedPurchaseData: [], incomeLedger: [], careerPeriods: [], umaBannerData: inputOf([]).umaBannerData, supportBannerData: [], userStepUpSelectionData: [],
  } as unknown as CalculatorContextType
  const before = JSON.stringify(banners)
  const { rows, now } = projectBannerResources({ ...data, constants: DEFAULT_CONSTANTS })
  const view = render(
    <CalculatorContext.Provider value={data}>
      <SimulatePlanButton
        userPlannedBannerData={banners} constants={DEFAULT_CONSTANTS} resources={rows} now={now} ownedCopies={ownedCopiesOf()} planName={planName}
      />
    </CalculatorContext.Provider>
  )
  return {
    ...view,
    untouched: () => {
      expect(setUserPlannedBannerData).not.toHaveBeenCalled()
      expect(JSON.stringify(banners)).toBe(before)
    },
  }
}

const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }))
/** Opens the window and lets its file and its odds arrive. */
const open = async () => {
  press('Simulate')
  await act(async () => { await vi.dynamicImportSettled() })
  await act(async () => { await vi.advanceTimersByTimeAsync(0) })
}
/** Plays this many banners on, each drawn before the next one's wait begins. */
const turns = async (count: number, ms = 450) => {
  for (let i = 0; i < count; i++) await act(async () => { await vi.advanceTimersByTimeAsync(ms) })
}
/** A figure box: its number, and the plan's own under it. */
const figures = (label: string) =>
  [...screen.getByText(label).parentElement!.children].slice(1).map((line) => Number(line.textContent!.replace(/[^\d.-]/g, '')))
const resultName = () => screen.getByRole('heading', { level: 3 }).textContent!
const NAMES = Object.values(PLAN_RESULTS).map(({ name }) => name)

describe('the Simulate window', () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: new Date('2098-12-29T12:00:00Z') })
    vi.spyOn(Math, 'random').mockImplementation(seeded(4))
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('plays the plan banner by banner, then says how lucky it was, and leaves the plan alone', async () => {
    const { untouched } = show([umaRow(1, 100), supportRow(2, 200), umaRow(3, 100)])
    await open()
    expect(screen.getByRole('heading', { name: 'Simulated: Main plan' })).toBeInTheDocument()
    expect(resultName()).toBe('Uma 1001')
    expect(screen.getByText('1 of 3')).toBeInTheDocument()
    expect(screen.queryByText(/of runs/)).not.toBeInTheDocument()

    await turns(1)
    expect(resultName()).toBe('Card 201')
    await turns(2)
    expect(NAMES).toContain(resultName())
    expect(screen.getByRole('status')).toHaveTextContent(/^.+\. (Luckier than|Unluckier than|Same as) \d+(\.\d)?% of runs\.$/)
    const [pulls, plannedPulls] = figures('Pulls')
    const [left, plannedLeft] = figures('Carats left')
    expect(plannedPulls).toBe(400)
    expect(pulls).toBeLessThan(400)
    expect(left - plannedLeft).toBe((400 - pulls) * 150)
    untouched()
  })

  it('skips to the result, and runs again from the first banner', async () => {
    const { untouched } = show([umaRow(1, 100), umaRow(2, 100)])
    await open()
    press('Skip')
    expect(NAMES).toContain(resultName())
    press('Run again')
    expect(resultName()).toBe('Uma 1001')
    await turns(2)
    expect(NAMES).toContain(resultName())
    untouched()
  })

  it('closes in the middle of a run, and nothing goes on after it', async () => {
    const { untouched } = show([umaRow(1, 100), umaRow(2, 100), umaRow(3, 100)])
    await open()
    await turns(1)
    press('Close')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(vi.getTimerCount()).toBe(0)
    untouched()
  })

  it('goes straight to the result where less motion is asked for', async () => {
    vi.spyOn(window, 'matchMedia').mockReturnValue({ matches: true } as MediaQueryList)
    show([umaRow(1, 100), umaRow(2, 100)])
    await open()
    expect(NAMES).toContain(resultName())
  })

  it('never takes long: fifty-six banners are over in six seconds', async () => {
    show(Array.from({ length: 28 }, (_, i) => [umaRow(i + 1, 10), supportRow(i + 1, 10)]).flat())
    await open()
    await turns(56, 6_000 / 56)
    expect(NAMES).toContain(resultName())
  })

  it('shows a step-up and a batch of scouts for what they gave', async () => {
    show([umaRow(1, 100), stepUpRow(2, 5), scoutRow(3, 2)], null)
    await open()
    expect(screen.getByRole('heading', { name: 'Simulated: Your plan' })).toBeInTheDocument()
    await turns(2)
    expect(resultName()).toBe('Paid 3')
    await turns(1)
    expect(screen.getByText('5 steps')).toBeInTheDocument()
    expect(screen.getByText(/· 2 scouts/)).toHaveTextContent(/^[2-9] ★3 · 2 scouts$/)
    // The step-up's card and the uma's. A scout names none.
    expect(screen.getByText(/^[12] of 2$/)).toBeInTheDocument()
  })

  it('leaves a Stamp Banner out of the run and out of every number in it', async () => {
    const { untouched } = show([umaRow(1, 100), stampRow(2, 130), umaRow(3, 200)])
    await open()
    expect(screen.getByText('1 of 2')).toBeInTheDocument()
    press('Skip')
    expect(screen.getByText(/^[012] of 2$/)).toBeInTheDocument()
    expect(screen.queryByText('Paid 2')).not.toBeInTheDocument()
    const [pulls, plannedPulls] = figures('Pulls')
    const [left, plannedLeft] = figures('Carats left')
    expect(plannedPulls).toBe(300)
    expect(pulls).toBeLessThan(300)
    // The stamps' paid carats are gone from both lines, so the pulls not made are the whole difference.
    expect(left - plannedLeft).toBe((300 - pulls) * 150)
    untouched()
  })

  it('has a face, or the box of a card that never came, for every card', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.9999)
    show([umaRow(1, 100), umaRow(2, 100, { second_card: 2002 }, 2)])
    await open()
    press('Skip')
    // Three cards, and the one that leads the result.
    expect(screen.getAllByText('None')).toHaveLength(4)
    expect(screen.getByText('0 of 3')).toBeInTheDocument()
  })
})

it.each([
  ['scouts and an empty row', [scoutRow(1, 3), umaRow(2, 0)]],
  ['Stamp Banners alone', [stampRow(1, 130), stampRow(2, 50)]],
])('has no button on a plan with nothing to be lucky on: %s', (_, banners) => {
  show(banners)
  expect(screen.queryByRole('button', { name: 'Simulate' })).not.toBeInTheDocument()
})
