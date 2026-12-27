// @vitest-environment node
// The simulator has no odds of its own. Two tests hold it to the odds strip:
// "the list matches" compares every chance with the strip's rate, no luck in
// it, and "the runs match" sorts 50,000 seeded runs into the strip's six boxes.
import { describe, it, expect } from 'vitest'
import type { BannerSupport, BannerUma, OtherRateUp, SupportCard, Uma } from '../types'
import { DEFAULT_CONSTANTS as C } from '../constants/gameConstants'
import { oddsCards, rateUpCards, type RateUpCard, type RateUpTarget } from '../utils/rateUpRates'
import {
  calculateCopyDistribution,
  shiftDistribution,
  twoCardDistribution,
} from '../utils/probabilityCalculations'
import {
  finishRun,
  namedCards,
  pullOutcomes,
  rollPulls,
  type PullOutcome,
  type RunRules,
} from '../utils/pullSimulator'

// ── Fixtures ──────────────────────────────────────────────────────────────────

const card = (id: number, rarity = 3) => ({ id, name: `Card ${id}`, image: '', rarity })
const many = (count: number) => Array.from({ length: count }, (_, i) => card(i + 1))

const umaTarget = (umas: object[], extra: Partial<BannerUma> = {}): RateUpTarget => {
  const banner = { id: 1, umas: umas as Uma[], ...extra } as BannerUma
  return { type: 'Uma', banner, timeline: banner.banner_timeline }
}
const supportTarget = (cards: object[], others: object[] = [], extra: Partial<BannerSupport> = {}): RateUpTarget => {
  const banner = {
    id: 1, support_cards: cards as SupportCard[], other_rate_ups: others as OtherRateUp[], ...extra,
  } as BannerSupport
  return { type: 'Support', banner, timeline: banner.banner_timeline }
}

type Choice = { primary_card?: number; second_card?: number }
const outcomesFor = (target: RateUpTarget, choice: Choice = {}) => {
  const chosen = oddsCards(target, choice, C)
  const named = namedCards(chosen, target.banner.rate_up_picks)
  return { ...chosen, named, outcomes: pullOutcomes(named, C), last: pullOutcomes(named, C, 'last') }
}

/** The same "random" numbers every time (mulberry32), so no run fails by chance. */
const seeded = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}

const chanceOf = (outcomes: PullOutcome[], result: PullOutcome['result']) =>
  outcomes.find((outcome) => outcome.result === result)?.chance

// ── The list matches ──────────────────────────────────────────────────────────

describe('pullOutcomes', () => {
  const cases: [string, RateUpTarget, Choice, number[], number][] = [
    // label, banner, the row's cards, the ids it may name, the "other SSR" slice
    ['1 SSR', umaTarget(many(1)), {}, [1], 0.0225],
    ['2 SSRs', supportTarget(many(2)), {}, [1, 2], 0.015],
    ['9 SSRs', umaTarget(many(9)), {}, many(9).map((c) => c.id), 0],
    ['20 SSRs', supportTarget(many(20)), {}, many(20).map((c) => c.id), 0],
    ['a select banner, one pick', supportTarget(many(10), [], { rate_up_picks: 2 }), { primary_card: 4 }, [4], 0.0225],
    ['a select banner, both picks', supportTarget(many(10), [], { rate_up_picks: 2 }), { primary_card: 4, second_card: 7 }, [4, 7], 0.015],
    ['an SR as the chosen card', supportTarget(many(1), [card(11, 2), card(21, 1)]), { primary_card: 11 }, [1, 11], 0.0225],
    ['an R beside an SSR', supportTarget(many(1), [card(11, 2), card(21, 1)]), { second_card: 21 }, [1, 21], 0.0225],
    ["an editor's 0.5% pair", umaTarget(many(2), { rate_overrides: { 1: 0.005, 2: 0.005 } }), {}, [1, 2], 0.02],
  ]

  it.each(cases)('%s: the strip\'s own rates, adding up to 100%%', (_, target, choice, ids, other) => {
    const { named, outcomes } = outcomesFor(target, choice)
    expect(named.map((c) => c.id)).toEqual(ids)
    const strip = new Map(rateUpCards(target, C).map((c) => [c.id, c.rate]))
    for (const id of ids) expect(chanceOf(outcomes, id)).toBe(strip.get(id))
    expect(chanceOf(outcomes, 'other')).toBeCloseTo(other, 12)
    for (const { chance } of outcomes) expect(chance).toBeGreaterThanOrEqual(0)
    expect(outcomes.reduce((sum, { chance }) => sum + chance, 0)).toBeCloseTo(1, 12)
  })

  it.each(cases)('%s, on a ten-pull\'s last pull: the strip\'s own chance there', (_, target, choice, ids, other) => {
    const { last, outcomes } = outcomesFor(target, choice)
    const strip = new Map(rateUpCards(target, C).map((c) => [c.id, c]))
    for (const id of ids) expect(chanceOf(last, id)).toBe(strip.get(id)!.lastPullRate)
    // The guarantee takes nothing from an SSR.
    expect(chanceOf(last, 'other')).toBeCloseTo(other, 12)
    if (ids.every((id) => strip.get(id)!.rarity === 3)) expect(last).toEqual(outcomes)
    expect(last.reduce((sum, { chance }) => sum + chance, 0)).toBeCloseTo(1, 12)
  })

  it('never goes below zero when an editor names more than the pool holds', () => {
    const { outcomes } = outcomesFor(umaTarget(many(2), { rate_overrides: { 1: 0.02, 2: 0.02 } }))
    expect(chanceOf(outcomes, 'other')).toBe(0)
    expect(chanceOf(outcomes, 'nothing')).toBeCloseTo(0.96, 12)
  })
})

