// @vitest-environment node
// What a run of the whole plan does with each row, and that the table of a row's
// endings is the odds strip's own numbers. How lucky a run was: planLuck.test.ts.
import { describe, expect, it } from 'vitest'
import { DEFAULT_CONSTANTS as C } from '../constants/gameConstants'
import { EMPTY_BANNER_RESOURCES, type BannerResources } from '../hooks/bannerResources'
import { ownedCopiesOf } from '../test/ownedCopies'
import { inputOf, resourcesOf, scoutRow, stampRow, stepUpRow, supportRow, umaRow } from '../test/plannedRows'
import { expectToMatch, seeded, tally } from '../test/seededRuns'
import type { UserPlannedBanner } from '../types'
import { canSimulatePlan } from '../utils/canSimulatePlan'
import { plannedBannerTarget } from '../utils/bannerHelpers'
import { oddsCards, type RateUpTarget } from '../utils/rateUpRates'
import {
  copiesCame, finishOf, freeCaratsAtEnd, plannedAsPlayed, planRows, playRow, rowEndings, scoutCards, type PlanRow,
} from '../utils/planRun'
import { calculateCopyDistribution, shiftDistribution, twoCardDistribution } from '../utils/probabilityCalculations'
import { guaranteedCopies, stepUpCopyDistribution } from '../utils/stepUpLadder'

const rowOf = (banner: UserPlannedBanner, over: Parameters<typeof inputOf>[1] = {}): PlanRow => planRows(inputOf([banner], over))[0]
/** The endings as the strip's six boxes, in percent. */
const boxes = (row: PlanRow): number[] => {
  const sums = [0, 0, 0, 0, 0, 0]
  for (const ending of rowEndings(row)) {
    const box = finishOf(row, ending)?.box
    if (box != null) sums[box] += ending.chance * 100
  }
  return sums
}
const expectSame = (got: number[], want: number[]) => got.forEach((value, box) => expect(value).toBeCloseTo(want[box], 8))
const sum = (row: PlanRow) => rowEndings(row).reduce((total, { chance }) => total + chance, 0)
/** The row with no goal, so it makes every pull: what its strip is about. */
const everyPull = (row: PlanRow): PlanRow => ({ ...row, goal: null })

describe("a row's endings are its odds strip", () => {
  it.each([[100, 0], [200, 0], [75, 0], [400, 0], [150, 60]])('%i pulls, %i made before', (pulls, before) => {
    const row = rowOf(umaRow(1, pulls, { pulls_already_made: before }), { resources: [resourcesOf({ tenPulls: 3 })] })
    const rate = row.run.pulls[0].find(({ result }) => result === row.run.first?.id)!.chance
    expect(sum(row)).toBeCloseTo(1, 10)
    expectSame(boxes(everyPull(row)), calculateCopyDistribution(pulls, rate, before, { trials: 3, rate }))
  })

  it('counts owned and reserved copies', () => {
    const row = rowOf(supportRow(1, 200), {
      ownedCopies: ownedCopiesOf({ 'Support:101': 1 }),
      resources: [resourcesOf({ reservedFunding: { selectors: 1, crystals: 0, unfunded: 0 } })],
    })
    expectSame(boxes(everyPull(row)), shiftDistribution(calculateCopyDistribution(200, 0.0075, 0), 2))
  })

  it('two cards', () => {
    const banner = umaRow(1, 200, { second_card: 1002 }, 2)
    const row = rowOf(banner)
    expect(row.run.second?.id).toBe(1002)
    const { primary, second } = oddsCards(plannedBannerTarget(banner) as RateUpTarget, banner, C)
    expectSame(boxes(everyPull(row)), twoCardDistribution({
      pulls: 200, rateA: primary!.rate, rateB: second!.rate, reservedCopies: 0, targetA: 1, priorPulls: 0, ownedA: 0, ownedB: 0,
    }))
  })

  it.each([3, 5, 10, 15])('a step-up of %i steps', (steps) => {
    const row = rowOf(stepUpRow(1, steps), { resources: [resourcesOf({ chargeableSteps: steps })] })
    expect(row.goal).toBeNull()
    expectSame(boxes(row), stepUpCopyDistribution(steps, C, guaranteedCopies(steps)))
  })

  it('and stopping at the goal changes the pulls made, never the chance of getting there', () => {
    const row = rowOf(umaRow(1, 100))
    const came = (ways: ReturnType<typeof rowEndings>) =>
      ways.reduce((total, ending) => total + (copiesCame(finishOf(row, ending)!.first) > 0 ? ending.chance : 0), 0)
    expect(came(rowEndings(row))).toBeCloseTo(came(rowEndings(everyPull(row))), 12)
    expect(came(rowEndings(row))).toBeCloseTo(1 - 0.9925 ** 100, 12)
  })
})

