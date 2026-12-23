// @vitest-environment node
// Pure math functions — no DOM APIs needed, so we skip jsdom for faster teardown.
import {
  MAX_COPIES,
  calculateCopyDistribution,
  calculateSuccessProbability,
  copyDistribution,
  getGuaranteedCopies,
  twoCardDistribution,
  shiftDistribution,
} from '../utils/probabilityCalculations'
import { DEFAULT_CONSTANTS } from '../constants/gameConstants'

// A typical banner's rate-up card: one ★3/SSR at 0.75%. The rate is a
// parameter now (it varies by banner; see utils/rateUpRates.ts), so the
// standard-banner tests pin it here.
const RATE = DEFAULT_CONSTANTS.rate_up_rate_3

// ── getGuaranteedCopies ───────────────────────────────────────────────────────

describe('getGuaranteedCopies', () => {
  it('grants no copies below the first pity threshold', () => {
    expect(getGuaranteedCopies(0)).toBe(0)
    expect(getGuaranteedCopies(199)).toBe(0)
  })

  it('grants one copy per 200 pulls', () => {
    expect(getGuaranteedCopies(200)).toBe(1)
    expect(getGuaranteedCopies(400)).toBe(2)
    expect(getGuaranteedCopies(600)).toBe(3)
    expect(getGuaranteedCopies(800)).toBe(4)
    expect(getGuaranteedCopies(1000)).toBe(5)
  })

  it('caps at MLB — further exchanges have nothing left to break', () => {
    expect(getGuaranteedCopies(1500)).toBe(MAX_COPIES)
    expect(getGuaranteedCopies(99999)).toBe(MAX_COPIES)
  })
})

// ── calculateCopyDistribution ─────────────────────────────────────────────────

describe('calculateCopyDistribution', () => {
  it('returns one entry per outcome from zero copies through MLB', () => {
    expect(calculateCopyDistribution(100, RATE)).toHaveLength(MAX_COPIES + 1)
  })

  describe('is a true discrete distribution', () => {
    // The whole point of the change: cells are mutually exclusive outcomes,
    // not "this or better", so they must total 100%.
    it.each([0, 50, 100, 150, 250, 500, 799, 1000, 2000])(
      'sums to 100%% at %i pulls',
      (pulls) => {
        const total = calculateCopyDistribution(pulls, RATE).reduce((a, b) => a + b, 0)
        expect(total).toBeCloseTo(100, 6)
      }
    )

    it('reports strictly lower odds than the cumulative equivalent', () => {
      // At 100 pulls, "exactly 1 copy" must come in under "1 or more copies" —
      // the gap is every player who went on to pull 2, 3, 4 or 5.
      const exactlyOne = calculateCopyDistribution(100, RATE)[1]
      const oneOrMore = calculateSuccessProbability(100, 1, RATE)
      expect(exactlyOne).toBeLessThan(oneOrMore)
      expect(exactlyOne).toBeCloseTo(35.59, 1)
      expect(oneOrMore).toBeCloseTo(52.9, 1)
    })

    it('is not forced to decrease left to right, unlike a cumulative row', () => {
      // 250 pulls peaks in the middle (at 2 copies). A cumulative row could
      // never render this shape, which is what made the old display useless.
      const distribution = calculateCopyDistribution(250, RATE)
      expect(distribution[2]).toBeGreaterThan(distribution[1])
      expect(distribution[2]).toBeGreaterThan(distribution[3])
    })
  })

  describe('boundary conditions', () => {
    it('puts all weight on zero copies when no pulls are made', () => {
      expect(calculateCopyDistribution(0, RATE)).toEqual([100, 0, 0, 0, 0, 0])
    })

    it('puts all weight on MLB once pity alone maxes the card', () => {
      expect(calculateCopyDistribution(1000, RATE)).toEqual([0, 0, 0, 0, 0, 100])
    })

    it('never returns a negative percentage', () => {
      for (const pulls of [0, 1, 100, 250, 999, 1000, 5000]) {
        for (const value of calculateCopyDistribution(pulls, RATE)) {
          expect(value).toBeGreaterThanOrEqual(0)
        }
      }
    })
  })

  describe('pity floor', () => {
    it('zeroes out totals that pity makes unreachable', () => {
      // 250 pulls guarantee 1 copy, so finishing with none is impossible.
      const distribution = calculateCopyDistribution(250, RATE)
      expect(distribution[0]).toBe(0)
      expect(distribution[1]).toBeGreaterThan(0)
    })

    it('walks the floor up as pity thresholds are crossed', () => {
      expect(calculateCopyDistribution(600, RATE)[2]).toBe(0)
      expect(calculateCopyDistribution(600, RATE)[3]).toBeGreaterThan(0)
    })

    it('leaves every outcome reachable below the first threshold', () => {
      expect(calculateCopyDistribution(199, RATE)[0]).toBeGreaterThan(0)
    })
  })

  describe('the MLB bucket stays cumulative', () => {
    it('absorbs surplus copies past MLB', () => {
      // There is no 5LB — the top cell has to catch 6, 7, 8+ copies too, or
      // the row would total under 100%.
      expect(calculateCopyDistribution(150, RATE)[MAX_COPIES]).toBe(
        calculateSuccessProbability(150, MAX_COPIES, RATE)
      )
    })
  })
})

