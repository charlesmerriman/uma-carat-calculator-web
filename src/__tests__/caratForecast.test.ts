import { describe, it, expect } from 'vitest'
import { renderHook } from '@testing-library/react'
import {
  buildCaratForecast,
  buildPullBars,
  buildPullSeries,
  buildSkipMarkers,
  forecastValueAt,
  FORECAST_MAX_SAMPLES,
} from '../utils/caratForecast'
import type { CaratForecast } from '../utils/caratForecast'
import { createIncomeProjection, projectionWalkOrder } from '../utils/incomeProjection'
import type { WalkEntry } from '../utils/incomeProjection'
import { EMPTY_BANNER_RESOURCES } from '../hooks/bannerResources'
import type { BannerResources } from '../hooks/bannerResources'
import { useBannerResources } from '../hooks/useBannerResources'
import { DEFAULT_CONSTANTS } from '../constants/gameConstants'
import { addUtcDays, endOfUtcDay, startOfUtcDay, utcDaysBetween } from '../utils/utcDates'
import type {
  UserStats,
  ClubRank,
  TeamTrialsRank,
  ChampionsMeetingRank,
  LeagueOfHeroesRank,
  UserPlannedBanner,
  BannerTimeline,
  IncomeLedgerRow,
} from '../types'

// ── A fake engine: 100 free carats a day, nothing else ────────────────────────
// The unit cases test the line's construction, not the income model, so the
// income is a straight line that makes every expected value easy to read.

const NOW = new Date(Date.UTC(2026, 9, 19, 12, 0, 0))
const TODAY = startOfUtcDay(NOW)
const PER_DAY = 100
const fakeProjection = {
  now: NOW,
  today: TODAY,
  incomeTo: (end: Date) => ({
    freeCarats: Math.max(0, utcDaysBetween(TODAY, end)) * PER_DAY,
    paidCarats: 0,
    usdSpent: 0,
    umaTickets: 0,
    supportTickets: 0,
    ssrShards: 0,
    ssrCrystals: 0,
  }),
}

const day = (n: number) => addUtcDays(TODAY, n)

function entry(index: number, startDay: number, endDay: number, excluded = false): WalkEntry {
  return {
    index,
    startDate: day(startDay),
    endDate: day(endDay),
    banner: { excluded_from_projection: excluded } as UserPlannedBanner,
  }
}

function row(freeCarats: number, freeCaratsSpent: number): BannerResources {
  return { ...EMPTY_BANNER_RESOURCES, freeCarats, freeCaratsSpent }
}

/** The line's values at one instant, in drawing order. */
const valuesAt = (points: { t: number; value: number }[], t: number) =>
  points.filter((p) => p.t === t).map((p) => p.value)

