/**
 * The one "New Paid Banner" button, and the staged row that asks what it is for:
 * uma or support first, then (optionally) which kind of paid banner.
 *
 * Every staged row is drawn twice, the phone card and the table row, and jsdom
 * applies no CSS, so both are here. `both()` checks they agree and hands back one.
 */
import { useState } from 'react'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { BannerRow } from '../components/carat-calculator/BannerRow'
import { BannerTypeIcon } from '../components/carat-calculator/BannerTypeBadge'
import { CaratCalculator } from '../components/carat-calculator/CaratCalculator'
import { StagedBannerRow } from '../components/carat-calculator/StagedBannerRow'
import { DEFAULT_CONSTANTS } from '../constants/gameConstants'
import { EMPTY_BANNER_RESOURCES } from '../hooks/bannerResources'
import { CalculatorContext } from '../services/CalculatorContext'
import { DEFAULT_GUEST_STATS } from '../services/guestMigration'
import type { BannerStepUp, UserPlannedBanner } from '../types'
import type { CalculatorContextType } from '../types/calculator'
import { ownedCopiesOf } from '../test/ownedCopies'
import { TestQueryProvider } from '../test/TestQueryProvider'
import { choosePaidPool } from '../utils/bannerHelpers'
import { paidKindsIn } from '../utils/paidBanner'

// Not what these tests are about, and each wants a page's worth of context.
vi.mock('../components/carat-calculator/IncomeForm', () => ({ IncomeForm: () => null }))
vi.mock('../components/carat-calculator/PlanSwitcher', () => ({ PlanSwitcher: () => null }))
vi.mock('../components/carat-calculator/CaratForecastChart', () => ({ CaratForecastChart: () => null }))

beforeEach(() => {
  // A touch screen, so the picker is the site's own sheet and its options can be read.
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query === '(pointer: coarse)',
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }))
  vi.stubGlobal('IntersectionObserver', class {
    observe() {}
    disconnect() {}
  })
})
afterEach(() => {
  cleanup()
  edited.mockClear()
  vi.unstubAllGlobals()
})

const inDays = (days: number): string => new Date(Date.now() + days * 86_400_000).toISOString()

const paidBanner = (id: number, kind: BannerStepUp['kind'], card_type: BannerStepUp['card_type'], endsIn = 20): BannerStepUp => ({
  id,
  kind,
  card_type,
  name: `${card_type} ${kind} ${id}`,
  banner_timeline: { id, name: 'Window', start_date: inDays(endsIn - 15), end_date: inDays(endsIn) } as BannerStepUp['banner_timeline'],
  anniversary_event: null,
  banner_count: 3,
  max_steps: kind === 'stamp' ? 170 : 15,
  jp_cutoff_date: null,
  image: null,
  admin_comments: '',
  order: 0,
})

const UMA_STEP_UP = paidBanner(1, 'step_up', 'uma')
const UMA_SCOUT = paidBanner(2, 'scout', 'uma')
const SUPPORT_STEP_UP = paidBanner(3, 'step_up', 'support')
const SUPPORT_SCOUT = paidBanner(4, 'scout', 'support')
const SUPPORT_STAMP = paidBanner(5, 'stamp', 'support')
const CATALOGUE = [UMA_STEP_UP, UMA_SCOUT, SUPPORT_STEP_UP, SUPPORT_SCOUT, SUPPORT_STAMP]

/** What the row was last set to. */
const edited = vi.fn<(banner: UserPlannedBanner) => void>()
const row = () => edited.mock.lastCall?.[0]

/** One staged row, holding its own edits as the calculator does. */
function Staged({ initial, banners }: { initial: Partial<UserPlannedBanner>; banners: BannerStepUp[] }) {
  const [staged, setStaged] = useState<UserPlannedBanner>({ tempId: 1, number_of_pulls: 0, reserved_copies: 0, ...initial } as UserPlannedBanner)
  return (
    <StagedBannerRow
      stagedBanner={staged}
      setStagedBanner={(banner) => {
        edited(banner)
        setStaged(banner)
      }}
      onConfirm={vi.fn()}
      onDiscard={vi.fn()}
      umaBannerData={[]}
      supportBannerData={[]}
      stepUpBannerData={banners}
      userPlannedBannerData={[]}
      stagedBanners={[staged]}
      constants={DEFAULT_CONSTANTS}
    />
  )
}

