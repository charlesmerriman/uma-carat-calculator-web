// @vitest-environment node
// "Luckier than 61% of runs" has to be so. Held three ways: a two-banner plan
// worked out by hand, thousands of played runs against the exact figures, and that
// the percentage is right about itself (one run in ten is told "luckier than 90%").
import { describe, expect, it } from 'vitest'
import { inputOf, resourcesOf, scoutRow, stepUpRow, supportRow, umaRow } from '../test/plannedRows'
import { seeded } from '../test/seededRuns'
import type { UserPlannedBanner } from '../types'
import { RAREST, weatherOf } from '../components/carat-calculator/plan-run/resultWeather'
import { percentText, placeOf, planOdds, readRun, rowPlace, type PlanOdds } from '../utils/planLuck'
import { planRows, playRow, scoreOf, type PlanRow } from '../utils/planRun'

const rowsOf = (banners: UserPlannedBanner[]): PlanRow[] =>
  planRows(inputOf(banners, {
    resources: banners.map((banner) => resourcesOf({ tenPulls: 2, chargeableSteps: banner.banner_step_up ? banner.number_of_pulls : undefined })),
  }))
const oddsOf = async (rows: PlanRow[]) => (await planOdds(rows)) as PlanOdds

describe('a plan of two banners, 100 and 200 pulls, one copy of each', () => {
  const rows = rowsOf([umaRow(1, 100), umaRow(2, 200)])

  it('-100 and +93: 45.95% of runs are worse, 51.42% better', async () => {
    const place = placeOf((await oddsOf(rows)).all, -7)
    expect(place.below * 100).toBeCloseTo(45.95, 2)
    expect(place.same * 100).toBeCloseTo(2.63, 2)
    expect(place.above * 100).toBeCloseTo(51.42, 2)
    expect(percentText(place)).toEqual({ lead: 'Unluckier than', percent: '51%' })
  })

  it('is the sum of every pair of endings', async () => {
    const odds = await oddsOf(rows)
    let below = 0
    for (const one of odds.endings[0]) {
      for (const two of odds.endings[1]) {
        if (scoreOf(rows[0], one.pulls, one) + scoreOf(rows[1], two.pulls, two) < -7) below += one.chance * two.chance
      }
    }
    expect(placeOf(odds.all, -7).below).toBeCloseTo(below, 12)
  })

  it('has a worst run, and it is not one in a hundred', async () => {
    const place = placeOf((await oddsOf(rows)).all, -300)
    expect(place.below).toBe(0)
    expect(percentText(place)).toEqual({ lead: 'Unluckier than', percent: '89%' })
  })
})

/** Fewer runs on a bigger plan, to keep the suite quick. All three passed at 50,000 (2026-12-29). */
const PLANS: [string, number, UserPlannedBanner[]][] = [
  ['three rows', 50_000, [umaRow(1, 100), supportRow(2, 200), umaRow(3, 200, { second_card: 3002 }, 2)]],
  ['nine rows, with a step-up and scouts', 20_000, [
    umaRow(1, 100), supportRow(2, 200), umaRow(3, 150), stepUpRow(4, 7), scoutRow(5, 3),
    supportRow(6, 400), umaRow(7, 75), umaRow(8, 200, { second_card: 8002 }, 2), umaRow(9, 100),
  ]],
  ['twenty-four rows', 8_000, Array.from({ length: 24 }, (_, i) =>
    i % 2 ? supportRow(i + 1, [200, 400, 100][i % 3]) : umaRow(i + 1, [100, 200, 150][i % 3]))],
]

describe.each(PLANS)('%s, %i runs', (_, RUNS, banners) => {
  const rows = rowsOf(banners)

  it('score as often as worked out, and the percentage is right about itself', async () => {
    const odds = await oddsOf(rows)
    expect(odds.all.chances.reduce((sum, chance) => sum + chance, 0)).toBeCloseTo(1, 9)
    const random = seeded(20261229)
    const scores: number[] = []
    let toldNinety = 0
    let came = 0
    let rarest = 0
    let worst = 0
    for (let i = 0; i < RUNS; i++) {
      const reading = readRun(odds, rows.map((row) => playRow(row, random)))
      scores.push(reading.score)
      came += reading.came
      if (reading.place.below >= 0.9) toldNinety++
      if (reading.place.mid >= RAREST) rarest++
      if (reading.place.mid <= 0.01) worst++
    }

    // The biggest gap between the runs made and the worked-out share under each
    // score (Kolmogorov-Smirnov). Past 1.95 / sqrt(runs) is one time in a thousand.
    scores.sort((a, b) => a - b)
    let at = 0
    let share = 0
    let gap = 0
    odds.all.chances.forEach((chance, i) => {
      share += chance
      while (at < RUNS && scores[at] <= odds.all.low + i) at++
      gap = Math.max(gap, Math.abs(at / RUNS - share))
    })
    expect(gap).toBeLessThan(1.95 / Math.sqrt(RUNS))

    // At most a tenth, less only what equal scores hold back on a small plan.
    expect(toldNinety / RUNS).toBeLessThan(0.112)
    expect(toldNinety / RUNS).toBeGreaterThan(0.085)
    expect(came / RUNS).toBeCloseTo(odds.averageCards, 1)
    // The rarest weather is for one run in a hundred, either way.
    expect(rarest / RUNS).toBeLessThan(0.013)
    expect(worst / RUNS).toBeLessThan(0.013)
  }, 60_000)
})

describe('the weather over a result', () => {
  const kinds = (luck: number) => [...new Set(weatherOf(luck).map(({ kind }) => kind))]

  it('follows the luck: never confetti on an unlucky run, never rain on a lucky one', () => {
    expect(kinds(0.9)).toEqual(['confetti'])
    expect(kinds(0.7)).toEqual(['petals'])
    expect(kinds(0.5)).toEqual([])
    expect(kinds(0.3)).toEqual(['drizzle'])
    expect(kinds(0.1)).toEqual(['rain'])
    expect(kinds(0.005)).toEqual(['rain'])
  })
})

describe('percentText', () => {
  it.each([
    [{ below: 0.619, same: 0.01, above: 0.371 }, 'Luckier than', '61%'],
    [{ below: 0.3, same: 0.1, above: 0.6 }, 'Unluckier than', '60%'],
    [{ below: 0.29, same: 0.42, above: 0.29 }, 'Same as', '42%'],
    [{ below: 0.9934, same: 0, above: 0.0066 }, 'Luckier than', '99.3%'],
    [{ below: 0.99, same: 0, above: 0.01 }, 'Luckier than', '99%'],
    [{ below: 0.99999, same: 0.00001, above: 0 }, 'Luckier than', '99.9%'],
    [{ below: 0.999999999999, same: 0, above: 0 }, 'Luckier than', '99.9%'],
  ])('%o', (place, lead, percent) => {
    expect(percentText({ ...place, mid: 0 })).toEqual({ lead, percent })
  })
})

it("a row's own place is its share of its own endings", async () => {
  const [row] = rowsOf([umaRow(1, 100)])
  const odds = await oddsOf([row])
  const none = rowPlace(playRow(row, () => 0.9999), odds.endings[0])
  expect(none.below).toBe(0)
  expect(none.same).toBeCloseTo(0.9925 ** 100, 12)
})

it('stops when the window has closed', async () => {
  const closed = new AbortController()
  closed.abort()
  const rows = rowsOf(PLANS[2][2].map((banner) => ({ ...banner, number_of_pulls: 2000 })))
  expect(await planOdds(rows, closed.signal)).toBeNull()
}, 30_000)