describe('buildCaratForecast', () => {
  it('returns null when nothing planned is still to come', () => {
    expect(
      buildCaratForecast({
        projection: fakeProjection,
        walkOrder: [entry(0, -20, -5)],
        resources: [row(0, 0)],
        currentFreeCarats: 1000,
      })
    ).toBeNull()
  })

  it('meets each row at its end date and drops by what the row spends', () => {
    // Start 1,000. Day 10: 2,000 available, spend 1,500, leaving 500.
    // Day 20: 500 + 10 days x 100 = 1,500 available, spend 600, leaving 900.
    const forecast = buildCaratForecast({
      projection: fakeProjection,
      walkOrder: [entry(0, 0, 10), entry(1, 11, 20)],
      resources: [row(2000, 1500), row(1500, 600)],
      currentFreeCarats: 1000,
    })!

    expect(forecast.markers).toEqual([
      { index: 0, t: day(10).getTime(), before: 2000, after: 500, excluded: false, paidBefore: 0, paidAfter: 0, stepUp: false },
      { index: 1, t: day(20).getTime(), before: 1500, after: 900, excluded: false, paidBefore: 0, paidAfter: 0, stepUp: false },
    ])
    // Arrives at the row's own number, then drops: no re-anchoring step,
    // because the line already agrees with the rows.
    expect(valuesAt(forecast.points, day(10).getTime())).toEqual([2000, 500])
    expect(valuesAt(forecast.points, day(20).getTime())).toEqual([1500, 900])
    // Between banners it is the balance plus income.
    expect(valuesAt(forecast.points, endOfUtcDay(day(15)).getTime())).toEqual([1000])
    expect(forecast.points[0]).toMatchObject({ t: TODAY.getTime(), value: 1000 })
  })

  it('runs 30 days past the last banner, and never shorter than 60 days', () => {
    const near = buildCaratForecast({
      projection: fakeProjection,
      walkOrder: [entry(0, 0, 5)],
      resources: [row(1500, 0)],
      currentFreeCarats: 1000,
    })!
    expect(near.end).toBe(day(60).getTime())

    const far = buildCaratForecast({
      projection: fakeProjection,
      walkOrder: [entry(0, 0, 100)],
      resources: [row(11000, 0)],
      currentFreeCarats: 1000,
    })!
    expect(far.end).toBe(day(130).getTime())
  })

  it('draws a row left out of the projection without charging it', () => {
    const forecast = buildCaratForecast({
      projection: fakeProjection,
      walkOrder: [entry(0, 0, 10, true), entry(1, 11, 20)],
      resources: [row(2000, 1500), row(3000, 0)],
      currentFreeCarats: 1000,
    })!
    expect(forecast.markers[0]).toMatchObject({ before: 2000, after: 2000, excluded: true })
    expect(valuesAt(forecast.points, day(20).getTime())).toEqual([3000])
  })

  it('leaves a banner that was over before the balances are from off the chart, spend and all', () => {
    const forecast = buildCaratForecast({
      projection: fakeProjection,
      walkOrder: [entry(0, -20, -5), entry(1, 0, 10)],
      resources: [row(900, 400), row(2000, 0)],
      currentFreeCarats: 1000,
    })!
    expect(forecast.markers.map((m) => m.index)).toEqual([1])
    // Its 400 are already out of the 1,000 held.
    expect(forecast.points[0].value).toBe(1000)
  })

  it("takes an outer banner's pulls off at the inner banner's end, and floats its dot", () => {
    // Banner 0 runs days 0-30 and is charged first (it starts first); banner 1
    // runs days 5-10. The engine measures banner 1 AFTER banner 0's spend of
    // 2,000, so its row says 1,000 + 1,000 - 2,000 = 0. So banner 0's pulls
    // come off at day 10, just before banner 1's dot, which then sits on the
    // line. (A tester's report: this used to dip here and spike at day 30.)
    const forecast = buildCaratForecast({
      projection: fakeProjection,
      walkOrder: [entry(0, 0, 30), entry(1, 5, 10)],
      resources: [row(4000, 2000), row(0, 500)],
      currentFreeCarats: 1000,
    })!
    expect(forecast.markers.map((m) => [m.index, m.before])).toEqual([[1, 0], [0, 4000]])
    // Banner 0's drop, banner 1's dot on the line, banner 1's drop.
    expect(valuesAt(forecast.points, day(10).getTime())).toEqual([2000, 0, 0, -500])
    // At day 30 the line carries straight on (-1,500 + 3,000 of income): no
    // spike up to banner 0's 4,000, and no second drop. That dot floats.
    expect(valuesAt(forecast.points, day(30).getTime())).toEqual([1500])
    expect(forecast.markers[1].chargedEarly).toMatchObject({ t: day(10).getTime(), by: 1 })
    expect(forecast.markers[0].chargedEarly).toBeUndefined()
    // The dashed line's far end: the vertex where banner 0's drop starts,
    // the first of the four at day 10 (2,000, before its 2,000 comes off).
    const top = forecast.points[forecast.markers[1].chargedEarly!.point!]
    expect(top).toMatchObject({ t: day(10).getTime(), value: 2000 })
    expect(forecast.points.findIndex((p) => p.t === day(10).getTime())).toBe(
      forecast.markers[1].chargedEarly!.point
    )
    // And the line is right after the pair: 1,000 + 5,900 - 2,000 - 500. It
    // used to stay 500 too high (the inner banner's spend) until the next dot.
    expect(forecast.points[forecast.points.length - 1].value).toBe(4400)
  })

  it('takes an outer banner off at its own end once the banner inside it is over', () => {
    // Banner 1 sat inside banner 0 and has ended, so it costs nothing and its
    // end is no longer where banner 0's pulls come off. Banner 0 is still
    // running: an ordinary dot on the line, with its own drop.
    const forecast = buildCaratForecast({
      projection: fakeProjection,
      walkOrder: [entry(0, -10, 20), entry(1, -8, -2)],
      resources: [row(3000, 300), row(1000, 100)],
      currentFreeCarats: 1000,
    })!
    expect(forecast.points[0].value).toBe(1000)
    expect(forecast.markers.map((m) => m.index)).toEqual([0])
    expect(forecast.markers[0].chargedEarly).toBeUndefined()
    expect(valuesAt(forecast.points, day(20).getTime())).toEqual([3000, 2700])
  })

  it('widens the sample step on a plan years long, keeping markers exact', () => {
    const forecast = buildCaratForecast({
      projection: fakeProjection,
      walkOrder: [entry(0, 0, 1500)],
      resources: [row(151000, 1000)],
      currentFreeCarats: 1000,
    })!
    // Samples, plus the start and the marker's pair of points.
    expect(forecast.points.length).toBeLessThanOrEqual(FORECAST_MAX_SAMPLES + 3)
    expect(valuesAt(forecast.points, day(1500).getTime())).toEqual([151000, 150000])
  })
})

