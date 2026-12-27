// @vitest-environment node
// The last pull of a ten-pull is ★2 / SR or better. An SR's odds count it, an
// R's lose it, and an SSR's must not move at all.
//
// Two kinds of fixed number here, neither from the code under test: REFERENCE
// is a separate program that walks the pulls one by one in exact decimals, and
// BEFORE is what the odds said the day before this rule went in.
import { describe, it, expect } from 'vitest'
import type { BannerSupport, BannerUma, OtherRateUp, SupportCard, Uma } from '../types'
import { DEFAULT_CONSTANTS as C } from '../constants/gameConstants'
import { applyPullStrategy, type PullStrategyInput } from '../utils/bannerHelpers'
import { calculateCopyDistribution, shiftDistribution, twoCardDistribution } from '../utils/probabilityCalculations'
import { rateUpCards } from '../utils/rateUpRates'

const support = (srs: number, rs: number) => {
  const banner = {
    id: 1,
    support_cards: [{ id: 1, name: 'SSR', image: '', rarity: 3 }] as SupportCard[],
    other_rate_ups: [
      ...Array.from({ length: srs }, (_, i) => ({ id: 20 + i, name: 'SR', image: '', rarity: 2 })),
      ...Array.from({ length: rs }, (_, i) => ({ id: 10 + i, name: 'R', image: '', rarity: 1 })),
    ] as OtherRateUp[],
  } as BannerSupport
  return new Map(rateUpCards({ type: 'Support', banner, timeline: banner.banner_timeline }, C).map((card) => [card.id, card]))
}

describe("a card's chance on the last pull", () => {
  it('is 12.125% for one featured SR, 97% of 2.25 / 18', () => {
    expect(support(1, 0).get(20)!.lastPullRate).toBeCloseTo(0.12125, 12)
    // Two share it as they share the rate-up: 1.5 / 18 of 97% each.
    expect(support(2, 0).get(21)!.lastPullRate).toBeCloseTo(0.0808333333, 9)
  })

  it('is nothing for an R, and the usual 0.75% for an SSR', () => {
    const cards = support(1, 1)
    expect(cards.get(10)!.lastPullRate).toBe(0)
    expect(cards.get(1)!.lastPullRate).toBe(cards.get(1)!.rate)
  })

  it('follows the same rule for a ★2 uma', () => {
    const banner = { id: 2, umas: [{ id: 5, name: 'Uma', image: '', rarity: 2 }] as Uma[] } as BannerUma
    const [card] = rateUpCards({ type: 'Uma', banner, timeline: banner.banner_timeline }, C)
    expect(card.lastPullRate).toBeCloseTo(0.12125, 12)
  })

  it('stays the usual chance while the total is not filled in', () => {
    const banner = { id: 2, umas: [{ id: 5, name: 'Uma', image: '', rarity: 2 }] as Uma[] } as BannerUma
    const [card] = rateUpCards({ type: 'Uma', banner, timeline: banner.banner_timeline }, { ...C, total_rate_2: 0 })
    expect(card.lastPullRate).toBe(0.0225)
  })
})

const SR = { rate: 0.0225, last: 0.12125 }
const SR_OF_TWO = { rate: 0.015, last: 0.015 / 0.18 * 0.97 }
const R = { rate: 0.0375, last: 0 }
const SSR = { rate: 0.0075, last: 0.0075 }

const near = (got: number[], wanted: number[]) =>
  got.forEach((value, box) => expect(value).toBeCloseTo(wanted[box], 5))

describe('one card, against the reference', () => {
  it.each([
    ['SR, 57 pulls with 3 ten-pulls', 57, 3, SR, [19.85644, 32.900274, 26.405241, 13.70006, 5.173791, 1.964194]],
    ['SR, 100 pulls with 10', 100, 10, SR, [3.541297, 12.222475, 20.670862, 22.843594, 18.560782, 22.160991]],
    ['SR, 100 pulls with 8: 87 on carats, 13 on tickets', 100, 8, SR, [4.381927, 14.116326, 22.297288, 23.029777, 17.501728, 18.672954]],
    ['SR, 200 pulls with 20', 200, 20, SR, [0, 0.125408, 0.865668, 2.957922, 6.670901, 89.380101]],
    ['R, 100 pulls with 10', 100, 10, R, [3.20676, 11.244483, 19.495304, 22.280348, 18.880424, 24.892681]],
  ])('%s', (_, pulls, tenPulls, card, wanted) => {
    near(calculateCopyDistribution(pulls, card.rate, 0, { trials: tenPulls, rate: card.last }), wanted)
  })

  it('counts no last pull in a row of single pulls', () => {
    expect(calculateCopyDistribution(100, SR.rate, 0, { trials: 0, rate: SR.last }))
      .toEqual(calculateCopyDistribution(100, SR.rate))
  })
})

