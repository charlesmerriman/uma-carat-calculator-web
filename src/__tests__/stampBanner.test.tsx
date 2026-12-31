/**
 * Stamp Banners (utils/stampBanner.ts): the money and the odds against the
 * known figures, then the same rule against walking every path, then the row.
 */
import { useState } from 'react'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { BannerArt } from '../components/carat-calculator/BannerArt'
import { BannerRow } from '../components/carat-calculator/BannerRow'
import { BannerTypeBadge } from '../components/carat-calculator/BannerTypeBadge'
import { StampList } from '../components/selectors/StampList'
import { NumberField } from '../components/NumberField'
import { formatStepUpChip } from '../components/timeline/timelineShared'
import { DEFAULT_CONSTANTS } from '../constants/gameConstants'
import { projectBannerResources } from '../hooks/useBannerResources'
import { DEFAULT_GUEST_STATS } from '../services/guestMigration'
import { ownedCopiesOf } from '../test/ownedCopies'
import type { BannerStepUp, BannerTimeline, UserPlannedBanner, UserStats } from '../types'
import { comparePlannedBanners, getPaidCountStatus, plannedBannerTarget, plannedCountDate } from '../utils/bannerHelpers'
import { bannerRowFigures } from '../utils/bannerRowFigures'
import { buildStampChips } from '../utils/countChips'
import { hasLadder, paidCountText, simulatedKind } from '../utils/paidBanner'
import {
  STAMP_MOST_PULLS,
  applyStampStrategy,
  averageStampCost,
  pullsToFinish,
  stampChances,
  stampChanceText,
  stampGoals,
  wholeStampPulls,
} from '../utils/stampBanner'

vi.mock('react-select', () => ({ default: () => null }))
afterEach(cleanup)

const chances = (pulls: number) => stampChances(pulls, DEFAULT_CONSTANTS)
const percent = (chance: number) => Number((chance * 100).toFixed(2))
const average = (pulls: number) => averageStampCost(pulls, DEFAULT_CONSTANTS)

/**
 * The same answers with no rule at all: every way the stamps can fall, buying as
 * a player would. Money is in units of 750. A full sheet is cashed in as soon as
 * two units are left, and a single one left buys a 5-pull.
 */
function walk(units: number): { atLeast: number[]; spent: number } {
  const odds = DEFAULT_CONSTANTS.stamp_odds.map((odd) => odd / 100)
  let states = new Map([['0,0,0', 1]]) // unused stamps, SSRs, units spent
  const atLeast = [0, 0, 0]
  let spent = 0
  while (states.size > 0) {
    const next = new Map<string, number>()
    for (const [key, chance] of states) {
      const [stamps, ssrs, used] = key.split(',').map(Number)
      const guaranteed = stamps >= 10 && units - used >= 2
      if (ssrs === 3 || (!guaranteed && units - used < 1)) {
        for (let got = 1; got <= ssrs; got++) atLeast[got - 1] += chance
        spent += chance * used
        continue
      }
      odds.forEach((odd, index) => {
        const after = `${stamps + index + 1 - (guaranteed ? 10 : 0)},${ssrs + (guaranteed ? 1 : 0)},${used + (guaranteed ? 2 : 1)}`
        next.set(after, (next.get(after) ?? 0) + chance * odd)
      })
    }
    states = next
  }
  return { atLeast, spent: spent * 750 }
}

describe('the known figures', () => {
  it('rolls 1.82 stamps on average', () => {
    const mean = DEFAULT_CONSTANTS.stamp_odds.reduce((sum, odd, index) => sum + (odd / 100) * (index + 1), 0)
    expect(mean).toBeCloseTo(1.82, 10)
  })

  it('finishes 99.66% of the time on 19,500, and 15,630 is the average', () => {
    expect(percent(chances(130)[2])).toBe(99.66)
    expect(Math.round(average(170))).toBe(15_630)
  })

  it('takes at least 7,500 and at most 25,500', () => {
    // Five stamps on every roll: possible with 50 pulls, and not with 45.
    expect(chances(50)[2]).toBeGreaterThan(0)
    expect(chances(45)[2]).toBe(0)
    expect(STAMP_MOST_PULLS).toBe(170)
    expect(chances(170)[2]).toBe(1)
    expect(chances(165)[2]).toBeLessThan(1)
  })

  it('needs the guaranteed 10-pulls to give stamps too', () => {
    // 96.06% is what 19,500 gives if they don't: two rolls fewer, which is 120 pulls here.
    expect(percent(chances(120)[2])).toBe(96.06)
  })

  it.each([
    // pulls, one SSR, two, all three, average cost
    [40, 71.49, 0, 0, 6000],
    [50, 98.79, 0.77, 0, 7500],
    [60, 100, 13.43, 0, 9000],
    [80, 100, 89.97, 1.46, 11_997],
    [100, 100, 99.99, 43.99, 14_659],
    [105, 100, 99.99, 63.01, 15_079],
    [115, 100, 100, 90.06, 15_513],
    [130, 100, 100, 99.66, 15_627],
    [170, 100, 100, 100, 15_630],
  ])('the plan\'s table, %i pulls', (pulls, one, two, three, cost) => {
    // To a hundredth of a percent, less rounding right at a half.
    const got = chances(pulls)
    ;[one, two, three].forEach((expected, index) => expect(Math.abs(got[index] * 100 - expected)).toBeLessThan(0.0101))
    expect(Math.round(average(pulls))).toBe(cost)
  })
})