// ── copyDistribution with more than one group ─────────────────────────────────

describe('copyDistribution', () => {
  it('gives the same answer when one group is split in two at the same rate', () => {
    // 300 pulls at 0.75% are 300 pulls however you batch them, so combining
    // 120 + 180 has to reproduce the single binomial.
    const whole = copyDistribution({
      attempts: [{ trials: 300, rate: 0.0075 }],
      guaranteed: 1,
    })
    const split = copyDistribution({
      attempts: [
        { trials: 120, rate: 0.0075 },
        { trials: 180, rate: 0.0075 },
      ],
      guaranteed: 1,
    })
    split.forEach((percent, copies) => {
      expect(percent).toBeCloseTo(whole[copies], 9)
    })
  })

  it('treats a group with no trials as contributing nothing', () => {
    const alone = copyDistribution({
      attempts: [{ trials: 40, rate: 0.003 }],
      guaranteed: 0,
    })
    const withEmpty = copyDistribution({
      attempts: [
        { trials: 40, rate: 0.003 },
        { trials: 0, rate: 0.1 },
      ],
      guaranteed: 0,
    })
    expect(withEmpty).toEqual(alone)
  })

  it('still sums to 100 with two rates mixed', () => {
    const odds = copyDistribution({
      attempts: [
        { trials: 94, rate: 0.003 },
        { trials: 4, rate: 0.1 },
      ],
      guaranteed: 2,
    })
    expect(odds.reduce((sum, p) => sum + p, 0)).toBeCloseTo(100, 9)
  })
})

// ── calculateSuccessProbability ───────────────────────────────────────────────