// ── Against the real engine ──────────────────────────────────────────────────
// The point of the module: on an ordinary plan the line arrives at every row's
// number by itself, with no re-anchoring step anywhere.

function daysFromNow(n: number, time = 'T21:59:59Z'): string {
  const d = new Date()
  d.setUTCDate(d.getUTCDate() + n)
  return `${d.toISOString().split('T')[0]}${time}`
}

function timeline(id: number, startDay: number, endDay: number): BannerTimeline {
  return {
    id,
    name: `Timeline ${id}`,
    banner_category: 'standard',
    start_date: daysFromNow(startDay, 'T22:00:00Z'),
    end_date: daysFromNow(endDay),
    is_predicted: false,
    jp_start_date: null,
    jp_end_date: null,
    global_start_date: daysFromNow(startDay, 'T22:00:00Z'),
    global_end_date: daysFromNow(endDay),
    schedule_offset_days: 0,
    applied_offset_days: 0,
    image: '',
  }
}

function umaBanner(id: number, startDay: number, endDay: number, pulls: number): UserPlannedBanner {
  return {
    id,
    number_of_pulls: pulls,
    reserved_copies: 0,
    banner_uma: {
      id,
      name: `Uma Banner ${id}`,
      admin_comments: '',
      umas: [],
      free_pulls: 0,
      is_recommended: false,
      banner_timeline: timeline(id, startDay, endDay),
    },
  }
}

function stepUpBanner(id: number, startDay: number, endDay: number, steps: number): UserPlannedBanner {
  return {
    id,
    // number_of_pulls carries steps on a step-up row.
    number_of_pulls: steps,
    reserved_copies: 0,
    banner_step_up: {
      id,
      banner_timeline: timeline(id, startDay, endDay),
      anniversary_event: 1,
      name: `Step-Up ${id}`,
      card_type: 'uma',
      banner_count: 3,
      max_steps: 15,
      jp_cutoff_date: '2026-01-30',
      image: null,
      admin_comments: '',
      order: 0,
    },
  }
}

describe('buildCaratForecast with background daily pulls', () => {
  // Two rows, and a background banner the engine charged BEFORE both of them
  // (it started first), so both rows' paid numbers already have its 300 off.
  // The engine dates it at the first row's end, day 10.
  const paidRow = (freeCarats: number, paidCarats: number): BannerResources => ({
    ...EMPTY_BANNER_RESOURCES,
    freeCarats,
    paidCarats,
  })
  const build = (at: Date) =>
    buildCaratForecast({
      projection: fakeProjection,
      walkOrder: [entry(0, 0, 10), entry(1, 11, 20)],
      resources: [paidRow(1000, 700), paidRow(2000, 700)],
      currentFreeCarats: 0,
      currentPaidCarats: 1000,
      backgroundSpends: [{ at, paidCarats: 300 }],
    })!

  it('drops the paid layer at the spend, once, with no correction at the rows', () => {
    const forecast = build(day(10))
    const paidAt = (t: number) => forecast.points.filter((p) => p.t === t).map((p) => p.paid)
    expect(paidAt(endOfUtcDay(day(5)).getTime())).toEqual([1000])
    // Arrival, the drop, then the row's dot meeting it: no re-anchor step.
    expect(paidAt(day(10).getTime())).toEqual([1000, 700, 700])
    // Not taken off a second time later on.
    expect(forecast.points[forecast.points.length - 1].paid).toBe(700)
  })

  it("takes a spend that is already due off the starting balance", () => {
    const forecast = build(day(-1))
    expect(forecast.points[0].paid).toBe(700)
    expect(forecast.points[forecast.points.length - 1].paid).toBe(700)
  })
})