describe('the short rule', () => {
  it('agrees with walking every path, for every number of 5-pulls', () => {
    for (let units = 0; units <= 34; units++) {
      const walked = walk(units)
      chances(units * 5).forEach((chance, index) => expect(chance).toBeCloseTo(walked.atLeast[index], 10))
      expect(average(units * 5)).toBeCloseTo(walked.spent, 6)
    }
  })

  it('says exactly 1 where the worst luck is enough, and not one 5-pull sooner', () => {
    ;[60, 115, 170].forEach((pulls, index) => {
      expect(chances(pulls)[index]).toBe(1)
      expect(chances(pulls - 5)[index]).toBeLessThan(1)
    })
  })

  it('gives nothing for ten stamps with no carats left for the guaranteed 10-pull', () => {
    // 15 pulls can hold 15 stamps, and 1,500 more has to be left. 20 can do both.
    expect(chances(15)[0]).toBe(0)
    expect(chances(20)[0]).toBeGreaterThan(0)
  })

  it('counts whole 5-pulls, and nothing past the most it takes', () => {
    expect(chances(134)).toEqual(chances(130))
    expect(chances(9999)).toEqual(chances(170))
    expect(chances(0)).toEqual([0, 0, 0])
    expect(average(0)).toBe(0)
  })

  it('finds the fewest pulls for a chance', () => {
    expect(pullsToFinish(0.5, DEFAULT_CONSTANTS)).toBe(105)
    expect(pullsToFinish(0.99, DEFAULT_CONSTANTS)).toBe(130)
    expect(pullsToFinish(1, DEFAULT_CONSTANTS)).toBe(170)
  })

  it('writes only a certain chance as 100%', () => {
    expect([0, 0.0001, 0.7149, 0.9966, 0.99999, 1].map(stampChanceText)).toEqual(['–', '0.0%', '71.5%', '99.66%', '99.99%', '100%'])
  })
})

describe('what it costs', () => {
  const buy = (plannedPulls: number, paidCarats: number, constants = DEFAULT_CONSTANTS) =>
    applyStampStrategy({ plannedPulls, paidCarats, constants })

  it('is 150 a pull, charged in full, over budget included', () => {
    expect(buy(130, 20_000)).toMatchObject({ caratsSpent: 19_500, paidCarats: 500, maxPossibleSteps: 130, chargeableSteps: 130 })
    expect(buy(130, 15_000)).toMatchObject({ caratsSpent: 19_500, paidCarats: -4500, maxPossibleSteps: 100 })
  })

  it('stops at what the banner takes, and drops a loose pull', () => {
    expect(buy(400, 100_000)).toMatchObject({ caratsSpent: 25_500, maxPossibleSteps: 170, chargeableSteps: 170 })
    expect(buy(13, 100_000)).toMatchObject({ caratsSpent: 1500, chargeableSteps: 10 })
  })

  it('buys nothing with nothing', () => {
    expect(buy(0, 0)).toMatchObject({ caratsSpent: 0, maxPossibleSteps: 0 })
    expect(buy(5, NaN).maxPossibleSteps).toBe(0)
    expect(buy(5, 100, { ...DEFAULT_CONSTANTS, stamp_pull_cost: 0 })).toMatchObject({ caratsSpent: 0, maxPossibleSteps: 170 })
  })
})

const day = (n: number, time: string): string => {
  const d = new Date()
  d.setUTCDate(d.getUTCDate() + n)
  return `${d.toISOString().split('T')[0]}T${time}Z`
}

