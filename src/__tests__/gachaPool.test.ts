// @vitest-environment node
// The simulator on a banner whose full pool is known (GET /gacha-pools): every
// pull is a card, the featured ones at the strip's own rates, each rarity at
// the pool's. Exact, no luck in it; how runs land is pullSimulator.test.ts.
import { describe, it, expect } from 'vitest'
import type { BannerSupport, BannerUma, OtherRateUp, SupportCard, Uma } from '../types'
import type { GachaPool, PoolCard } from '../types/gachaPool'
import { DEFAULT_CONSTANTS as C } from '../constants/gameConstants'
import { oddsCards, rateUpCards, type RateUpTarget } from '../utils/rateUpRates'
import { poolOutcomes, pullOutcomes, namedCards, rollPulls, type PullOutcome } from '../utils/pullSimulator'

const card = (id: number, rarity = 3) => ({ id, name: `Card ${id}`, image: '', rarity })
const umaTarget = (ids: number[]): RateUpTarget => {
  const banner = { id: 1, umas: ids.map((id) => card(id)) as Uma[] } as BannerUma
  return { type: 'Uma', banner, timeline: banner.banner_timeline }
}
const supportTarget = (ids: number[], others: [number, number][] = [], picks: number | null = null): RateUpTarget => {
  const banner = {
    id: 1, support_cards: ids.map((id) => card(id)) as SupportCard[],
    other_rate_ups: others.map(([id, rarity]) => card(id, rarity)) as OtherRateUp[], rate_up_picks: picks,
  } as BannerSupport
  return { type: 'Support', banner, timeline: banner.banner_timeline }
}

/**
 * A pool the way the game's file has it: the featured cards with their own
 * chances, and how many of each rarity there are beside them. Ids as the test
 * banners', then up from 1000 for the rest.
 */
const poolOf = (odds: GachaPool['odds'], featured: [id: number, rarity: number, rate: number][], rest: Record<1 | 2 | 3, number>, unrated: number[] = []): GachaPool => {
  const one = (id: number | null, rarity: number, rate: number | null, game_id: number): PoolCard =>
    ({ id, game_id, name: `Pool ${game_id}`, rarity, rate, image: null })
  let next = 1000
  return {
    gacha: 30250,
    odds,
    cards: [
      ...featured.map(([id, rarity, rate]) => one(id, rarity, rate, 90_000 + id)),
      ...unrated.map((id) => one(id, 3, null, 90_000 + id)),
      ...([3, 2, 1] as const).flatMap((rarity) => Array.from({ length: rest[rarity] }, () => one(next, rarity, null, 90_000 + next++))),
    ],
  }
}

const USUAL = { 1: 0.79, 2: 0.18, 3: 0.03 }
/** JP banner 30250, Jungle Pocket: a ★3 on 4.5% of pulls, hers still 0.75%. */
const RICH = poolOf({ 1: 0.775, 2: 0.18, 3: 0.045 }, [[1, 3, 0.0075]], { 1: 9, 2: 18, 3: 77 })
const total = (outcomes: PullOutcome[], keep: (result: PullOutcome['result']) => boolean = () => true) =>
  outcomes.filter(({ result }) => keep(result)).reduce((sum, { chance }) => sum + chance, 0)
const chanceOf = (outcomes: PullOutcome[], result: PullOutcome['result']) =>
  outcomes.find((outcome) => outcome.result === result)?.chance

/** Banner, the row's cards, its pool: as the game's file has each of these, with the site's own list of rate-ups. */
const cases: [string, RateUpTarget, { primary_card?: number; second_card?: number }, GachaPool][] = [
  ['one ★3', umaTarget([1]), {}, poolOf(USUAL, [[1, 3, 0.0075]], { 1: 9, 2: 15, 3: 60 })],
  ['one ★3 where ★3s are 4.5%', umaTarget([1]), {}, RICH],
  ['two SSRs', supportTarget([1, 2]), {}, poolOf(USUAL, [[1, 3, 0.0075], [2, 3, 0.0075]], { 1: 90, 2: 56, 3: 92 })],
  ['an SSR, an SR and an R', supportTarget([1], [[11, 2], [21, 1]]), {},
    poolOf(USUAL, [[1, 3, 0.0075], [11, 2, 0.0225], [21, 1, 0.0375]], { 1: 89, 2: 55, 3: 93 })],
  ['that banner, for its SR', supportTarget([1], [[11, 2], [21, 1]]), { primary_card: 11 },
    poolOf(USUAL, [[1, 3, 0.0075], [11, 2, 0.0225], [21, 1, 0.0375]], { 1: 89, 2: 55, 3: 93 })],
  ['twenty SSRs', supportTarget(Array.from({ length: 20 }, (_, i) => i + 1)), {},
    poolOf(USUAL, Array.from({ length: 20 }, (_, i): [number, number, number] => [i + 1, 3, 0.0015]), { 1: 60, 2: 30, 3: 0 })],
]

