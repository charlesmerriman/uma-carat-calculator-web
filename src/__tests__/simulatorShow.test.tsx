// The show over a simulated run: when everything in it happens, and that watching
// it, skipping it or never having it are the same run. What a run gives is
// pullSimulator.test.ts, simulateRow.test.ts and BannerRowOddsCards.test.tsx.
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PullSimulator } from '../components/carat-calculator/PullSimulator'
import type { PullTier } from '../components/carat-calculator/sim-show/pullTiers'
import { CEREMONY_LANDS_MS, CEREMONY_MS, TURN_MS, WALL_MS, revealTimes } from '../components/carat-calculator/sim-show/revealTimes'
import { resetSimulatorViewForTests, setSimple } from '../components/carat-calculator/sim-show/simulatorView'
import { FINISH_MS, turnTimes } from '../components/carat-calculator/sim-show/turnTimes'
import { inputOf, resourcesOf, umaRow } from '../test/plannedRows'
import { TestQueryProvider } from '../test/TestQueryProvider'
import type { GachaPool } from '../types/gachaPool'
import { forgetMotionMode } from '../services/motionStore'

// The mode nobody has to pick: the tests' own is None (test/setup.ts).
beforeEach(forgetMotionMode)

describe("a reveal's times", () => {
  const ten = (changes: Record<number, PullTier> = {}) => Array.from({ length: 10 }, (_, i): PullTier => changes[i] ?? 'low')
  const times = (tiers: (PullTier | null)[], keys: (string | number)[] = tiers.map((_, i) => i), from = 0) => revealTimes(tiers, keys, from)

  it('is over in a second without an SSR, in under two with one, and in about three with the card you came for', () => {
    expect(times(ten()).end).toBeLessThan(1_000)
    expect(times(ten({ 3: 'top' })).end).toBeLessThan(1_800)
    expect(times(ten({ 3: 'top', 6: 'yours' })).end).toBeLessThan(3_600)
    // Ten SSRs at once don't add up.
    expect(times(Array(10).fill('top')).end).toBeLessThan(2_300)
    // A haul of everything a long "Pull all" can hold.
    expect(times(Array(24).fill('top'), undefined, WALL_MS).end).toBeLessThan(3_000)
  })

  it('turns the plain cards left to right, then the SSRs, then your card', () => {
    const { turns, tells, ceremonies } = times(ten({ 1: 'yours', 4: 'top' }))
    const plain = turns.filter((_, i) => i !== 1 && i !== 4) as number[]
    expect(plain).toEqual([...plain].sort((a, b) => a - b))
    expect(turns[4]).toBeGreaterThan(Math.max(...plain))
    expect(ceremonies).toHaveLength(1)
    expect(ceremonies[0].at).toBeGreaterThanOrEqual(turns[4]! + TURN_MS)
    // The held ones show their light, and no other card does.
    expect(tells.flatMap((tell, i) => (tell === null ? [] : [i]))).toEqual([1, 4])
  })

  it('holds one ceremony for two copies of a card, and one each for two cards', () => {
    expect(times(ten({ 2: 'yours', 7: 'yours' }), [0, 1, 'k', 3, 4, 5, 6, 'k', 8, 9]).ceremonies).toHaveLength(1)
    expect(times(ten({ 2: 'yours', 7: 'yours' })).ceremonies).toHaveLength(2)
  })

  it('never flashes twice within a second', () => {
    const { turns, flash, ceremonies } = times(ten({ 0: 'top', 3: 'top', 5: 'yours', 8: 'yours' }))
    const flashes = [turns[flash!]!, ...ceremonies.map(({ at }) => at + CEREMONY_LANDS_MS)]
    expect(flashes).toHaveLength(3)
    flashes.slice(1).forEach((at, i) => expect(at - flashes[i]).toBeGreaterThan(1_000))
    expect(CEREMONY_MS).toBeGreaterThan(1_000)
  })

  it('leaves alone a card that was already face up', () => {
    const { turns } = times([null, null, 'low', 'low'])
    expect(turns.slice(0, 2)).toEqual([null, null])
  })

  it('gives a whole plan six seconds at most, however long it is, and a lucky banner more of them', () => {
    const plan = (count: number) => turnTimes(Array.from({ length: count }, (_, i) => (i === 0 ? 'best' : i % 2 ? 'came' : 'none')))
    for (const count of [1, 3, 13, 56, 200]) {
      const turns = plan(count)
      expect(turns.reduce((sum, turn) => sum + turn, FINISH_MS)).toBeLessThanOrEqual(6_000)
    }
    const [best, came, none] = plan(13)
    expect(best).toBeGreaterThan(came)
    expect(came).toBeGreaterThan(none)
  })
})