describe('rollPulls', () => {
  it('gives each outcome its own slice of the number', () => {
    const { outcomes } = outcomesFor(umaTarget(many(1)))
    const at = (value: number) => rollPulls(outcomes, 1, () => value)[0]
    expect(at(0)).toBe(1)
    expect(at(0.00749)).toBe(1)
    expect(at(0.0075)).toBe('other')
    expect(at(0.0299)).toBe('other')
    expect(at(0.0301)).toBe('nothing')
    expect(at(1 - Number.EPSILON)).toBe('nothing')
    expect(rollPulls(outcomes, 0, Math.random)).toEqual([])
  })

  it("uses the last pull's list at the end of each ten-pull, across presses", () => {
    const { outcomes, last } = outcomesFor(supportTarget(many(1), [card(11, 2)]), { primary_card: 11 })
    // 0.1 is a miss on an ordinary pull and the SR on a last one.
    const roll = (count: number, made: number) =>
      rollPulls(outcomes, count, () => 0.1, { outcomes: last, tenPulls: 2, made })
        .flatMap((result, index) => (result === 11 ? [made + index + 1] : []))
    expect(roll(35, 0)).toEqual([10, 20])
    expect(roll(10, 15)).toEqual([20])
  })
})

// ── The runs match ────────────────────────────────────────────────────────────

describe('50,000 runs land in the strip\'s boxes', () => {
  const RUNS = 50_000
  const none = { tenPulls: 0, alreadyMade: 0, reservedCopies: 0, ownedFirst: 0, ownedSecond: 0 }

  /** The strip's six numbers for these rules, put together as BannerRow does. */
  const strip = (rules: RunRules, first: RateUpCard, second: RateUpCard | null) =>
    second && rules.twoCardTarget !== null
      ? twoCardDistribution({
          pulls: rules.planned,
          rateA: first.rate,
          rateB: second.rate,
          reservedCopies: rules.reservedCopies,
          targetA: rules.twoCardTarget,
          priorPulls: rules.alreadyMade,
          ownedA: rules.ownedFirst,
          ownedB: rules.ownedSecond,
          lastPulls: { count: rules.tenPulls, rateA: first.lastPullRate, rateB: second.lastPullRate },
        })
      : shiftDistribution(
          calculateCopyDistribution(rules.planned, first.rate, rules.alreadyMade, {
            trials: rules.tenPulls, rate: first.lastPullRate,
          }),
          rules.reservedCopies + rules.ownedFirst,
        )

  const pair = supportTarget(many(2))
  const cases: [string, RateUpTarget, Choice, RunRules][] = [
    ['uma, 100 pulls', umaTarget(many(1)), {}, { ...none, planned: 100, twoCardTarget: null }],
    ['uma, 200 pulls as ten-pulls', umaTarget(many(1)), {}, { ...none, planned: 200, tenPulls: 20, twoCardTarget: null }],
    ['support, 350 made and 250 planned', pair, {}, { ...none, planned: 250, alreadyMade: 350, twoCardTarget: null }],
    ['one owned and one reserved', pair, {}, { ...none, planned: 150, ownedFirst: 1, reservedCopies: 1, twoCardTarget: null }],
    ['an SR, at whatever rate the strip gives it', supportTarget(many(1), [card(11, 2)]), { primary_card: 11 }, { ...none, planned: 100, twoCardTarget: null }],
    ['an SR, 97 pulls with 8 ten-pulls', supportTarget(many(1), [card(11, 2)]), { primary_card: 11 }, { ...none, planned: 97, tenPulls: 8, twoCardTarget: null }],
    ['an R, 100 pulls as ten-pulls', supportTarget(many(1), [card(21, 1)]), { primary_card: 21 }, { ...none, planned: 100, tenPulls: 10, twoCardTarget: null }],
    ['an SR and then the SSR', supportTarget(many(1), [card(11, 2)]), { primary_card: 11, second_card: 1 }, { ...none, planned: 200, tenPulls: 15, twoCardTarget: 4 }],
    ['a 0.15% card', supportTarget(many(20)), {}, { ...none, planned: 300, twoCardTarget: null }],
    ['two cards, 200 pulls, first to one copy', pair, { second_card: 2 }, { ...none, planned: 200, twoCardTarget: 1 }],
    ['two cards, everything at once', pair, { second_card: 2 }, { planned: 250, tenPulls: 25, alreadyMade: 350, reservedCopies: 1, ownedFirst: 1, ownedSecond: 2, twoCardTarget: 5 }],
  ]

  it.each(cases)('%s', (_, target, choice, rules) => {
    const { primary, second, outcomes, last } = outcomesFor(target, choice)
    const random = seeded(20261227)
    const landed = [0, 0, 0, 0, 0, 0]
    for (let run = 0; run < RUNS; run++) {
      let first = 0
      let other = 0
      for (const result of rollPulls(outcomes, rules.planned, random, { outcomes: last, tenPulls: rules.tenPulls, made: 0 })) {
        if (result === primary!.id) first++
        else if (result === second?.id) other++
      }
      const { box } = finishRun(first, other, rules)
      if (box !== null) landed[box]++
    }

    strip(rules, primary!, second).forEach((percent, box) => {
      const got = (landed[box] / RUNS) * 100
      if (percent === 0) return expect(got).toBe(0)
      const share = percent / 100
      // Four standard errors, at most 0.9 of a point. A box expected fewer
      // than ten times is too rare for that and gets a flat 0.05.
      const slack = share * RUNS < 10 ? 0.05 : 400 * Math.sqrt((share * (1 - share)) / RUNS)
      expect(Math.abs(got - percent)).toBeLessThanOrEqual(slack)
    })
  }, 30_000)
})