describe('what a row stops at', () => {
  it.each([
    ['an uma: one', umaRow(1, 150), {}, 1],
    ['a support: MLB', supportRow(1, 150), {}, 5],
    ["the row's own choice", umaRow(1, 150, { primary_target: 3 }), {}, 3],
    ['two exchanges are sure: two', umaRow(1, 400), {}, 2],
    ['one in hand: one more', umaRow(1, 150), { ownedCopies: ownedCopiesOf({ 'Uma:1001': 1 }) }, 2],
  ])('%s', (_, banner, over, goal) => {
    expect(rowOf(banner, over).goal).toEqual({ first: goal, second: 0 })
  })

  it('nothing on a card that is already MLB: every pull is made', () => {
    const row = rowOf(supportRow(1, 150), { ownedCopies: ownedCopiesOf({ 'Support:101': 5 }) })
    expect(row.goal).toBeNull()
    expect(playRow(row, () => 0).pulls).toHaveLength(150)
  })

  it('ends after the ten that reached it, with the exchange counted', () => {
    const row = rowOf(umaRow(1, 200))
    // The first featured slice is the first card's, so a roll of 0 is her.
    const onPull = (pull: number) => { let at = 0; return () => (++at === pull ? 0 : 0.999) }
    expect(playRow(row, onPull(34)).pulls).toHaveLength(40)
    expect(playRow(row, onPull(34))).toMatchObject({ rolled: { first: 1, second: 0 }, score: 93 })
    const never = playRow(row, () => 0.999)
    expect(never.pulls).toHaveLength(200)
    expect(never.finish?.first).toMatchObject({ pulled: 0, fromExchange: 1, total: 1 })
    expect(never.score).toBe(-200)
  })

  it('both cards on a two-card row', () => {
    const row = rowOf(umaRow(1, 200, { second_card: 1002 }, 2))
    const random = seeded(3)
    for (let i = 0; i < 300; i++) {
      const { finish, pulls } = playRow(row, random)
      if (pulls.length < 200) expect([copiesCame(finish!.first), copiesCame(finish!.second)].every((copies) => copies > 0)).toBe(true)
    }
  })
})

it('played runs end the ways the table says, as often', () => {
  const row = rowOf(supportRow(1, 400))
  const random = seeded(20261229)
  const lengths = [100, 200, 300, 390, 400]
  const slot = (pulls: number) => lengths.findIndex((most) => pulls <= most)
  const want = [0, 0, 0, 0, 0]
  for (const { pulls, chance } of rowEndings(row)) want[slot(pulls)] += chance * 100
  expectToMatch(tally(() => slot(playRow(row, random).pulls.length)).slice(0, 5), want)
}, 30_000)