describe('the simulator, watched', () => {
  const pool: GachaPool = {
    gacha: 30250,
    odds: { 1: 0.775, 2: 0.18, 3: 0.045 },
    cards: [
      { id: 1001, game_id: 100_001, name: 'Uma 1001', rarity: 3, rate: 0.0075, image: null },
      { id: 3, game_id: 100_003, name: 'Tokai Teio', rarity: 3, rate: null, image: '3.png' },
      { id: 4, game_id: 100_004, name: 'Gold Ship', rarity: 2, rate: null, image: '4.png' },
      { id: null, game_id: 100_999, name: 'Haru Urara', rarity: 1, rate: null, image: null },
    ],
  }
  /** What each of the next pulls gives: 0 your card, 0.02 another ★3, 0.1 a ★2, 0.5 a ★1. The last goes on for ever. */
  const roll = (...values: number[]) => {
    let next = 0
    return vi.spyOn(Math, 'random').mockImplementation(() => values[Math.min(next++, values.length - 1)])
  }

  beforeEach(() => {
    vi.useFakeTimers()
    // jsdom has no canvas and says so on every call. Without one nothing is painted, which is all this needs.
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ pool })))
  })
  afterEach(() => {
    setSimple(false)
    vi.useRealTimers()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  const open = async (pulls = 30) => {
    const planned = umaRow(1, pulls)
    const view = render(
      <TestQueryProvider>
        <PullSimulator
          bannerName="Uma 1001"
          row={{ ...inputOf([planned]), plannedBanner: planned, resources: resourcesOf(), fundedReservedCopies: 0 }}
          odds={[0.5, 0.3, 0.2, 0, 0, 0]}
          onClose={() => {}}
        />
      </TestQueryProvider>
    )
    await act(async () => { await vi.advanceTimersByTimeAsync(10) })
    expect(screen.getByRole('button', { name: 'Pull all' })).toBeEnabled()
    return view
  }
  const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }))
  const wait = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms) })
  const count = () => screen.getByRole('status').textContent
  const playing = () => document.querySelector('[data-turning]') !== null
  /** Every figure, name and box of the window, without the ways of drawing them. */
  const tally = () => [count(), ...[...document.querySelectorAll('dialog ul')].map((list) => list.textContent), ...screen.queryAllByRole('heading', { level: 3 }).map((one) => one.textContent)]

  it('turns the cards over first, and only then counts them', async () => {
    await open()
    roll(0.5)
    press('Pull 10')
    expect(playing()).toBe(true)
    expect(count()).toBe('0 of 30')
    await wait(1_000)
    expect(playing()).toBe(false)
    expect(count()).toBe('10 of 30')
  })

  it('gives the same run in Simple, watched or skipped', async () => {
    const values = [0.5, 0.1, 0.02, 0.5, 0, 0.5, 0.1, 0.02, 0.5, 0.5, 0.1]
    const runOf = async (watch: () => Promise<unknown> | void) => {
      await open()
      roll(...values)
      press('Pull all')
      await watch()
      const seen = tally()
      cleanup()
      return seen
    }
    const watched = await runOf(() => wait(6_000))
    const skipped = await runOf(() => { fireEvent.click(screen.getByRole('dialog')) })
    setSimple(true)
    const simple = await runOf(() => {})
    expect(watched[0]).toMatch(/^30 of 30/)
    expect(skipped).toEqual(watched)
    expect(simple).toEqual(watched)
  })

  it.each(['a click', 'a key', 'a hidden tab'])('is over on %s', async (how) => {
    await open()
    roll(0.5, 0.02, 0.5)
    press('Pull 10')
    expect(playing()).toBe(true)
    if (how === 'a click') fireEvent.click(screen.getByRole('dialog'))
    if (how === 'a key') fireEvent.keyDown(document.body, { key: ' ' })
    if (how === 'a hidden tab') {
      vi.spyOn(document, 'hidden', 'get').mockReturnValue(true)
      fireEvent(document, new Event('visibilitychange'))
    }
    expect(playing()).toBe(false)
    // Said for a screen reader with the count.
    expect(count()).toBe('10 of 30. Tokai Teio')
  })

  it('leaves Tab and Escape to the window', async () => {
    await open()
    roll(0.5)
    press('Pull 10')
    fireEvent.keyDown(document.body, { key: 'Tab' })
    fireEvent.keyDown(document.body, { key: 'Escape' })
    expect(playing()).toBe(true)
  })

  it('pulls on at once over plain cards, and turns a ★3 over before it pulls past it', async () => {
    await open()
    roll(0.5)
    press('Pull 10')
    press('Pull 10')
    expect(count()).toBe('10 of 30')
    expect(playing()).toBe(true)
    await wait(1_000)
    expect(count()).toBe('20 of 30')

    roll(0.02)
    press('Pull 10')
    press('Pull 10')
    expect(playing()).toBe(false)
    expect(count()).toBe('30 of 30. Tokai Teio')
  })

  it('gives your card her own moment, with her name, once', async () => {
    await open()
    roll(0.5, 0, 0, 0.5)
    press('Pull 10')
    const ceremony = document.querySelector<HTMLElement>('.sim-ceremony')!
    expect(within(ceremony).getByText('Uma 1001')).toBeInTheDocument()
    expect(within(ceremony).getByText('2x · Pulls 2, 3')).toBeInTheDocument()
    expect(document.querySelectorAll('.sim-ceremony')).toHaveLength(1)
    await wait(4_000)
    expect(document.querySelector('.sim-ceremony')).toBeNull()
  })

  it('has every card up at once where less motion is asked for', async () => {
    await open()
    vi.spyOn(window, 'matchMedia').mockReturnValue({ matches: true } as MediaQueryList)
    roll(0, 0.5)
    press('Pull 10')
    expect(playing()).toBe(false)
    expect(document.querySelector('.sim-ceremony, dialog canvas')).toBeNull()
    expect(count()).toBe('10 of 30. Uma 1001')
  })

  it('remembers Simple on the device, and never plays a run already seen', async () => {
    await open()
    roll(0.5)
    press('Pull 10')
    fireEvent.click(screen.getByRole('switch', { name: 'Simple' }))
    expect(count()).toBe('10 of 30')
    expect(localStorage.getItem('uma-simulator-view')).toBe('simple')
    fireEvent.click(screen.getByRole('switch', { name: 'Simple' }))
    expect(playing()).toBe(false)
    fireEvent.click(screen.getByRole('switch', { name: 'Simple' }))
    cleanup()

    // The next visit reads it from the device.
    resetSimulatorViewForTests()
    await open()
    expect(screen.getByRole('switch', { name: 'Simple' })).toBeChecked()
    press('Pull 10')
    expect(count()).toBe('10 of 30')
    expect(playing()).toBe(false)
  })

  it('starts over from the middle of a show', async () => {
    await open()
    roll(0.02)
    press('Pull all')
    press('Start over')
    expect(playing()).toBe(false)
    expect(count()).toBe('0 of 30')
  })

  it('leaves nothing running when the window closes', async () => {
    // A canvas that takes every call, so the confetti's loop really runs.
    vi.mocked(HTMLCanvasElement.prototype.getContext).mockReturnValue(new Proxy({}, { get: () => () => {}, set: () => true }) as never)
    const frames = vi.spyOn(window, 'requestAnimationFrame')
    const { unmount } = await open()
    roll(0)
    press('Pull 10')
    await wait(200)
    const drawn = frames.mock.calls.length
    expect(drawn).toBeGreaterThan(1)
    unmount()
    await wait(6_000)
    expect(frames).toHaveBeenCalledTimes(drawn)
  })
})