// ── The end of a run ──────────────────────────────────────────────────────────

describe('finishRun', () => {
  const rules = (change: Partial<RunRules>): RunRules => ({
    planned: 100, tenPulls: 0, alreadyMade: 0, reservedCopies: 0, ownedFirst: 0, ownedSecond: 0, twoCardTarget: null, ...change,
  })

  it('has nothing to give on 0 pulls', () => {
    expect(finishRun(0, 0, rules({ planned: 0 })).box).toBe(0)
  })

  it('counts pulls already made towards the exchange: 350 and 250 are three', () => {
    const { first, box } = finishRun(1, 0, rules({ planned: 250, alreadyMade: 350 }))
    expect(first).toMatchObject({ pulled: 1, fromExchange: 3, total: 4 })
    expect(box).toBe(4)
  })

  it('stops at MLB, and spends no exchange on a card that is already there', () => {
    expect(finishRun(2, 0, rules({ planned: 400, ownedFirst: 5 })).first)
      .toMatchObject({ fromExchange: 0, total: 5 })
    expect(finishRun(2, 0, rules({ planned: 1000 })).first).toMatchObject({ fromExchange: 3, total: 5 })
  })

  it('adds reserved copies', () => {
    expect(finishRun(1, 0, rules({ reservedCopies: 2 })).first).toMatchObject({ fromReserved: 2, total: 3 })
  })

  it('takes the first of two cards to its target, then gives the rest to the second', () => {
    // Two exchanges: one lifts the first card to 1x, the other is a copy of the second.
    const short = finishRun(0, 1, rules({ planned: 400, twoCardTarget: 1 }))
    expect(short.first).toMatchObject({ fromExchange: 1, total: 1 })
    expect(short.second).toMatchObject({ fromExchange: 1, total: 2 })
    expect(short.box).toBe(2)
    // The first card came by itself: both exchanges go to the second.
    expect(finishRun(1, 0, rules({ planned: 400, twoCardTarget: 1 })).second)
      .toMatchObject({ fromExchange: 2, total: 2 })
  })

  it('never lends an owned copy to the other card', () => {
    const { first, second } = finishRun(0, 0, rules({ ownedFirst: 3, twoCardTarget: 1 }))
    expect(first.total).toBe(3)
    expect(second?.total).toBe(0)
  })

  it('lands in no box when the first of two cards falls short', () => {
    const { first, box } = finishRun(2, 3, rules({ planned: 200, twoCardTarget: 5 }))
    expect(first.total).toBe(3)
    expect(box).toBeNull()
  })
})