describe('calculateSuccessProbability', () => {
  describe('boundary conditions', () => {
    it('returns 0 with 0 pulls (no chance of success)', () => {
      expect(calculateSuccessProbability(0, 1, RATE)).toBe(0)
    })

    it('returns 100 with exactly 1000 pulls, where pity alone reaches MLB', () => {
      expect(calculateSuccessProbability(1000, 1, RATE)).toBe(100)
      expect(calculateSuccessProbability(1000, MAX_COPIES, RATE)).toBe(100)
    })

    it('returns 100 with more than 1000 pulls', () => {
      expect(calculateSuccessProbability(1500, 5, RATE)).toBe(100)
    })

    it('does not treat pity as unlimited past MLB', () => {
      // Pity caps at 5 copies, so asking for more is no longer a free 100%.
      expect(calculateSuccessProbability(1000, 99, RATE)).toBeLessThan(100)
    })

    it('is monotonically increasing with pull count', () => {
      const at50  = calculateSuccessProbability(50, 1, RATE)
      const at100 = calculateSuccessProbability(100, 1, RATE)
      const at150 = calculateSuccessProbability(150, 1, RATE)
      expect(at50).toBeLessThan(at100)
      expect(at100).toBeLessThan(at150)
    })

    it('returns a value between 0 and 100 for typical inputs', () => {
      const p = calculateSuccessProbability(100, 1, RATE)
      expect(p).toBeGreaterThan(0)
      expect(p).toBeLessThan(100)
    })
  })

  describe('pity thresholds', () => {
    // Each threshold hands over one more guaranteed copy. Once pity covers the
    // whole request the result is certain; one copy more keeps it below 100.

    it('at 200 pulls: needing 1 copy is guaranteed', () => {
      expect(calculateSuccessProbability(200, 1, RATE)).toBe(100)
    })

    it('at 200 pulls: needing 2 copies is not yet guaranteed', () => {
      expect(calculateSuccessProbability(200, 2, RATE)).toBeLessThan(100)
    })

    it('at 199 pulls: needing 1 copy is not guaranteed (just below threshold)', () => {
      expect(calculateSuccessProbability(199, 1, RATE)).toBeLessThan(100)
    })

    it('at 400 pulls: needing 2 copies is guaranteed', () => {
      expect(calculateSuccessProbability(400, 2, RATE)).toBe(100)
    })

    it('at 400 pulls: needing 3 copies is not yet guaranteed', () => {
      expect(calculateSuccessProbability(400, 3, RATE)).toBeLessThan(100)
    })

    it('at 600 pulls: needing 3 copies is guaranteed', () => {
      expect(calculateSuccessProbability(600, 3, RATE)).toBe(100)
    })

    it('at 600 pulls: needing 4 copies is not yet guaranteed', () => {
      expect(calculateSuccessProbability(600, 4, RATE)).toBeLessThan(100)
    })

    it('at 800 pulls: needing 4 copies is guaranteed', () => {
      expect(calculateSuccessProbability(800, 4, RATE)).toBe(100)
    })

    it('at 800 pulls: needing 5 copies is not yet guaranteed', () => {
      expect(calculateSuccessProbability(800, 5, RATE)).toBeLessThan(100)
    })

    it('returns 100 when pity overshoots the requested copies', () => {
      // 800 pulls grant 4 copies; only 2 were asked for.
      expect(calculateSuccessProbability(800, 2, RATE)).toBe(100)
    })
  })
})

describe('shiftDistribution', () => {
  it('is a no-op for zero reserved copies', () => {
    const base = calculateCopyDistribution(100, RATE)
    expect(shiftDistribution(base, 0)).toBe(base)
  })

  it('moves each outcome up by the reserved count', () => {
    const base = calculateCopyDistribution(100, RATE)
    const shifted = shiftDistribution(base, 2)

    // Ending with 0 or 1 copies is now impossible — two are already in hand.
    expect(shifted[0]).toBe(0)
    expect(shifted[1]).toBe(0)
    // "Exactly 2 total" is now "pulls produced 0".
    expect(shifted[2]).toBeCloseTo(base[0], 10)
    expect(shifted[3]).toBeCloseTo(base[1], 10)
  })

  it('folds the tail into the MLB bucket', () => {
    const base = calculateCopyDistribution(100, RATE)
    const shifted = shiftDistribution(base, 2)
    const tail = base.slice(3).reduce((sum, p) => sum + p, 0)

    expect(shifted[MAX_COPIES]).toBeCloseTo(tail, 10)
  })

  it('still sums to 100', () => {
    for (const reserved of [0, 1, 3, 5]) {
      const shifted = shiftDistribution(calculateCopyDistribution(250, RATE), reserved)
      const total = shifted.reduce((sum, p) => sum + p, 0)
      expect(total).toBeCloseTo(100, 6)
    }
  })

  it('is a certainty at MLB once enough copies are reserved', () => {
    const shifted = shiftDistribution(calculateCopyDistribution(0, RATE), MAX_COPIES)
    expect(shifted[MAX_COPIES]).toBeCloseTo(100, 6)
  })

  it('stays MLB for certain past five copies in hand', () => {
    // Five owned and a duplicate on top: six, with nothing left to break.
    expect(shiftDistribution(calculateCopyDistribution(100, RATE), 6)[MAX_COPIES]).toBeCloseTo(100, 6)
  })

  it('clamps a negative or fractional reserve rather than producing holes', () => {
    const base = calculateCopyDistribution(100, RATE)
    expect(shiftDistribution(base, -3)).toBe(base)
    expect(shiftDistribution(base, 1.7)).toEqual(shiftDistribution(base, 1))
  })
})

