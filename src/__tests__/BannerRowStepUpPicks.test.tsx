import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { BannerRow } from '../components/carat-calculator/BannerRow'
import { setSimple } from '../components/carat-calculator/sim-show/simulatorView'
import { DEFAULT_CONSTANTS } from '../constants/gameConstants'
import { EMPTY_BANNER_RESOURCES } from '../hooks/bannerResources'
import { ownedCopiesOf } from '../test/ownedCopies'
import type { BannerStepUp, BannerUma, Uma, UserPlannedBanner, UserStats, UserStepUpSelection } from '../types'
import { copyDistribution, shiftDistribution } from '../utils/probabilityCalculations'
import { TestQueryProvider } from '../test/TestQueryProvider'

/**
 * A step-up row whose climbs guarantee different cards: the pictures, which one
 * the odds are about, and whose copies count. The maths itself is
 * stepUpLadder.test.ts's.
 */

// The banner picker is irrelevant here; see BannerRow.test.tsx.
vi.mock('react-select', () => ({ default: () => null }))

const timeline = {
  id: 1, name: 'Window', start_date: '2099-01-01T22:00:00Z', end_date: '2099-02-01T21:59:59Z',
  is_predicted: false, banner_category: 'standard' as const, schedule_offset_days: 0, applied_offset_days: 0,
  jp_start_date: null, jp_end_date: null, global_start_date: '2099-01-01T22:00:00Z',
  global_end_date: '2099-02-01T21:59:59Z', image: '',
}
const [KITASAN, DIAMOND] = [{ id: 1, name: 'Kitasan Black', image: 'k.png' }, { id: 2, name: 'Satono Diamond', image: 'd.png' }] as Uma[]
const catalogue = [{ id: 9, banner_timeline: timeline, name: 'Debut', admin_comments: '', umas: [KITASAN, DIAMOND], free_pulls: 0, is_recommended: false }] as BannerUma[]
const stepUp: BannerStepUp = {
  id: 20, banner_timeline: timeline, anniversary_event: 5, name: 'Select Step-Up', card_type: 'uma', banner_count: 2,
  max_steps: 10, jp_cutoff_date: null, image: null, admin_comments: '', order: 0,
}
const pick = (uma: number, is_target: boolean, later_pick: number | null = null): UserStepUpSelection =>
  ({ banner_step_up: 20, uma, support: null, slot: uma, is_target, later_pick })
const ONE = [pick(1, true), pick(2, false)]
const TWO = [pick(1, true), pick(2, false, 2)]

function renderRow(selections: UserStepUpSelection[], row: Partial<UserPlannedBanner> = {}, funded = 0, steps = 10) {
  const planned = {
    tempId: 1, number_of_pulls: 10, reserved_copies: funded, banner_step_up: stepUp, initialBannerType: 'StepUp', ...row,
  } as UserPlannedBanner
  const save = vi.fn()
  render(
    <BannerRow
      plannedBanner={planned} userPlannedBannerData={[planned]} clubRankData={[]} teamTrialsRankData={[]}
      championsMeetingRankData={[]} userStatsData={{} as UserStats} umaBannerData={catalogue} supportBannerData={[]}
      userStepUpSelectionData={selections} stepUpBannerData={[stepUp]} constants={DEFAULT_CONSTANTS}
      setUserPlannedBannerData={save} pullSources={{ tickets: true, paid: true }} ownedCopies={ownedCopiesOf()}
      onDelete={vi.fn()}
      resources={{
        ...EMPTY_BANNER_RESOURCES, maxPossibleSteps: 10, chargeableSteps: steps, stepLabel: '5x2',
        reservedFunding: { selectors: funded, crystals: 0, unfunded: 0 },
      }}
      initialBannerType="StepUp"
    />,
    { wrapper: ({ children }) => <TestQueryProvider><MemoryRouter>{children}</MemoryRouter></TestQueryProvider> }
  )
  return save
}

/** The strip's six cells as drawn, from the first of the two layouts. */
const strip = () => [...document.querySelectorAll('.mlb-value')].slice(0, 6).map((cell) => cell.textContent)
/** What ten steps give a card with this many certain copies: 94 pool pulls and 4 one-in-ten slots. */
const tenSteps = (certain: number, reserved = 0) =>
  shiftDistribution(
    copyDistribution({ attempts: [{ trials: 94, rate: 0.003 }, { trials: 4, rate: 0.1 }], guaranteed: certain }),
    reserved
  ).map((value) => (value === 0 ? '–' : `${value.toFixed(1)}%`))
const choices = (name: string) => screen.queryAllByRole('button', { name })