const timeline = (startDay: number, endDay: number): BannerTimeline =>
  ({ id: 1, name: 'Window', banner_category: 'standard', start_date: day(startDay, '22:00:00'), end_date: day(endDay, '21:59:59') }) as BannerTimeline

const stampBanner = (over: Partial<BannerStepUp> = {}): BannerStepUp => ({
  id: 1,
  kind: 'stamp',
  banner_timeline: timeline(5, 15),
  anniversary_event: null,
  name: 'Golden Week Stamps',
  card_type: 'support',
  banner_count: 1,
  max_steps: 170,
  jp_cutoff_date: null,
  image: null,
  admin_comments: '',
  order: 0,
  ...over,
})

const row = (pulls: number, banner = stampBanner(), over: Partial<UserPlannedBanner> = {}): UserPlannedBanner =>
  ({ id: banner.id, number_of_pulls: pulls, reserved_copies: 0, banner_step_up: banner, ...over }) as UserPlannedBanner

const stats = (over: Partial<UserStats> = {}): UserStats => ({ ...DEFAULT_GUEST_STATS, daily_carat: false, ...over })

const project = (rows: UserPlannedBanner[], over: Partial<UserStats> = {}) =>
  projectBannerResources({
    userStatsData: stats(over),
    clubRankData: [],
    teamTrialsRankData: [],
    championsMeetingRankData: [],
    leagueOfHeroesRankData: [],
    userPlannedBannerData: rows,
    anniversaryEventData: [],
    userPlannedPurchaseData: [],
    incomeLedger: [],
    careerPeriods: [],
    constants: DEFAULT_CONSTANTS,
  }).rows

describe('in the projection', () => {
  it('spends paid carats and leaves everything else alone', () => {
    const later = stampBanner({ id: 2, banner_timeline: timeline(20, 30) })
    const [first, second] = project([row(130), row(0, later)], {
      current_carat: 90_000, current_paid_carat: 20_000, support_ticket: 40,
    })
    expect(first).toMatchObject({ paidCaratsSpent: 19_500, freeCaratsSpent: 0, ticketsSpent: 0, chargeableSteps: 130, maxPossibleSteps: 130 })
    expect(second.paidCarats).toBe(first.paidCarats - 19_500)
    expect(second.supportTickets).toBe(first.supportTickets)
  })

  it('takes no copies, whatever the row still says', () => {
    const [first] = project([row(50, stampBanner(), { reserved_copies: 2 })], { ssr_crystals: 5 })
    expect(first.reservedFunding).toEqual({ selectors: 0, crystals: 0, unfunded: 0 })
  })

  it('never counts past 30 days', () => {
    const long = stampBanner({ banner_timeline: timeline(5, 60) })
    expect(plannedCountDate(row(1, long))?.toISOString().slice(0, 10)).toBe(day(35, '00:00:00').slice(0, 10))
    expect(plannedCountDate(row(1))).toBeNull()
  })

  it('shows its most, and what the carats could buy', () => {
    const planned = row(130)
    const [resources] = project([planned], { current_paid_carat: 15_000 })
    const { countStatus, stats: [cost, , , most] } = bannerRowFigures(planned, resources, { tickets: true, paid: true }, true, new Date())
    expect(countStatus).toBe('over')
    expect([cost.label, cost.value, most.label, most.value]).toEqual(['Max Cost', '19,500', 'Max Pulls', '100'])
  })
})