const renderStaged = (initial: Partial<UserPlannedBanner> = { initialBannerType: 'StepUp' }, banners = CATALOGUE) =>
  render(<MemoryRouter><Staged initial={initial} banners={banners} /></MemoryRouter>)

/** The two layouts' copies of one control: that many, and all of them saying the same. */
function both(elements: HTMLElement[]): HTMLElement {
  expect(elements).toHaveLength(2)
  expect(elements[0].textContent).toBe(elements[1].textContent)
  expect(elements[0].getAttribute('aria-pressed')).toBe(elements[1].getAttribute('aria-pressed'))
  return elements[0]
}
const inGroup = (group: string, name: string) =>
  both(screen.getAllByRole('group', { name: group }).map((one) => within(one).getByRole('button', { name })))
const pool = (name: 'Uma' | 'Support') => inGroup('Uma or support', name)
const kind = (name: string) => inGroup('Type of paid banner', name)
const kindsOffered = () =>
  screen.queryAllByRole('group', { name: 'Type of paid banner' }).slice(0, 1)
    .flatMap((group) => within(group).getAllByRole('button').map((button) => button.textContent))
const pressed = (button: HTMLElement) => button.getAttribute('aria-pressed') === 'true'
const pickers = () => screen.queryAllByRole('button', { name: /^Paid .*Banners:/ })
const openPicker = () => fireEvent.click(both(pickers()))
const closePicker = () => fireEvent.click(screen.getByRole('button', { name: 'Close' }))
const options = () => screen.getAllByRole('option').map((option) => option.textContent ?? '')

describe('a staged paid row', () => {
  it('asks uma or support, and offers no list until it is told', () => {
    renderStaged()
    expect([pressed(pool('Uma')), pressed(pool('Support'))]).toEqual([false, false])
    expect(pickers()).toEqual([])
    expect(kindsOffered()).toEqual([])
    // Steps, scouts or pulls: there is no saying yet, so nothing to type either.
    for (const field of screen.getAllByLabelText('Number of pulls')) expect(field).toBeDisabled()

    fireEvent.click(pool('Uma'))
    expect([pressed(pool('Uma')), pressed(pool('Support'))]).toEqual([true, false])
    openPicker()
    expect(options()).toHaveLength(2)
    for (const option of options()) expect(option).toMatch(/uma (step_up|scout)/)
  })

  it('narrows the list by type, naming each option only while they are mixed', () => {
    renderStaged()
    fireEvent.click(pool('Support'))
    expect(kindsOffered()).toEqual(['All', 'Step-Up', 'Paid Scouts', 'Stamp Banner'])
    expect(pressed(kind('All'))).toBe(true)
    openPicker()
    const mixed = options()
    expect(mixed).toHaveLength(3)
    expect(['Step-Up', 'Paid Scouts', 'Stamp Banner'].map((name, index) => mixed[index].includes(name))).toEqual([true, true, true])
    closePicker()

    fireEvent.click(kind('Stamp Banner'))
    openPicker()
    expect(options()).toHaveLength(1)
    expect(options()[0]).toContain('support stamp 5')
    expect(options()[0]).not.toContain('Stamp Banner')
  })

  it('offers only the types it has a banner for, and no filter for one type', () => {
    // The only uma Stamp Banner has ended.
    renderStaged(undefined, [...CATALOGUE, paidBanner(6, 'stamp', 'uma', -1)])
    fireEvent.click(pool('Uma'))
    expect(kindsOffered()).toEqual(['All', 'Step-Up', 'Paid Scouts'])
    cleanup()

    renderStaged(undefined, [UMA_STEP_UP, SUPPORT_SCOUT])
    fireEvent.click(pool('Uma'))
    expect(kindsOffered()).toEqual([])
  })

  it('drops the banner, its counts and the filter when the answer changes', () => {
    renderStaged()
    fireEvent.click(pool('Support'))
    fireEvent.click(kind('Stamp Banner'))
    openPicker()
    fireEvent.click(screen.getByRole('option'))
    expect(row()?.banner_step_up?.id).toBe(5)
    fireEvent.change(screen.getAllByLabelText('Number of pulls')[0], { target: { value: '13' } })
    // In fives, as on the sheet.
    expect(row()?.number_of_pulls).toBe(15)

    // Pressing the answer it has changes nothing.
    fireEvent.click(pool('Support'))
    expect(row()).toMatchObject({ banner_step_up: { id: 5 }, number_of_pulls: 15 })

    fireEvent.click(pool('Uma'))
    expect(row()).toMatchObject({ initialBannerType: 'StepUp', initialPaidPool: 'uma', banner_step_up: undefined, number_of_pulls: 0 })
    expect(pressed(kind('All'))).toBe(true)
    expect(both(pickers())).toHaveTextContent('Select a paid uma banner…')
  })

  it('keeps a banner the type filter leaves out of the list', () => {
    renderStaged({ initialBannerType: 'StepUp', banner_step_up: SUPPORT_SCOUT, number_of_pulls: 2 })
    fireEvent.click(kind('Step-Up'))
    expect(edited).not.toHaveBeenCalled()
    expect(both(pickers())).toHaveTextContent('support scout 4')
  })

  it('has its answer already when it arrives with its banner', () => {
    // The shape hooks/useStageBanner stages: the banner, and nothing about its pool.
    renderStaged({ initialBannerType: 'StepUp', banner_step_up: SUPPORT_SCOUT, number_of_pulls: 2 })
    expect([pressed(pool('Uma')), pressed(pool('Support'))]).toEqual([false, true])
    expect(both(pickers())).toHaveTextContent('support scout 4')
    for (const field of screen.getAllByLabelText('Number of scouts')) expect(field).toHaveValue('2')
  })

  it('asks nothing on an ordinary row', () => {
    renderStaged({ initialBannerType: 'Uma' })
    expect(screen.queryByRole('group', { name: 'Uma or support' })).toBeNull()
    expect(screen.getAllByRole('button', { name: /^Uma Banners:/ })).toHaveLength(2)
    for (const field of screen.getAllByLabelText('Number of pulls')) expect(field).toBeEnabled()
  })
})