describe('a step-up row', () => {
  it('has nothing to choose with one pick, and the numbers it always had', () => {
    renderRow(ONE)
    expect(choices('Odds for Kitasan Black')).toHaveLength(0)
    expect(screen.queryByText(/^Odds for/)).toBeNull()
    expect(screen.getAllByRole('link', { name: /Kitasan Black/ }).length).toBeGreaterThan(0)
    expect(strip()).toEqual(tenSteps(2))
    cleanup()
    // No pick stored at all: whichever card is chased, it is certain every climb.
    renderRow([])
    expect(strip()).toEqual(tenSteps(2))
    cleanup()
    // A leftover card on the row says nothing while there is one pick.
    renderRow(ONE, { primary_card: 2 })
    expect(strip()).toEqual(tenSteps(2))
  })

  it("draws both picks, first climb first, with the odds about the first", () => {
    renderRow(TWO)
    const [first] = choices('Odds for Kitasan Black')
    const pictures = within(first.parentElement!).getAllByRole('button').filter((button) => button.hasAttribute('aria-pressed'))
    expect(pictures.map((button) => [button.getAttribute('aria-label'), button.getAttribute('aria-pressed')])).toEqual([
      ['Odds for Kitasan Black', 'true'], ['Odds for Satono Diamond', 'false'],
    ])
    expect(pictures[1]).toHaveAttribute('title', 'Guaranteed at step 5, round 2: Satono Diamond')
    // A button can't sit inside the Timeline link the picture is on other rows.
    expect(first.closest('a')).toBeNull()
    expect(screen.getAllByText('Odds for Kitasan Black').length).toBeGreaterThan(0)
    expect(strip()).toEqual(tenSteps(1))
  })

  it('gives the name its own line on the phone card, only beside several pictures', () => {
    // The card's header: the strip, the select and the two buttons share this box.
    const header = () => screen.getAllByRole('button', { name: 'Delete banner' })[0].parentElement!
    renderRow(TWO)
    expect(header()).toHaveClass('@max-xl:flex-wrap')
    cleanup()
    renderRow(ONE)
    expect(header()).not.toHaveClass('@max-xl:flex-wrap')
  })

  it('saves the chosen picture on the row, and follows it', () => {
    const save = renderRow(TWO)
    fireEvent.click(choices('Odds for Satono Diamond')[0])
    expect(save.mock.calls[0][0][0]).toMatchObject({ primary_card: 2 })
    cleanup()
    renderRow(TWO, { primary_card: 2 })
    expect(choices('Odds for Satono Diamond')[0]).toHaveAttribute('aria-pressed', 'true')
    expect(strip()).toEqual(tenSteps(1))
  })

  it("falls back to the first climb's card when the saved one is no longer a pick", () => {
    renderRow(TWO, { primary_card: 99 })
    expect(choices('Odds for Kitasan Black')[0]).toHaveAttribute('aria-pressed', 'true')
  })

  it("counts reserved copies for the first climb's card alone", () => {
    renderRow(TWO, {}, 1)
    expect(strip()).toEqual(tenSteps(1, 1))
    cleanup()
    renderRow(TWO, { primary_card: 2 }, 1)
    expect(strip()).toEqual(tenSteps(1))
    cleanup()
    renderRow(ONE, {}, 1)
    expect(strip()).toEqual(tenSteps(2, 1))
  })
})

describe("a step-up row's simulator", () => {
  // What a run gives, read off at once. The show over the same run is simulatorShow.test.tsx's.
  beforeEach(() => { setSimple(true) })
  afterEach(() => {
    setSimple(false)
    vi.restoreAllMocks()
  })
  /** Both layouts are drawn, and either note button opens both of the row's option panels. */
  const options = () => fireEvent.click(document.querySelector('.lucide-sliders-horizontal')!.closest('button')!)
  const open = async () => {
    options()
    fireEvent.click(screen.getAllByRole('button', { name: 'Simulate' })[0])
    return within(await screen.findByRole('dialog', { name: 'Simulated: Select Step-Up' }))
  }
  /** What each of a pull's outcomes is reached by: 0 the first of the ten, 0.004 the second, 0.9 an R. */
  const roll = (value: number) => vi.spyOn(Math, 'random').mockReturnValue(value)

  it('is in the row options of both layouts, and only with steps planned', () => {
    renderRow(ONE)
    options()
    expect(screen.getAllByRole('button', { name: 'Simulate' })).toHaveLength(2)
    cleanup()
    renderRow(ONE, { number_of_pulls: 0 }, 0, 0)
    options()
    expect(screen.queryByRole('button', { name: 'Simulate' })).toBeNull()
  })

  it('is not offered on a paid kind it has no rules for', () => {
    renderRow(ONE, { banner_step_up: { ...stepUp, kind: 'something new' as 'scout' } })
    options()
    expect(screen.queryByRole('button', { name: 'Simulate' })).toBeNull()
  })

  it("climbs the row's steps, gives each climb's pick, and rings the box of the strip's card", async () => {
    const save = renderRow(TWO)
    const dialog = await open()
    expect(dialog.getByText('0 of 100')).toBeInTheDocument()
    expect(dialog.getByText('Odds for Kitasan Black')).toBeInTheDocument()
    // The strip in the window is the row's own.
    expect([...document.querySelectorAll('dialog .mlb-value')].map((cell) => cell.textContent)).toEqual(tenSteps(1))

    // Nothing but Rs, so only step 5's guarantees land, and steps 3 and 4 give the last of the ten: a slot nobody filled.
    roll(0.9)
    fireEvent.click(dialog.getByRole('button', { name: 'Pull 10' }))
    expect(dialog.getByRole('heading', { name: '★2 1' })).toBeInTheDocument()
    expect(dialog.getByRole('heading', { name: '★1 9' })).toBeInTheDocument()
    fireEvent.click(dialog.getByRole('button', { name: 'Pull all' }))
    expect(dialog.getByText('100 of 100')).toBeInTheDocument()
    expect(dialog.getByText('Kitasan Black').parentElement).toHaveTextContent('Pull 50')
    expect(dialog.getByText('Satono Diamond').parentElement).toHaveTextContent('Pull 100')
    expect(dialog.getByText('Other pick').parentElement).toHaveTextContent('Pulls 30, 40, 80, 90')
    expect(dialog.getByText('Simulated result').parentElement).toHaveTextContent('1x')
    expect(save).not.toHaveBeenCalled()
  })

  it('hands over the reserved copies at the end', async () => {
    renderRow(ONE, {}, 1)
    const dialog = await open()
    roll(0.9)
    fireEvent.click(dialog.getByRole('button', { name: 'Pull all' }))
    expect(dialog.getByText('Pulls 50, 100 · 1 from selectors')).toBeInTheDocument()
    expect(dialog.getByText('Simulated result').parentElement).toHaveTextContent('3x')
  })
})