describe('two cards, against the reference', () => {
  it.each([
    ['SSR to 1 copy, then the SR', 100, 10, SSR, SR, 1, [1.916182, 6.568201, 11.031105, 12.104794, 9.765181, 11.511214]],
    ['SR to MLB, then the SSR', 250, 20, SR, SSR, 5, [0.994944, 15.398707, 27.249098, 25.020646, 15.419615, 10.840791]],
    ['SR to 1 copy, then the R', 100, 10, SR, R, 1, [3.102008, 10.86838, 18.827622, 21.499018, 18.202475, 23.959199]],
    ['two SRs, 7 ten-pulls of 100', 100, 7, SR_OF_TWO, SR_OF_TWO, 2, [8.261553, 16.502433, 16.178379, 10.381516, 4.90651, 2.556515]],
  ])('%s', (_, pulls, count, a, b, targetA, wanted) => {
    near(twoCardDistribution({
      pulls, rateA: a.rate, rateB: b.rate, reservedCopies: 0, targetA, lastPulls: { count, rateA: a.last, rateB: b.last },
    }), wanted)
  })

  it("adds up to the first card's own odds from its target up", () => {
    const lastPulls = { count: 9, rateA: SR.last, rateB: SSR.last }
    const joint = twoCardDistribution({ pulls: 97, rateA: SR.rate, rateB: SSR.rate, reservedCopies: 1, targetA: 3, lastPulls })
    const single = shiftDistribution(calculateCopyDistribution(97, SR.rate, 0, { trials: 9, rate: SR.last }), 1)
    const sum = (values: number[]) => values.reduce((total, value) => total + value, 0)
    expect(sum(joint)).toBeCloseTo(sum(single.slice(3)), 9)
  })
})

describe('an SSR does not move, however the pulls are made', () => {
  // toEqual, to the last digit: every number is the one the site showed before.
  it.each([
    [57, 5, [65.10875333476135, 28.04432448424229, 5.933811729663356, 0.8220645973085252, 0.08386301307555483, 0.007182840948927183]],
    [100, 10, [47.103322687151895, 35.59445039331377, 13.314296935534244, 3.28665264403616, 0.6022770273391199, 0.09900031262481956]],
  ])('one card, %i pulls', (pulls, tenPulls, before) => {
    expect(calculateCopyDistribution(pulls, SSR.rate, 0, { trials: tenPulls, rate: SSR.last })).toEqual(before)
  })

  it('two cards', () => {
    expect(twoCardDistribution({
      pulls: 200, rateA: 0.0075, rateB: 0.0075, reservedCopies: 0, targetA: 1,
      lastPulls: { count: 20, rateA: 0.0075, rateB: 0.0075 },
    })).toEqual([4.866829137849059, 24.731815874585134, 31.73591601565916, 22.419356092453913, 10.810954400848786, 5.4351284786039535])
    expect(twoCardDistribution({
      pulls: 250, rateA: 0.0075, rateB: 0.005, reservedCopies: 1, targetA: 5, priorPulls: 350, ownedA: 1, ownedB: 2,
      lastPulls: { count: 25, rateA: 0.0075, rateB: 0.005 },
    })).toEqual([0, 0, 4.308003769410837, 13.632923320920371, 21.48479687917198, 60.574276030496776])
  })
})

describe('how many real ten-pulls a row makes', () => {
  const tenPulls = (input: Partial<PullStrategyInput>) =>
    applyPullStrategy({
      isUmaBanner: false, plannedPulls: 0, freePulls: 0, umaTickets: 0, supportTickets: 0, freeCarats: 100_000,
      paidCarats: 0, discountDays: 0, discountedPaidPulls: false, fullPricePaidPulls: true, ...input,
    }).tenPulls

  it.each<[string, Partial<PullStrategyInput>, number]>([
    ['100 full-price pulls', { plannedPulls: 100 }, 10],
    ['57 full-price pulls: the odd 7 are singles', { plannedPulls: 57 }, 5],
    ['more than the carats can pay for, as the row still plans them', { plannedPulls: 100, freeCarats: 0 }, 10],
    ['100 pulls, 25 on tickets', { plannedPulls: 100, supportTickets: 25 }, 7],
    ['100 pulls, 12 of them daily pulls', { plannedPulls: 100, discountedPaidPulls: true, discountDays: 12, paidCarats: 5_000 }, 8],
    ['all on tickets', { plannedPulls: 40, supportTickets: 40 }, 0],
    ['87 on carats and 13 on tickets', { plannedPulls: 100, supportTickets: 13 }, 8],
    ['87 on free and paid carats together', { plannedPulls: 100, supportTickets: 13, freeCarats: 3_000, paidCarats: 50_000 }, 8],
    ['100 pulls, 50 of them free', { plannedPulls: 100, freePulls: 50 }, 5],
    ['free pulls, tickets, daily pulls and 57 on carats', { plannedPulls: 100, freePulls: 20, supportTickets: 13, discountedPaidPulls: true, discountDays: 10, paidCarats: 5_000 }, 5],
    ['fewer pulls than the free ones', { plannedPulls: 34, freePulls: 50 }, 0],
    ['none planned', {}, 0],
  ])('%s', (_, input, wanted) => {
    expect(tenPulls(input)).toBe(wanted)
  })
})