/** Stats and ranks for the real-engine cases: 5,000 carats and rank income. */
function realEngineParams() {
  const userStatsData = {
    current_carat: 5000,
    current_paid_carat: 0,
    uma_ticket: 0,
    support_ticket: 0,
    uma_selector_ticket: 0,
    support_selector_ticket: 0,
    include_purchases_in_projection: false,
    webstore_bonus: false,
    daily_carat: true,
    training_pass: true,
    misc_earnings: true,
    monthly_shop_tickets: false,
    spend_tickets_on_banners: true,
    discounted_paid_pulls: false,
    full_price_paid_pulls: false,
    club_rank: 1,
    team_trials_rank: 1,
    champions_meeting_rank: 1,
    league_of_heroes_rank: 1,
    ssr_crystals: 0,
    sr_crystals: 0,
    ssr_shards: 0,
    sr_shards: 0,
  } as UserStats
  return {
    userStatsData,
    clubRankData: [{ id: 1, name: 'A', income_amount: 3000 }] as ClubRank[],
    teamTrialsRankData: [{ id: 1, name: 'A', income_amount: 500 }] as TeamTrialsRank[],
    championsMeetingRankData: [] as ChampionsMeetingRank[],
    leagueOfHeroesRankData: [] as LeagueOfHeroesRank[],
    anniversaryEventData: [],
    userPlannedPurchaseData: [],
    incomeLedger: [],
    careerPeriods: [],
    constants: DEFAULT_CONSTANTS,
  }
}

