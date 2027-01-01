// The Simulate button and its window, driven by hand: the run plays, can be
// skipped and run again, and never touches the plan. What a run gives and how
// lucky it was are planRun.test.ts and planLuck.test.ts.
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SimulatePlanButton } from '../components/carat-calculator/plan-run/SimulatePlanButton'
import { setSimple } from '../components/carat-calculator/sim-show/simulatorView'
import { DEFAULT_CONSTANTS } from '../constants/gameConstants'
import { DEFAULT_GUEST_STATS } from '../services/guestMigration'
import { projectBannerResources } from '../hooks/useBannerResources'
import { CalculatorContext } from '../services/CalculatorContext'
import { ownedCopiesOf } from '../test/ownedCopies'
import { inputOf, scoutRow, stampRow, stepUpRow, supportRow, umaRow } from '../test/plannedRows'
import { seeded } from '../test/seededRuns'
import { copyImage, downloadImage, renderNodeToPng, shareSupport } from '../utils/shareImage'
import type { CalculatorContextType, UserPlannedBanner, UserStats } from '../types'
import { forgetMotionMode } from '../services/motionStore'

// Drawing needs a real browser; what is drawn is read out of the page instead.
vi.mock('../utils/shareImage', () => ({
  renderNodeToPng: vi.fn(() => Promise.resolve({ blob: new Blob(['png'], { type: 'image/png' }), missingArt: 0 })),
  shareSupport: vi.fn(() => ({ copy: true, share: false, preferShare: false })),
  newDrawCache: () => ({ fonts: new Map(), images: new Map() }),
  copyImage: vi.fn(() => Promise.resolve()),
  shareImageFile: vi.fn(),
  downloadImage: vi.fn(),
}))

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
/** Plays this many banners on, each drawn before the next one's wait begins. No turn is longer than this on a plan of three. */
const turns = async (count: number, ms = 800) => {
  for (let i = 0; i < count; i++) await act(async () => { await vi.advanceTimersByTimeAsync(ms) })
}
/** A figure box of the window: its number, and the plan's own under it. The picture has boxes of the same name after it. */
const figures = (label: string) =>
  [...screen.getAllByText(label)[0].parentElement!.children].slice(1).map((line) => Number(line.textContent!.replace(/[^\d.-]/g, '')))
const resultName = () => screen.getByRole('heading', { level: 3 }).textContent!
const RESULT = /^(Luckier than|Unluckier than|Same as) \d+(\.\d)?% of runs$/

// The mode nobody has to pick: the tests' own is None (test/setup.ts).
beforeEach(forgetMotionMode)

