// @vitest-environment node
// The paid banners' simulated runs. A step-up's is held to the odds strip twice:
// the pulls it makes are the ladder's own (stepUpPulls), and 50,000 seeded runs
// land in the strip's boxes. A scout has no strip: its guaranteed cards are
// counted. Ordinary banners' runs are pullSimulator.test.ts.
import { describe, expect, it } from 'vitest'
import type { BannerStepUp, BannerUma, Uma, UserPlannedBanner, UserStepUpSelection } from '../types'
import { DEFAULT_CONSTANTS as C } from '../constants/gameConstants'
import { ownedCopiesOf } from '../test/ownedCopies'
import { expectToMatch, seeded, tally } from '../test/seededRuns'
import { copyDistribution, shiftDistribution } from '../utils/probabilityCalculations'
import { rollPulls, type PullOutcome } from '../utils/pullSimulator'
import { endRun, rowRun, simulateRow, type RowRun, type RowRunInput } from '../utils/simulateRow'
import { guaranteedCopies, stepUpCopyDistribution, stepUpPulls } from '../utils/stepUpLadder'
import { certainCopiesOf } from '../utils/stepUpSelection'

// Twelve ★3s, the newest first: an untouched step-up shows umas 1 to 10.
const umas = Array.from({ length: 12 }, (_, i) => ({
  id: i + 1, name: `Uma ${i + 1}`, image: '', rarity: 3, first_jp_date: `2024-01-${String(28 - i).padStart(2, '0')}T03:00:00Z`,
})) as Uma[]
const catalogue = [{ id: 9, name: 'Debut', umas }] as BannerUma[]
const paid = (over: Partial<BannerStepUp> = {}) =>
  ({ id: 20, name: 'Paid', card_type: 'uma', banner_count: 3, max_steps: 15, jp_cutoff_date: null, ...over }) as BannerStepUp

/** The ten picks: umas 1 to 10, each climb's step 5 as named. */
const ten = (picks: { [climb: number]: number }, count = 10): UserStepUpSelection[] =>
  Array.from({ length: count }, (_, i) => i + 1).map((uma) => ({
    banner_step_up: 20, uma, support: null, slot: uma,
    is_target: picks[1] === uma,
    later_pick: picks[2] === uma ? 2 : picks[3] === uma ? 3 : null,
  }))

const rowOf = (bought: number, selections: UserStepUpSelection[] = [], over: Partial<RowRunInput> = {}, banner = paid(), row: Partial<UserPlannedBanner> = {}) =>
  rowRun({
    plannedBanner: { tempId: 1, number_of_pulls: 99, reserved_copies: 0, banner_step_up: banner, ...row } as UserPlannedBanner,
    resources: { tenPulls: 0, chargeableSteps: bought },
    fundedReservedCopies: 0,
    // Owned copies are left out of a step-up's strip, so out of its runs.
    ownedCopies: ownedCopiesOf({ 'Uma:1': 3 }),
    constants: C,
    userStepUpSelectionData: selections,
    umaBannerData: catalogue,
    supportBannerData: [],
    ...over,
  })

const chanceOf = (outcomes: PullOutcome[], result: PullOutcome['result']) =>
  outcomes.find((outcome) => outcome.result === result)?.chance ?? 0
const sum = (outcomes: PullOutcome[]) => outcomes.reduce((total, { chance }) => total + chance, 0)