describe('buildCaratForecast with the real engine', () => {
  it("holds everything paid on a date in that date's number", () => {
    // Rewards are paid at 15:00 and 22:00 UTC. The line used to stand on the
    // midnight BEFORE them, so both read as the next day's.
    const now = new Date('2027-01-05T09:00:00Z')
    const reward = (date: string, carats: number) =>
      ({ date, kind: 'event', source_id: carats, name: `Event ${carats}`, carats, uma_tickets: 0, support_tickets: 0, ssr_shards: 0, ssr_crystals: 0, sr_shards: 0, sr_crystals: 0 }) as IncomeLedgerRow
    const projection = createIncomeProjection({
      ...realEngineParams(),
      incomeLedger: [reward('2027-01-12T15:00:00Z', 150), reward('2027-01-12T22:00:00Z', 1000)],
      now,
    })
    const banner = { banner: umaBanner(1, 0, 9, 0), index: 0, startDate: now, endDate: new Date('2027-01-20T21:59:59Z') }
    const { points } = buildCaratForecast({
      projection,
      walkOrder: [banner],
      resources: [row(5000 + projection.incomeTo(banner.endDate).freeCarats, 0)],
      currentFreeCarats: 5000,
    })!
    const on = (date: string) => points.find((p) => p.t === new Date(`${date}T23:59:59.999Z`).getTime())!.value
    // Jan 12 is a Tuesday: the two rewards, the login carats and the pack's 50.
    const login = projection.incomeBreakdownTo(new Date('2027-01-12T23:59:59.999Z')).parts[0].freeCarats
      - projection.incomeBreakdownTo(new Date('2027-01-11T23:59:59.999Z')).parts[0].freeCarats
    expect(on('2027-01-12') - on('2027-01-11')).toBe(150 + 1000 + login + 50)
    // And the day after holds none of them.
    expect(on('2027-01-13') - on('2027-01-12')).toBeLessThan(200)
  })

  it('meets every row without a correction step', () => {
    const params = realEngineParams()
    const banners = [
      umaBanner(1, 0, 9, 50),
      umaBanner(2, 10, 19, 30),
      umaBanner(3, 20, 40, 100),
    ]
    const { result } = renderHook(() =>
      useBannerResources({ ...params, userPlannedBannerData: banners })
    )

    const forecast = buildCaratForecast({
      projection: createIncomeProjection(params),
      walkOrder: projectionWalkOrder(banners),
      resources: result.current,
      currentFreeCarats: 5000,
    })!

    for (const marker of forecast.markers) {
      const row = result.current[marker.index]
      expect(marker.before).toBe(row.freeCarats)
      expect(marker.after).toBe(row.freeCarats - row.freeCaratsSpent)
      // Arrival, then the drop: two values, never the three a re-anchor adds.
      expect(valuesAt(forecast.points, marker.t)).toEqual([
        row.freeCarats,
        row.freeCarats - row.freeCaratsSpent,
      ])
    }
    // The pulls really did spend something, or this test proves nothing.
    expect(result.current.every((r) => r.freeCaratsSpent > 0)).toBe(true)
  })

  it('meets every row on the way down as well, with careers that cost more than they win', () => {
    const base = realEngineParams()
    const params = {
      ...base,
      userStatsData: { ...base.userStatsData, careers_enabled: true, careers_per_day: 20, races_per_career: 0, rerolls_per_day: 20 } as UserStats,
    }
    const banners = [umaBanner(1, 0, 9, 0), umaBanner(2, 10, 19, 0), umaBanner(3, 20, 40, 0)]
    const { result } = renderHook(() => useBannerResources({ ...params, userPlannedBannerData: banners }))
    const { markers } = buildCaratForecast({
      projection: createIncomeProjection(params),
      walkOrder: projectionWalkOrder(banners),
      resources: result.current,
      currentFreeCarats: 5000,
    })!
    expect(markers.map((marker) => marker.before)).toEqual(result.current.map((row) => row.freeCarats))
    expect(markers[2].before).toBeLessThan(markers[0].before)
  })

  it('meets the inner row of a nested pair and is right after the pair', () => {
    const banners = [umaBanner(1, 0, 30, 100), umaBanner(2, 5, 10, 50), umaBanner(3, 31, 40, 0)]
    const params = realEngineParams()
    const { result } = renderHook(() =>
      useBannerResources({ ...params, userPlannedBannerData: banners })
    )
    const projection = createIncomeProjection(params)
    const forecast = buildCaratForecast({
      projection,
      walkOrder: projectionWalkOrder(banners),
      resources: result.current,
      currentFreeCarats: 5000,
    })!

    const [inner, outer, after] = forecast.markers
    expect([inner.index, outer.index, after.index]).toEqual([1, 0, 2])
    // Every dot carries its row's numbers.
    for (const marker of forecast.markers) {
      expect(marker.before).toBe(result.current[marker.index].freeCarats)
    }
    // The inner dot sits on the line: the outer banner's drop came first, so
    // its instant reads outer drop, inner dot, inner drop.
    const innerRow = result.current[1]
    expect(valuesAt(forecast.points, inner.t).slice(-2)).toEqual([
      innerRow.freeCarats,
      innerRow.freeCarats - innerRow.freeCaratsSpent,
    ])
    expect(outer.chargedEarly).toMatchObject({ t: inner.t, by: 1 })
    // The dashed line starts at the top of the outer drop: the inner row's
    // number plus the outer row's spend.
    expect(forecast.points[outer.chargedEarly!.point!].value).toBe(
      innerRow.freeCarats + result.current[0].freeCaratsSpent
    )
    // The next banner's dot needs no correction step: the line arrived right.
    const next = result.current[2]
    expect(valuesAt(forecast.points, after.t)).toEqual([next.freeCarats])
  })
})