describe('the Simulate window', () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: new Date('2098-12-29T12:00:00Z') })
    vi.spyOn(Math, 'random').mockImplementation(seeded(4))
  })
  afterEach(() => {
    setSimple(false)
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
    expect(resultName()).toMatch(RESULT)
    expect(screen.getByRole('status')).toHaveTextContent(/^(Luckier than|Unluckier than|Same as) \d+(\.\d)?% of runs\.$/)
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
    expect(resultName()).toMatch(RESULT)
    // A long plan is read to its end, where the button is; the new run starts at the top.
    const scroller = document.querySelector('dialog .overflow-y-auto')!
    scroller.scrollTop = 500
    press('Run again')
    expect(scroller.scrollTop).toBe(0)
    expect(resultName()).toBe('Uma 1001')
    await turns(2)
    expect(resultName()).toMatch(RESULT)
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
    expect(resultName()).toMatch(RESULT)
  })

  it('has nothing to wait for in Simple, and never plays a run already seen', async () => {
    setSimple(true)
    show([umaRow(1, 100), umaRow(2, 100)])
    await open()
    const name = resultName()
    expect(name).toMatch(RESULT)
    fireEvent.click(screen.getByRole('switch', { name: 'Simple' }))
    expect(resultName()).toBe(name)
    // The next run is the show's again.
    press('Run again')
    expect(resultName()).toBe('Uma 1001')
  })

  it('goes to the result on a click or a key anywhere, and not on one that moves the focus', async () => {
    show([umaRow(1, 100), umaRow(2, 100)])
    await open()
    fireEvent.keyDown(document.body, { key: 'Tab' })
    expect(resultName()).toBe('Uma 1001')
    fireEvent.keyDown(document.body, { key: 'ArrowRight' })
    expect(resultName()).toMatch(RESULT)
    press('Run again')
    expect(resultName()).toBe('Uma 1001')
    fireEvent.click(screen.getByRole('dialog'))
    expect(resultName()).toMatch(RESULT)
  })

  it('counts the cards and the pulls along with the run', async () => {
    show([umaRow(1, 100), umaRow(2, 100)])
    await open()
    expect(figures('Pulls')).toEqual([0, 200])
    await turns(1)
    const [half] = figures('Pulls')
    expect(half).toBeGreaterThan(0)
    await turns(1)
    expect(figures('Pulls')[0]).toBeGreaterThan(half)
  })

  it('never takes long: fifty-six banners are over in six seconds', async () => {
    show(Array.from({ length: 28 }, (_, i) => [umaRow(i + 1, 10), supportRow(i + 1, 10)]).flat())
    await open()
    // Each turn's own share is turnTimes', whose sum simulatorShow.test.tsx holds to the six seconds.
    await turns(56, 200)
    expect(resultName()).toMatch(RESULT)
  })

  it('shows a step-up and a batch of scouts for what they gave', async () => {
    show([umaRow(1, 100), stepUpRow(2, 5), scoutRow(3, 2)], null)
    await open()
    expect(screen.getByRole('heading', { name: 'Simulated: Your Plan' })).toBeInTheDocument()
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

  describe('its picture', () => {
    /** The picture as drawn: the panel's off-screen copy. */
    const picture = () => document.querySelector<HTMLElement>('.share-picture')!
    const figure = (label: string) => within(picture()).getByText(label).nextElementSibling!.textContent
    const share = async () => {
      press('Skip')
      press('Share picture')
      await act(async () => { await vi.advanceTimersByTimeAsync(100) })
    }
    const lastFile = () => vi.mocked(downloadImage).mock.lastCall![1]

    it('says it was simulated, and never a carat or a ticket, over budget too', async () => {
      const banners = [umaRow(1, 100), stampRow(2, 130), umaRow(3, 400), umaRow(4, 400), umaRow(5, 400)]
      show(banners)
      await open()
      await share()
      expect(figures('Carats left')[1]).toBeLessThan(0)
      expect(within(picture()).getByRole('heading', { hidden: true })).toHaveTextContent('Simulated Pull Plan')
      expect(picture()).toHaveTextContent(resultName())
      expect(picture().textContent).not.toMatch(/carats?\b(?!calculator)|tickets?\b/i)
      expect(picture()).toHaveTextContent('Main plan. Try yours at')
      // The Stamp Banner is no part of the run, so it is in neither figure.
      expect(figure('Banners')).toBe('4')
      expect(figure('Pulls')).toBe(figures('Pulls')[0].toLocaleString())
      expect(within(picture()).queryByText('Paid 2')).not.toBeInTheDocument()
      // The drawer copies an svg's insides without their classes: a colour set by one is lost.
      expect(picture().querySelectorAll('svg [class]')).toHaveLength(0)
      expect(renderNodeToPng).toHaveBeenLastCalledWith(picture(), expect.anything())
    })

    it('leaves the plan name out of the picture and the file when asked', async () => {
      show([umaRow(1, 100), umaRow(2, 100)])
      await open()
      await share()
      press('Download')
      expect(lastFile()).toMatch(/^simulated-main-plan-2098-12-29-\d{4}\.png$/)
      fireEvent.click(screen.getByRole('checkbox', { name: 'Plan name' }))
      expect(picture()).not.toHaveTextContent('Main plan')
      await act(async () => { await vi.advanceTimersByTimeAsync(400) })
      press('Download')
      expect(lastFile()).not.toContain('main-plan')
    })

    it('has no name to offer on a guest\'s plan', async () => {
      show([umaRow(1, 100), umaRow(2, 100)], null)
      await open()
      await share()
      expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()
      expect(picture()).not.toHaveTextContent('Your Plan')
      expect(picture()).toHaveTextContent('Try yours at')
    })

    it('opens its panel inside the window, answers there, and takes Escape for itself', async () => {
      show([umaRow(1, 100), umaRow(2, 100)])
      await open()
      await share()
      const dialog = screen.getByRole('dialog')
      expect(shareSupport).toHaveBeenCalled()
      await act(async () => { fireEvent.click(within(dialog).getByRole('button', { name: 'Copy' })) })
      expect(copyImage).toHaveBeenCalled()
      expect(within(dialog).getByText('Picture copied. Paste it wherever you like.')).toBeInTheDocument()

      // Handled, so the browser doesn't go on to close the window.
      expect(fireEvent.keyDown(within(dialog).getByRole('button', { name: 'Copy' }), { key: 'Escape' })).toBe(false)
      expect(screen.queryByRole('button', { name: 'Copy' })).not.toBeInTheDocument()
      expect(dialog).toBeInTheDocument()
      expect(fireEvent.keyDown(dialog, { key: 'Escape' })).toBe(true)
    })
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