describe('a planned paid row', () => {
  it("switches within its own pool, and its list names each option's type", () => {
    const planned = { id: 9, number_of_pulls: 7, reserved_copies: 0, banner_step_up: SUPPORT_SCOUT } as UserPlannedBanner
    const setPlanned = vi.fn()
    render(
      <TestQueryProvider>
        <MemoryRouter>
          <BannerRow
            plannedBanner={planned}
            userPlannedBannerData={[planned]}
            clubRankData={[]}
            teamTrialsRankData={[]}
            championsMeetingRankData={[]}
            userStatsData={DEFAULT_GUEST_STATS}
            umaBannerData={[]}
            supportBannerData={[]}
            stepUpBannerData={CATALOGUE}
            userStepUpSelectionData={[]}
            constants={DEFAULT_CONSTANTS}
            setUserPlannedBannerData={setPlanned}
            onDelete={vi.fn()}
            pullSources={{ tickets: true, paid: true }}
            ownedCopies={ownedCopiesOf()}
            resources={EMPTY_BANNER_RESOURCES}
          />
        </MemoryRouter>
      </TestQueryProvider>
    )
    // Uma or support was settled when it was staged.
    expect(screen.queryByRole('group', { name: 'Uma or support' })).toBeNull()
    expect(both(pickers())).not.toHaveTextContent('Paid Scouts')
    openPicker()
    expect(options()).toHaveLength(3)
    fireEvent.click(screen.getByRole('option', { name: /support stamp 5.*Stamp Banner/ }))
    expect(setPlanned.mock.lastCall?.[0]).toMatchObject([{ id: 9, banner_step_up: { id: 5 }, number_of_pulls: 10 }])
  })
})

describe('choosePaidPool', () => {
  it('stays a paid row even when nothing said it was one but its banner', () => {
    const arrived = { tempId: 1, number_of_pulls: 10, reserved_copies: 2, banner_step_up: SUPPORT_STEP_UP } as UserPlannedBanner
    expect(choosePaidPool(arrived, 'support')).toBe(arrived)
    expect(choosePaidPool(arrived, 'uma')).toEqual({
      tempId: 1, number_of_pulls: 0, reserved_copies: 0, banner_step_up: undefined, initialBannerType: 'StepUp', initialPaidPool: 'uma',
    })
  })
})

it('names the kinds in one order, an older API included', () => {
  expect(paidKindsIn([SUPPORT_STAMP, SUPPORT_SCOUT, {}])).toEqual(['step_up', 'scout', 'stamp'])
})