describe('the words and lists', () => {
  it('has no ladder, and counts pulls', () => {
    expect(hasLadder(stampBanner())).toBe(false)
    expect(paidCountText(130, stampBanner())).toBe('130 pulls')
    expect([0, 13, 130, 175].map((pulls) => getPaidCountStatus('stamp', pulls, 170))).toEqual(['neutral', 'neutral', 'ok', 'over'])
  })

  it('moves by 5-pulls, with a preset past half and one for 99%', () => {
    const chips = buildStampChips(stampGoals(DEFAULT_CONSTANTS))
    expect(chips.deltas.map((chip) => chip.next(5))).toEqual([0, 0, 10, 15])
    expect(chips.presets.map((chip) => [chip.label, chip.next(0)])).toEqual([['63.0% (105)', 105], ['99.66% (130)', 130]])
  })

  it('sorts after the scouts of its window', () => {
    const rows = [row(1, stampBanner({ id: 1 })), row(1, stampBanner({ id: 2, kind: 'scout' })), row(1, stampBanner({ id: 3, kind: 'step_up' }))]
    expect([...rows].sort(comparePlannedBanners).map((planned) => planned.id)).toEqual([3, 2, 1])
  })

  it('is named in the Timeline tag, not counted as a step-up', () => {
    const stamp = { kind: 'stamp' as const, card_type: 'support' as const, banner_count: 1 }
    expect(formatStepUpChip([stamp])).toBe('Stamp Banner')
    expect(formatStepUpChip([{ card_type: 'uma', banner_count: 2 }, stamp, stamp])).toBe('2 ★3 Step-Up, 2 Stamp Banners')
  })

  it('is listed on the campaign card with what it gives', () => {
    render(<StampList stamps={[stampBanner()]} />)
    expect(screen.getByText('Golden Week Stamps')).toBeInTheDocument()
    expect(screen.getByText('3 guaranteed SSR')).toBeInTheDocument()
    expect(screen.getByText(/20 SSR shards/)).toBeInTheDocument()
  })

  it('has its own badge, and no JP cutoff under its chip', () => {
    render(<BannerTypeBadge type="StepUp" paid="stamp" />)
    expect(screen.getByText('STAMP')).toBeInTheDocument()
    render(
      <BannerArt
        target={plannedBannerTarget(row(1, stampBanner({ jp_cutoff_date: '2023-07-31' })))}
        userStepUpSelectionData={[]} umaBannerData={[]} supportBannerData={[]}
      />
    )
    expect(screen.queryByText(/≤/)).toBeNull()
  })
})

describe('the row', () => {
  it('shows the chances and the average cost, and takes no copies', () => {
    const planned = row(130)
    const setUserPlannedBannerData = vi.fn()
    const [resources] = project([planned], { current_paid_carat: 20_000 })
    render(
      <BannerRow
        plannedBanner={planned}
        userPlannedBannerData={[planned]}
        clubRankData={[]}
        teamTrialsRankData={[]}
        championsMeetingRankData={[]}
        userStatsData={stats({ current_paid_carat: 20_000 })}
        umaBannerData={[]}
        supportBannerData={[]}
        userStepUpSelectionData={[]}
        stepUpBannerData={[stampBanner()]}
        constants={DEFAULT_CONSTANTS}
        setUserPlannedBannerData={setUserPlannedBannerData}
        onDelete={vi.fn()}
        pullSources={{ tickets: true, paid: true }}
        ownedCopies={ownedCopiesOf()}
        resources={resources}
      />,
      { wrapper: MemoryRouter }
    )
    // Both layouts draw it: the phone's card and the table's row.
    for (const text of ['1 SSR', '2 SSR', 'All 3 SSR', '99.66%', 'Avg. spent', '15,630', '19,500']) {
      expect(screen.getAllByText(text)).toHaveLength(2)
    }
    expect(screen.queryByText('Hide odds')).toBeNull()
    // The simulator has no rules for stamps, so nothing offers it.
    expect(simulatedKind(stampBanner())).toBeNull()
    expect(screen.queryByText('Simulate')).toBeNull()
    for (const field of screen.getAllByLabelText('Copies obtained without pulling')) expect(field).toBeDisabled()
    // An arrow is one 5-pull.
    const [field] = screen.getAllByLabelText('Number of pulls')
    fireEvent.keyDown(field, { key: 'ArrowUp' })
    expect(setUserPlannedBannerData).toHaveBeenCalledWith([expect.objectContaining({ number_of_pulls: 135 })])
  })

  it('counts a typed number as whole 5-pulls, and says so once the box is left', () => {
    const onChange = vi.fn()
    const Box = () => {
      const [pulls, setPulls] = useState(0)
      return <NumberField value={pulls} step={5} lot={5} ariaLabel="pulls" onChange={(next) => { onChange(next); setPulls(next) }} />
    }
    render(<Box />)
    const box = screen.getByLabelText('pulls')
    fireEvent.change(box, { target: { value: '1' } })
    fireEvent.change(box, { target: { value: '13' } })
    // Still what was typed, so the rest of a number can follow.
    expect(box).toHaveValue('13')
    expect(onChange.mock.calls).toEqual([[5], [15]])
    fireEvent.blur(box)
    expect(box).toHaveValue('15')
    fireEvent.change(box, { target: { value: '13' } })
    fireEvent.keyDown(box, { key: 'ArrowDown' })
    expect(box).toHaveValue('10')
  })

  it('brings a number from another paid banner up to a whole 5-pull', () => {
    expect([0, 1, 5, 13].map(wholeStampPulls)).toEqual([0, 5, 5, 15])
  })
})