describe('pull costs an editor changed', () => {
  it('reach the rows as well as the chart', () => {
    const constants = { ...DEFAULT_CONSTANTS, pull_cost_carats: 170, discounted_pull_cost_carats: 60 }
    const base = realEngineParams()
    const params = {
      ...base,
      constants,
      userStatsData: {
        ...base.userStatsData, current_paid_carat: 1020, daily_carat: false, training_pass: false, full_price_paid_pulls: true,
      } as UserStats,
    }
    const banners = [umaBanner(1, 0, 9, 20), umaBanner(2, 10, 19, 0)]
    const project = (stats: Partial<UserStats> = {}) =>
      renderHook(() => useBannerResources({
        ...params, userPlannedBannerData: banners, userStatsData: { ...params.userStatsData, ...stats },
      })).result.current
    const rows = project()
    const forecast = buildCaratForecast({
      projection: createIncomeProjection(params),
      walkOrder: projectionWalkOrder(banners),
      resources: rows,
      currentFreeCarats: 5000,
      currentPaidCarats: 1020,
    })!
    const series = buildPullSeries(forecast, buildPullBars(forecast.markers, rows, banners), banners, {
      pullCost: constants.pull_cost_carats, fullPricePaidPulls: true, spendTickets: true,
    })

    expect(rows[0].freeCaratsSpent).toBe(20 * 170)
    // With no tickets on hand, the uma line at a dot is the row's number and the
    // support line is the chart's own count of the same carats. (1,020 paid carats
    // are six whole pulls: a row pools the two remainders, the chart doesn't.)
    const dots = series.filter((point) => point.bar)
    expect(dots).toHaveLength(2)
    for (const dot of dots) expect(dot.uma).toBe(dot.support)

    // The daily pull: the first banner's ten days take ten, at 60 paid carats each.
    expect(rows[1].paidCarats - project({ discounted_paid_pulls: true })[1].paidCarats).toBe(10 * 60)
  })
})

// ── The pulls view and the skip dots ─────────────────────────────────────────

describe('buildPullBars', () => {
  it("takes the row's max pulls without the banner's free pulls, and leaves step-ups out", () => {
    const uma = { banner_uma: { banner_timeline: {} } } as unknown as UserPlannedBanner
    const stepUp = { banner_step_up: { banner_timeline: {} } } as unknown as UserPlannedBanner
    const markers = [
      { index: 0, t: day(10).getTime(), before: 0, after: 0, excluded: false, paidBefore: 0, paidAfter: 0, stepUp: false },
      { index: 1, t: day(20).getTime(), before: 0, after: 0, excluded: false, paidBefore: 0, paidAfter: 0, stepUp: false },
    ]
    const resources = [
      {
        ...EMPTY_BANNER_RESOURCES,
        maxPossiblePulls: 260,
        maxPullBreakdown: { freePulls: 50, tickets: 10, paidPulls: 20, freeCaratPulls: 180 },
      },
      { ...EMPTY_BANNER_RESOURCES, maxPossibleSteps: 5 },
    ]
    const bars = buildPullBars(markers, resources, [uma, stepUp])
    expect(bars).toHaveLength(1)
    expect(bars[0].pulls).toBe(210)
    expect(bars[0].marker.index).toBe(0)
  })
})

describe('forecastValueAt / buildSkipMarkers', () => {
  const points = [
    { t: 0, value: 100 },
    { t: 10, value: 200 },
    { t: 10, value: 50 },
    { t: 20, value: 150 },
  ]

  it('reads the line between vertices, and the last vertex at a drop', () => {
    expect(forecastValueAt(points, 5)).toBe(150)
    expect(forecastValueAt(points, 10)).toBe(50)
    expect(forecastValueAt(points, 15)).toBe(100)
    expect(forecastValueAt(points, 30)).toBe(150)
  })

  it('places a skipped event on the line, and drops one outside the chart', () => {
    const forecast = { start: 0, end: 20, points, markers: [] } as unknown as CaratForecast
    const row = (date: number, name: string) => ({
      date: new Date(date).toISOString(),
      kind: 'champions_meeting' as const,
      source_id: 1,
      name,
    })
    const skips = buildSkipMarkers(forecast, [row(5, 'Cup A'), row(25, 'Cup B')] as never)
    expect(skips).toEqual([{ t: 5, value: 150, name: 'Cup A', kind: 'champions_meeting' }])
  })
})