describe("a step-up's pulls", () => {
  it.each([1, 2, 3, 4, 5, 7, 10, 15])('%i steps: the ladder\'s own pool pulls, slots and picks', (steps) => {
    const { pulls } = rowOf(steps, ten({ 1: 1 }))!
    expect(pulls).toHaveLength(steps * 10)
    const kinds = { poolPulls: 0, selectionSlots: 0, guaranteed: 0 }
    for (const outcomes of pulls) {
      expect(sum(outcomes)).toBeCloseTo(1, 12)
      // Uma 2 is on the ten and never the pick, so her chance says which kind it is.
      const chance = chanceOf(outcomes, 2)
      if (chance === C.step_up_target_rate) kinds.poolPulls++
      else if (chance === 0.1) kinds.selectionSlots++
      else if (chanceOf(outcomes, 1) === 1) kinds.guaranteed++
    }
    expect(kinds).toEqual(stepUpPulls(steps, C))
  })

  it('come in order: SR or better on steps 1 and 2, one of the ten on 3 and 4, that climb\'s pick on 5', () => {
    const { pulls } = rowOf(10, ten({ 1: 1, 2: 4 }))!
    const last = (step: number) => pulls[step * 10 - 1]
    expect(chanceOf(pulls[0], 'sr')).toBeCloseTo(0.18, 12)
    expect(chanceOf(pulls[0], 'r')).toBeCloseTo(0.79, 12)
    for (const step of [1, 2, 6, 7]) {
      expect(chanceOf(last(step), 'sr')).toBeCloseTo(0.97, 12)
      expect(chanceOf(last(step), 'r')).toBe(0)
      expect(chanceOf(last(step), 1)).toBe(0.003)
    }
    for (const step of [3, 4, 8, 9]) expect(last(step).map(({ chance }) => chance)).toEqual(Array(10).fill(0.1))
    expect(last(5)).toEqual([{ result: 1, chance: 1 }])
    expect(last(10)).toEqual([{ result: 4, chance: 1 }])
    // Every ★3 is one of the ten, and rounding never makes another.
    expect(pulls.some((outcomes) => chanceOf(outcomes, 'other') > 0)).toBe(false)
    expect(rollPulls(pulls, () => 1 - Number.EPSILON).slice(20, 30)).toEqual([...Array(9).fill('r'), 10])
  })

  it('leave an empty slot of the ten without a name, at the rate the slot would have', () => {
    const { pulls, cards } = rowOf(3, ten({ 1: 1 }, 7))!
    expect(cards.map((card) => card.id)).toEqual([1, 2, 3, 4, 5, 6, 7])
    expect(chanceOf(pulls[0], 7)).toBe(0.003)
    expect(chanceOf(pulls[0], 'other')).toBeCloseTo(0.009, 12)
    expect(chanceOf(pulls[29], 'other')).toBeCloseTo(0.3, 12)
  })

  it('are the ten newest until the player picks, the newest at step 5', () => {
    const run = rowOf(5)!
    expect(run.cards.map((card) => card.id)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10])
    expect(run.first).toEqual({ id: 1, name: 'Uma 1', rarity: 3 })
    expect(run.pulls[49]).toEqual([{ result: 1, chance: 1 }])
  })

  it('still make a run when none of the ten are known', () => {
    const run = rowOf(5, [], { umaBannerData: [] })!
    expect(run.first?.name).toBe('Your pick')
    expect(simulateRow(run, () => 0.9).finish?.box).toBe(1)
  })
})

describe("50,000 step-up runs land in the strip's boxes", () => {
  /** The strip as BannerRow works it out: `about` null is a row that names no card. */
  const strip = (steps: number, selections: UserStepUpSelection[], about: number | null, reserved = 0) =>
    shiftDistribution(stepUpCopyDistribution(steps, C, certainCopiesOf(selections, about, guaranteedCopies(steps))), reserved)

  const AAA = ten({ 1: 1 })
  const ABB = ten({ 1: 1, 2: 4 })
  // Climbs 1 and 3 take uma 1: she is the target and has 3, uma 4 has 2.
  const ABA = ten({ 1: 1, 2: 4 }).map((pick) => (pick.uma === 1 ? { ...pick, later_pick: 3 } : pick))
  const cases: [string, number, UserStepUpSelection[], number | null, number | null, number][] = [
    // label, steps, the stored picks, the row's saved card, the card its strip is about, funded copies
    ['one round, one pick', 5, AAA, null, 1, 0],
    ['stopping after step 3', 3, AAA, null, 1, 0],
    ['seven steps', 7, AAA, null, 1, 0],
    ['three rounds, one pick', 15, AAA, null, 1, 0],
    ['two rounds, two picks, about the first', 10, ABB, null, 1, 0],
    ['two rounds, two picks, about the second', 10, ABB, 4, 4, 0],
    ['three rounds, A B A, about A', 15, ABA, 1, 1, 0],
    ['three rounds, A B A, about B', 15, ABA, 4, 4, 0],
    ['with a reserved copy of the first pick', 10, ABB, null, 1, 1],
    ['with a reserved copy, about the other card', 10, ABB, 4, 4, 1],
    ['nothing picked yet', 10, [], null, null, 0],
    ['nothing picked yet, with a reserved copy', 5, [], null, null, 1],
    ['ten cards and no step 5 pick', 10, ten({}), null, null, 0],
    ['three cards of ten', 10, ten({ 1: 1 }, 3), null, 1, 0],
  ]

  it.each(cases)('%s', (_, steps, selections, primary, about, funded) => {
    const run = rowOf(steps, selections, { fundedReservedCopies: funded }, paid(), { primary_card: primary })!
    if (about !== null) expect(run.first?.id).toBe(about)
    const random = seeded(20261229)
    // A reserved copy is one of the first climb's pick, and the strip counts it for that card alone.
    const counted = about === 4 ? 0 : funded
    expectToMatch(tally(() => simulateRow(run, random).finish!.box), strip(steps, selections, about, counted))
  }, 30_000)

  it('has no 200-pull exchange, however long the ladder', () => {
    const run = rowOf(20, AAA, {}, paid({ banner_count: 4 }))!
    expect(run.pulls).toHaveLength(200)
    expect(simulateRow(run, () => 0.999).finish?.first).toMatchObject({ pulled: 4, fromExchange: 0 })
  })
})