describe('the type icon', () => {
  const draw = (props: Parameters<typeof BannerTypeIcon>[0]): string => {
    const { container, unmount } = render(<BannerTypeIcon {...props} />)
    const drawn = container.querySelector('svg')!.innerHTML
    unmount()
    return drawn
  }

  it('is the uma or support shape with a mark in it, once a bannerless paid row knows which', () => {
    const neutral = draw({ type: 'StepUp', unpicked: true })
    const uma = draw({ type: 'StepUp', unpicked: true, paidPool: 'uma' })
    const support = draw({ type: 'StepUp', unpicked: true, paidPool: 'support' })
    expect(uma.startsWith(draw({ type: 'Uma' }))).toBe(true)
    expect(support.startsWith(draw({ type: 'Support' }))).toBe(true)
    expect(new Set([neutral, uma, support, draw({ type: 'Uma' }), draw({ type: 'Support' })]).size).toBe(5)
  })

  it("is the banner's own type once it has one, whichever cards it is for", () => {
    const kinds = (['step_up', 'scout', 'stamp'] as const).map((paid) => draw({ type: 'StepUp', paid }))
    expect(new Set(kinds).size).toBe(3)
    expect(draw({ type: 'StepUp', paid: 'scout', paidPool: 'support' })).toBe(kinds[1])
  })
})

describe('the add buttons', () => {
  function Calculator() {
    const [stagedBanners, setStagedBanners] = useState<UserPlannedBanner[]>([])
    const value = {
      userStatsData: DEFAULT_GUEST_STATS,
      clubRankData: [], teamTrialsRankData: [], championsMeetingRankData: [], leagueOfHeroesRankData: [],
      umaBannerData: [], supportBannerData: [], stepUpBannerData: CATALOGUE, userStepUpSelectionData: [],
      userPlannedBannerData: [], stagedBanners, setStagedBanners, setUserPlannedBannerData: vi.fn(),
      anniversaryEventData: [], scenarioData: [], dailyLegendRaceData: [], userPlannedPurchaseData: [], incomeLedger: [], careerPeriods: [],
      calculationConstants: DEFAULT_CONSTANTS, plans: [], activePlanId: null,
    } as unknown as CalculatorContextType
    return <CalculatorContext.Provider value={value}><CaratCalculator /></CalculatorContext.Provider>
  }

  it('are three, and the paid one stages a row that asks', () => {
    render(<TestQueryProvider><MemoryRouter><Calculator /></MemoryRouter></TestQueryProvider>)
    expect(screen.getAllByRole('button', { name: /^New .* Banner$/ }).map((button) => button.querySelector('.sr-only')?.textContent))
      .toEqual(['New Uma Banner', 'New Support Banner', 'New Paid Banner'])

    fireEvent.click(screen.getByRole('button', { name: 'New Paid Banner' }))
    expect(pressed(pool('Uma'))).toBe(false)
    expect(pickers()).toEqual([])
    // Two presses to the list.
    fireEvent.click(pool('Support'))
    expect(both(pickers())).toHaveTextContent('Select a paid support banner…')
  })

  it('never draws the row stretched when the answer makes it taller', async () => {
    // jsdom lays nothing out, and Framer Motion reads this one method: a row is
    // 64px until its list is there, then 84.
    const measured = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      const height = this.querySelector('[aria-label="Uma or support"]') && pickers().length > 0 ? 84 : 64
      return new DOMRect(0, 0, 1000, height)
    })
    try {
      render(<TestQueryProvider><MemoryRouter><Calculator /></MemoryRouter></TestQueryProvider>)
      fireEvent.click(screen.getByRole('button', { name: 'New Paid Banner' }))
      const row = document.querySelector('.banner-grid--staged.staged-surface')!.parentElement!
      const frame = () => act(() => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())))
      // Its entrance first, so what is read below is the answer's doing.
      await act(() => new Promise<void>((resolve) => setTimeout(resolve, 300)))

      fireEvent.click(pool('Uma'))
      const drawn = [row.style.transform]
      for (let i = 0; i < 4; i++) {
        await frame()
        drawn.push(row.style.transform)
      }
      expect(drawn.filter((transform) => transform.includes('scale'))).toEqual([])
    } finally {
      measured.mockRestore()
    }
  })
})