describe('the rows of a run', () => {
  it('are the counted ones, in date order, with something to roll', () => {
    const banners = [
      umaRow(3, 100),
      umaRow(1, 100),
      umaRow(2, 100, { excluded_from_projection: true }),
      umaRow(4, 0),
      { tempId: 5, number_of_pulls: 10, reserved_copies: 0 } as UserPlannedBanner,
      { ...umaRow(6, 50), banner_uma: { ...umaRow(6, 50).banner_uma!, banner_timeline: { ...umaRow(6, 50).banner_uma!.banner_timeline, start_date: '2020-01-01T22:00:00Z', end_date: '2020-01-09T22:00:00Z' } } } as UserPlannedBanner,
    ]
    expect(planRows(inputOf(banners)).map(({ index }) => index)).toEqual([1, 0])
  })

  it('leave out a Stamp Banner, which the simulator has no rules for, and keep the rest', () => {
    const banners = [umaRow(1, 100), stampRow(2, 130), umaRow(3, 50)]
    const rows = planRows(inputOf(banners, { resources: [resourcesOf(), resourcesOf({ chargeableSteps: 130 }), resourcesOf()] }))
    expect(rows.map(({ index }) => index)).toEqual([0, 2])
  })

  it('a scout gives its cards and no luck', () => {
    const row = rowOf(scoutRow(1, 3), { resources: [resourcesOf({ chargeableSteps: 3 })] })
    const play = playRow(row, () => 0.999)
    expect(play).toMatchObject({ score: 0, finish: null })
    expect(play.pulls).toHaveLength(30)
    expect(scoutCards(play)).toBe(3)
  })

  it('the button is there exactly when a row has luck in it', () => {
    const cases: [UserPlannedBanner[], BannerResources[]][] = [
      [[umaRow(1, 100)], [resourcesOf()]],
      [[umaRow(1, 0)], [resourcesOf()]],
      [[umaRow(1, 100, { excluded_from_projection: true })], [resourcesOf()]],
      [[stepUpRow(1, 5)], [resourcesOf({ chargeableSteps: 5 })]],
      [[stepUpRow(1, 5)], [resourcesOf({ chargeableSteps: 0 })]],
      [[scoutRow(1, 3)], [resourcesOf({ chargeableSteps: 3 })]],
      [[stampRow(1, 130)], [resourcesOf({ chargeableSteps: 130 })]],
      [[stampRow(1, 130), scoutRow(2, 3)], [resourcesOf({ chargeableSteps: 130 }), resourcesOf({ chargeableSteps: 3 })]],
      [[stampRow(1, 130), umaRow(2, 10)], [resourcesOf({ chargeableSteps: 130 }), resourcesOf()]],
      [[scoutRow(1, 3), supportRow(2, 10)], [resourcesOf({ chargeableSteps: 3 }), resourcesOf()]],
      [[], []],
    ]
    const answers = cases.map(([banners, resources]) => {
      const input = inputOf(banners, { resources })
      const button = canSimulatePlan(banners, resources, C, input.now)
      expect(button).toBe(planRows(input).some(({ worth }) => worth > 0))
      return button
    })
    expect(answers).toEqual([true, false, false, true, false, false, false, false, true, true, false])
  })
})

it('what is left is the last counted row after its pulls, on a copy of the plan', () => {
  const banners = [umaRow(1, 200), umaRow(2, 100, { excluded_from_projection: true })]
  const [row] = planRows(inputOf(banners))
  const play = playRow(row, () => 0)
  const played = plannedAsPlayed(banners, [play])
  expect(played.map((banner) => banner.number_of_pulls)).toEqual([10, 100])
  expect(banners[0].number_of_pulls).toBe(200)
  const resources = [{ ...EMPTY_BANNER_RESOURCES, freeCarats: 1_000, freeCaratsSpent: 1_505 }, { ...EMPTY_BANNER_RESOURCES, freeCarats: 9_000 }]
  expect(freeCaratsAtEnd(banners, resources, inputOf(banners).now)).toBe(-510)
  expect(freeCaratsAtEnd([], [], inputOf(banners).now)).toBeNull()
})