describe('a scout', () => {
  const batch = paid({ kind: 'scout', banner_count: 10 })
  const tops = (run: RowRun, random: () => number) => simulateRow(run, random).pulls.filter((result) => result === 'other').length

  it('is a ten-pull with a ★3 at the end, and names no card', () => {
    const run = rowOf(3, [], {}, batch)!
    expect(run.pulls).toHaveLength(30)
    expect(run).toMatchObject({ first: null, second: null, cards: [] })
    for (const outcomes of run.pulls) expect(sum(outcomes)).toBeCloseTo(1, 12)
    expect(run.pulls[0]).toEqual([
      { result: 'other', chance: 0.03 }, { result: 'sr', chance: 0.18 }, { result: 'r', chance: expect.closeTo(0.79, 12) },
    ])
    for (const pull of [10, 20, 30]) expect(run.pulls[pull - 1]).toEqual([{ result: 'other', chance: 1 }])
    // The unluckiest run there is: one each.
    expect(tops(run, () => 0.999)).toBe(3)
    expect(simulateRow(run, () => 0.999).finish).toBeNull()
  })

  it('gives its guaranteed cards every time, and more at 3% on the other nine pulls', () => {
    const run = rowOf(2, [], {}, batch)!
    const random = seeded(20261229)
    expectToMatch(
      tally(() => Math.min(tops(run, random), 5)),
      copyDistribution({ attempts: [{ trials: 18, rate: C.rate_up_pool_3 }], guaranteed: 2 })
    )
  }, 30_000)
})

describe('a row with nothing to roll', () => {
  it('has no run: no banner, no steps, or a paid kind without rules here', () => {
    expect(rowOf(0, ten({ 1: 1 }))).toBeNull()
    expect(rowOf(5, [], {}, undefined, { banner_step_up: undefined })).toBeNull()
    expect(rowOf(5, [], {}, paid({ kind: 'something new' as 'scout' }))).toBeNull()
  })
})

describe('a run stopped early', () => {
  it('ends on the pulls it made: no exchange before the 200th', () => {
    const banner = { id: 1, umas: [umas[0]] } as BannerUma
    const run = rowRun({
      plannedBanner: { tempId: 1, number_of_pulls: 400, banner_uma: banner } as UserPlannedBanner,
      resources: { tenPulls: 0 }, fundedReservedCopies: 0, ownedCopies: ownedCopiesOf(), constants: C,
      userStepUpSelectionData: [], umaBannerData: [], supportBannerData: [],
    })!
    const after = (count: number) => endRun(run, rollPulls(run.pulls.slice(0, count), () => 0.999))?.first
    expect(after(199)).toMatchObject({ fromExchange: 0, total: 0 })
    expect(after(200)).toMatchObject({ fromExchange: 1, total: 1 })
    expect(simulateRow(run, () => 0.999).finish?.first).toMatchObject({ fromExchange: 2, total: 2 })
  })
})