describe('one card with copies already owned', () => {
  // 350 made, 250 to go: three exchanges, the one from 200 still waiting. From
  // the same brute-force model as the two-card cases below.
  it.each([[0, 56.005157232], [1, 84.772491213], [2, 100]])(
    '%i owned reaches MLB %f%% of the time',
    (owned, mlb) => {
      const odds = shiftDistribution(calculateCopyDistribution(250, RATE, 350), owned)
      expect(odds[MAX_COPIES]).toBeCloseTo(mlb, 6)
    },
  )
})

// ── twoCardDistribution ───────────────────────────────────────────────────────

describe('twoCardDistribution', () => {
  // Reference values from a separate brute-force Python model that walks every
  // (A, B) outcome of the three-way split with no truncation, then spends one
  // pot (exchanges plus reserved copies) on A up to the target and the rest
  // on B. Columns: pulls, rateA, rateB, reservedCopies, targetA, expected.
  const cases: [number, number, number, number, number, number[]][] = [
    [600, 0.0075, 0.0075, 0, 5, [0.120098184, 0.729124002, 2.278628167, 5.218761024, 9.441884701, 76.167164961]],
    [400, 0.0075, 0.0225, 1, 5, [0.002439359, 0.025022287, 0.128653572, 0.443134634, 1.151195455, 78.447029092]],
    [200, 0.0015, 0.0015, 2, 5, [2.469886181, 0.981017982, 0.199899633, 0.027920686, 0.00295069, 0.000264943]],
    [600, 0.0075, 0.0075, 0, 1, [0, 0, 0.011527584, 1.133354334, 5.019555229, 93.835562854]],
    [400, 0.0075, 0.0225, 1, 1, [0, 0, 0.000511321, 0.015368311, 0.119735576, 99.864384792]],
    [150, 0.0075, 0.0075, 0, 1, [21.966101743, 24.809174324, 13.916147963, 5.168828022, 1.430091649, 0.381769605]],
  ]

  it.each(cases)(
    'matches the brute-force model: %i pulls, rates %f / %f, %i reserved, target %i',
    (pulls, rateA, rateB, reservedCopies, targetA, expected) => {
      const odds = twoCardDistribution({ pulls, rateA, rateB, reservedCopies, targetA })
      odds.forEach((percent, copies) => expect(percent).toBeCloseTo(expected[copies], 6))
    },
  )

  // The same model with copies already owned, each fixed to its own card, and
  // pulls already made. Columns: made, pulls, rateA, rateB, ownedA, ownedB,
  // reservedCopies, targetA, expected.
  const ownedCases: [number, number, number, number, number, number, number, number, number[]][] = [
    // One of A and two of B owned, 350 made, 250 to go: A's MLB chance is 84.8.
    [350, 250, 0.0075, 0.0075, 1, 2, 0, 5, [0, 0, 4.351336463, 12.374803316, 18.174838034, 49.8715134]],
    // A is past its target before pulling, and its spare copy never reaches B.
    [0, 150, 0.0075, 0.0225, 2, 1, 0, 1, [0, 3.292417567, 11.367682135, 19.493685094, 22.136051615, 43.710163589]],
    // B owning three does nothing for A.
    [100, 200, 0.0075, 0.0075, 0, 3, 1, 5, [0, 0, 0, 2.821747898, 5.290777308, 10.955305571]],
    [0, 150, 0.0075, 0.0075, 3, 0, 1, 5, [11.834525958, 23.558055743, 18.947868353, 9.17351351, 3.130725237, 1.027424506]],
  ]

  it.each(ownedCases)(
    'matches the model with copies owned: %i made, %i pulls, rates %f / %f, %i of A, %i of B, %i reserved, target %i',
    (priorPulls, pulls, rateA, rateB, ownedA, ownedB, reservedCopies, targetA, expected) => {
      const odds = twoCardDistribution({
        pulls, rateA, rateB, reservedCopies, targetA, priorPulls, ownedA, ownedB,
      })
      odds.forEach((percent, copies) => expect(percent).toBeCloseTo(expected[copies], 6))
    },
  )

  it('adds up to the one-card strip with copies owned, whatever B has', () => {
    for (const [made, pulls, reserved] of [[0, 150, 0], [350, 250, 0], [120, 280, 1]]) {
      for (const ownedA of [0, 1, 2, MAX_COPIES]) {
        for (const ownedB of [0, 2, MAX_COPIES]) {
          for (const targetA of [1, 3, MAX_COPIES]) {
            const joint = twoCardDistribution({
              pulls, rateA: RATE, rateB: RATE, reservedCopies: reserved, targetA,
              priorPulls: made, ownedA, ownedB,
            })
            const single = shiftDistribution(calculateCopyDistribution(pulls, RATE, made), reserved + ownedA)
            const fromTarget = single.slice(targetA).reduce((sum, p) => sum + p, 0)
            expect(joint.reduce((sum, p) => sum + p, 0)).toBeCloseTo(fromTarget, 9)
          }
        }
      }
    }
  })

  it('adds up to the one-card strip from A’s target up', () => {
    // A gets the pot first, so its chance of reaching the target cannot depend
    // on B. The one-card strip stacks the same reserved copies on A.
    for (const [pulls, reserved] of [[150, 0], [400, 1], [600, 0], [800, 2]]) {
      for (const targetA of [1, MAX_COPIES]) {
        const joint = twoCardDistribution({
          pulls, rateA: RATE, rateB: RATE, reservedCopies: reserved, targetA,
        })
        const single = shiftDistribution(calculateCopyDistribution(pulls, RATE), reserved)
        const fromTarget = single.slice(targetA).reduce((sum, p) => sum + p, 0)
        expect(joint.reduce((sum, p) => sum + p, 0)).toBeCloseTo(fromTarget, 9)
      }
    }
  })

  it('gives B the copies A cannot use', () => {
    // 1,000 pulls is five exchanges. With five reserved copies A is MLB before
    // pulling, so all five go to B and B is MLB for certain.
    expect(twoCardDistribution({
      pulls: 1000, rateA: RATE, rateB: RATE, reservedCopies: 5, targetA: MAX_COPIES,
    })[MAX_COPIES]).toBeCloseTo(100, 9)
    // With a one-copy target, six exchanges leave B at least five whatever
    // the pulls gave.
    expect(twoCardDistribution({
      pulls: 1200, rateA: RATE, rateB: RATE, reservedCopies: 0, targetA: 1,
    })[MAX_COPIES]).toBeCloseTo(100, 9)
  })

  it('is all zeroes when A cannot reach the target', () => {
    for (const targetA of [1, MAX_COPIES]) {
      expect(twoCardDistribution({
        pulls: 0, rateA: RATE, rateB: RATE, reservedCopies: 0, targetA,
      })).toEqual([0, 0, 0, 0, 0, 0])
    }
  })
})