describe('poolOutcomes', () => {
  it.each(cases)("%s: every featured card has the strip's rate, and the strip's is the pool's", (_, target, choice, pool) => {
    const chosen = oddsCards(target, choice, C)
    const strip = new Map(rateUpCards(target, C).map((one) => [one.id, one]))
    for (const pull of ['usual', 'last'] as const) {
      const outcomes = poolOutcomes(chosen, null, pool, pull)
      for (const featured of pool.cards.filter((one) => one.rate !== null)) {
        const { rate, lastPullRate } = strip.get(featured.id!)!
        expect(rate).toBeCloseTo(featured.rate!, 8)
        const got = chanceOf(outcomes, featured.id!) ?? chanceOf(outcomes, featured) ?? 0
        expect(got).toBeCloseTo(pull === 'last' ? lastPullRate : rate, 8)
      }
    }
  })

  it.each(cases)("%s: each rarity has the pool's own chance, shared evenly, and the lot is 100%", (_, target, choice, pool) => {
    const chosen = oddsCards(target, choice, C)
    const rarityOf = (result: PullOutcome['result']) =>
      typeof result === 'object' ? result.rarity : chosen.cards.find((one) => one.id === result)!.rarity
    const last = { 1: 0, 2: 1 - pool.odds[3], 3: pool.odds[3] }
    for (const [pull, odds] of [['usual', pool.odds], ['last', last]] as const) {
      const outcomes = poolOutcomes(chosen, null, pool, pull)
      for (const rarity of [1, 2, 3] as const) {
        expect(total(outcomes, (result) => rarityOf(result) === rarity)).toBeCloseTo(odds[rarity], 12)
        const rest = outcomes.filter(({ result }) => typeof result === 'object' && result.rate === null && result.rarity === rarity)
        expect(new Set(rest.map(({ chance }) => chance)).size).toBeLessThanOrEqual(1)
      }
      expect(total(outcomes)).toBeCloseTo(1, 12)
      // Every card once, and nothing without a name.
      expect(outcomes).toHaveLength(pull === 'last' ? pool.cards.filter((one) => one.rarity > 1).length : pool.cards.length)
      expect(outcomes.some(({ result }) => result === 'other' || result === 'nothing')).toBe(false)
    }
  })

  it('gives another ★3 half as often again on a 4.5% banner, and the featured one no more', () => {
    const chosen = oddsCards(umaTarget([1]), {}, C)
    const outcomes = poolOutcomes(chosen, null, RICH)
    const without = pullOutcomes(namedCards(chosen, null), C)
    expect(chanceOf(outcomes, 1)).toBe(chanceOf(without, 1))
    expect(total(outcomes, (result) => typeof result === 'object' && result.rarity === 3)).toBeCloseTo(0.0375, 12)
    expect(chanceOf(without, 'other')).toBeCloseTo(0.0225, 12)
  })

  it('takes a featured card the site does not list from the pool', () => {
    const pool = poolOf(USUAL, [[1, 3, 0.0075], [21, 1, 0.0375]], { 1: 3, 2: 2, 3: 4 })
    const outcomes = poolOutcomes(oddsCards(supportTarget([1]), {}, C), null, pool)
    expect(chanceOf(outcomes, pool.cards[1])).toBeCloseTo(0.0375, 12)
  })

  describe('on a "10 Select 2" banner', () => {
    const ten = Array.from({ length: 10 }, (_, i) => i + 1)
    const pool = poolOf(USUAL, [], { 1: 94, 2: 63, 3: 105 }, ten)
    const target = supportTarget(ten, [], 2)

    it("both picks at 0.75%, the other eight like any SSR", () => {
      const outcomes = poolOutcomes(oddsCards(target, { primary_card: 4, second_card: 7 }, C), 2, pool)
      expect([chanceOf(outcomes, 4), chanceOf(outcomes, 7)]).toEqual([0.0075, 0.0075])
      // The game's own number: 133 in 1,000,000 (gacha 30197).
      expect(chanceOf(outcomes, pool.cards[0])).toBeCloseTo(0.015 / 113, 12)
      expect(chanceOf(outcomes, 'other')).toBeUndefined()
      expect(total(outcomes)).toBeCloseTo(1, 12)
    })

    it('with one pick named, the other is a 0.75% result without a name', () => {
      for (const pull of ['usual', 'last'] as const) {
        const outcomes = poolOutcomes(oddsCards(target, { primary_card: 4 }, C), 2, pool, pull)
        expect([chanceOf(outcomes, 4), chanceOf(outcomes, 'other')]).toEqual([0.0075, 0.0075])
        expect(total(outcomes, (result) => typeof result === 'number' || result === 'other' || (typeof result === 'object' && result.rarity === 3)))
          .toBeCloseTo(0.03, 12)
        expect(total(outcomes)).toBeCloseTo(1, 12)
      }
    })
  })
})

describe('rolling a full pool', () => {
  const chosen = oddsCards(umaTarget([1]), {}, C)
  const outcomes = poolOutcomes(chosen, null, RICH)
  const last = poolOutcomes(chosen, null, RICH, 'last')

  it('gives each card its own slice, top rarity first', () => {
    const at = (value: number) => rollPulls(outcomes, 1, () => value)[0]
    expect(at(0)).toBe(1)
    expect(at(0.0075)).toMatchObject({ rarity: 3, rate: null })
    expect(at(0.0449)).toMatchObject({ rarity: 3 })
    expect(at(0.0451)).toMatchObject({ rarity: 2 })
    expect(at(0.2249)).toMatchObject({ rarity: 2 })
    expect(at(0.2251)).toMatchObject({ rarity: 1 })
  })

  it("never ends on nothing, nor on a ★1 on a ten-pull's last pull", () => {
    const run = rollPulls(outcomes, 20, () => 1 - Number.EPSILON, { outcomes: last, tenPulls: 1, made: 0 })
    expect(run.map((result) => (typeof result === 'object' ? result.rarity : result)))
      .toEqual([...Array(9).fill(1), 2, ...Array(10).fill(1)])
  })
})