describe('buildPullSeries', () => {
  const marker = { index: 0, t: 10, before: 3000, after: 0, excluded: false, paidBefore: 0, paidAfter: 0, stepUp: false }
  const forecast = {
    start: 0,
    end: 20,
    markers: [marker],
    points: [
      { t: 0, value: 1500, paid: 450, umaTickets: 4, supportTickets: 7 },
      { t: 10, value: 3000, paid: 0, umaTickets: 0, supportTickets: 2, marker: 0 },
      { t: 20, value: -300, paid: 0, umaTickets: 0, supportTickets: 2 },
    ],
  } as unknown as CaratForecast
  const uma = { banner_uma: { banner_timeline: {} } } as unknown as UserPlannedBanner
  const bar = {
    marker,
    pulls: 33,
    breakdown: { freePulls: 0, tickets: 0, paidPulls: 0, freeCaratPulls: 20 },
  }
  const settings = { pullCost: 150, fullPricePaidPulls: true, spendTickets: true }

  it('counts carats at 150 a pull plus each line\'s own tickets', () => {
    const [first] = buildPullSeries(forecast, [], [uma], settings)
    // 1,500 free (10) + 450 paid (3) + its tickets.
    expect(first).toMatchObject({ uma: 17, support: 20 })
  })

  it('follows the settings: no paid carats, no tickets', () => {
    const [first] = buildPullSeries(forecast, [], [uma], {
      ...settings,
      fullPricePaidPulls: false,
      spendTickets: false,
    })
    expect(first).toMatchObject({ uma: 10, support: 10 })
  })

  it("puts the row's number on its own line at the dot, and never goes below zero", () => {
    const series = buildPullSeries(forecast, [bar], [uma], settings)
    // The uma banner's dot: the row's 33 on the uma line; support stays daily.
    expect(series[1]).toMatchObject({ uma: 33, support: 22, kind: 'uma' })
    expect(series[1].bar).toBe(bar)
    // A carat debt is no pulls, not negative ones.
    expect(series[2]).toMatchObject({ uma: 0, support: 2 })
  })

  it('floats the number of a banner charged early, leaving both lines alone', () => {
    const early = { ...marker, chargedEarly: { t: 5, by: 1 } }
    const series = buildPullSeries(
      { ...forecast, markers: [early] },
      [{ ...bar, marker: early }],
      [uma],
      settings
    )
    // 3,000 free is 20 pulls on the line; the row's 33 floats above it.
    expect(series[1]).toMatchObject({ uma: 20, support: 22, floatPulls: 33, kind: 'uma' })
  })
})

describe('the paid layer against the real engine', () => {
  it("drops the paid balance at a step-up, leaving free carats alone, and matches the row", () => {
    const userStatsData = {
      current_carat: 5000,
      current_paid_carat: 12000,
      uma_ticket: 0,
      support_ticket: 0,
      uma_selector_ticket: 0,
      support_selector_ticket: 0,
      include_purchases_in_projection: false,
      webstore_bonus: false,
      daily_carat: false,
      training_pass: false,
      misc_earnings: false,
      monthly_shop_tickets: false,
      spend_tickets_on_banners: true,
      discounted_paid_pulls: false,
      full_price_paid_pulls: false,
      club_rank: 1,
      team_trials_rank: 1,
      champions_meeting_rank: 1,
      league_of_heroes_rank: 1,
      ssr_crystals: 0,
      sr_crystals: 0,
      ssr_shards: 0,
      sr_shards: 0,
    } as UserStats
    const params = {
      userStatsData,
      clubRankData: [{ id: 1, name: 'A', income_amount: 0 }] as ClubRank[],
      teamTrialsRankData: [{ id: 1, name: 'A', income_amount: 0 }] as TeamTrialsRank[],
      championsMeetingRankData: [] as ChampionsMeetingRank[],
      leagueOfHeroesRankData: [] as LeagueOfHeroesRank[],
      anniversaryEventData: [],
      userPlannedPurchaseData: [],
      incomeLedger: [],
      careerPeriods: [],
      constants: DEFAULT_CONSTANTS,
    }
    const banners = [stepUpBanner(1, 0, 20, 5)]
    const { result } = renderHook(() =>
      useBannerResources({ ...params, userPlannedBannerData: banners })
    )
    const row = result.current[0]
    expect(row.paidCaratsSpent).toBeGreaterThan(0)
    expect(row.freeCaratsSpent).toBe(0)

    const forecast = buildCaratForecast({
      projection: createIncomeProjection(params),
      walkOrder: projectionWalkOrder(banners),
      resources: result.current,
      currentFreeCarats: 5000,
      currentPaidCarats: 12000,
    })!
    const [marker] = forecast.markers
    expect(marker).toMatchObject({
      stepUp: true,
      before: row.freeCarats,
      after: row.freeCarats,
      paidBefore: row.paidCarats,
      paidAfter: row.paidCarats - row.paidCaratsSpent,
    })
    // After the step-up the paid balance is what the row leaves.
    const last = forecast.points[forecast.points.length - 1]
    expect(last.paid).toBe(row.paidCarats - row.paidCaratsSpent)
  })
})
