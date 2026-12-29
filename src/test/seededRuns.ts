import { expect } from 'vitest'

/** How often a simulated run is made in the tests that hold it to the odds strip. */
const RUNS = 50_000

/** The same "random" numbers every time (mulberry32), so no run fails by chance. */
export const seeded = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}

/** 50,000 runs sorted into the strip's six boxes, as percentages. A run in no box counts nowhere. */
export function tally(run: () => number | null): number[] {
  const landed = [0, 0, 0, 0, 0, 0]
  for (let i = 0; i < RUNS; i++) {
    const box = run()
    if (box !== null) landed[box]++
  }
  return landed.map((count) => (count / RUNS) * 100)
}

/** Each box within four standard errors of what the odds say, and an impossible one never hit. */
export function expectToMatch(got: number[], odds: number[]): void {
  odds.forEach((percent, box) => {
    if (percent === 0) return expect(got[box]).toBe(0)
    const share = percent / 100
    // Four standard errors, at most 0.9 of a point. A box expected fewer
    // than ten times is too rare for that and gets a flat 0.05.
    const slack = share * RUNS < 10 ? 0.05 : 400 * Math.sqrt((share * (1 - share)) / RUNS)
    expect(Math.abs(got[box] - percent)).toBeLessThanOrEqual(slack)
  })
}
