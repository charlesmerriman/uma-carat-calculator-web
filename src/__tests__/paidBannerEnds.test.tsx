/**
 * Paid banners that stay open after the ordinary banner they opened with. The API
 * sends each one's own end, and these hold the planner to it: what a row is
 * counted to, the order rows are charged in, and what the menu offers.
 *
 * Income here is the Daily Carat Pack alone: 500 paid carats, 30 days from now
 * and every 30 days after.
 */
import { describe, expect, it } from 'vitest'
import { DEFAULT_CONSTANTS } from '../constants/gameConstants'
import { projectBannerResources } from '../hooks/useBannerResources'
import { DEFAULT_GUEST_STATS } from '../services/guestMigration'
import type { BannerStepUp, BannerTimeline, BannerUma, UserPlannedBanner } from '../types'
import { comparePlannedBanners, isSelectableBanner, plannedCountDate } from '../utils/bannerHelpers'

const day = (n: number, time: string): string => {
  const d = new Date()
  d.setUTCDate(d.getUTCDate() + n)
  return `${d.toISOString().split('T')[0]}T${time}Z`
}

/** One window id throughout, so nothing here can pass by looking the end up by it. */
const open = (from: number, to: number, id = 7) =>
  ({ id, name: 'Window', start_date: day(from, '22:00:00'), end_date: day(to, '21:59:59') }) as BannerTimeline

const paidRow = (kind: BannerStepUp['kind'], from: number, to: number, count = 0): UserPlannedBanner => ({
  id: 1, number_of_pulls: count, reserved_copies: 0,
  banner_step_up: {
    id: 1, kind, name: 'Paid', card_type: 'support', banner_count: 1, max_steps: 170, order: 0,
    anniversary_event: null, jp_cutoff_date: null, image: null, admin_comments: '',
    own_end: true, banner_timeline: open(from, to),
  },
}) as unknown as UserPlannedBanner

const umaBanner = (from: number, to: number, id = 7) =>
  ({ id, name: 'Uma', free_pulls: 0, umas: [], banner_timeline: open(from, to, id) }) as unknown as BannerUma
const umaRow = (from: number, to: number, id = 7): UserPlannedBanner =>
  ({ id: 2, number_of_pulls: 0, reserved_copies: 0, banner_uma: umaBanner(from, to, id) }) as unknown as UserPlannedBanner

const project = (rows: UserPlannedBanner[]) =>
  projectBannerResources({
    userStatsData: { ...DEFAULT_GUEST_STATS, daily_carat: true, current_paid_carat: 4_000 },
    clubRankData: [], teamTrialsRankData: [], championsMeetingRankData: [], leagueOfHeroesRankData: [],
    userPlannedBannerData: rows, anniversaryEventData: [], userPlannedPurchaseData: [], incomeLedger: [],
    careerPeriods: [], constants: DEFAULT_CONSTANTS,
  }).rows

const paidCarats = (row: UserPlannedBanner) => project([row])[0].paidCarats

describe('a paid banner with an end of its own', () => {
  it('counts a 46 day stamp to day 30, and a scout too', () => {
    for (const kind of ['stamp', 'scout'] as const) {
      const long = paidRow(kind, 5, 51)
      expect(plannedCountDate(long)?.toISOString().slice(0, 10)).toBe(day(35, '').slice(0, 10))
      // One pack renewal. The second, on day 60, is past the limit however long it runs.
      expect([paidCarats(paidRow(kind, 5, 14)), paidCarats(long), paidCarats(paidRow(kind, 5, 65))]).toEqual([4_000, 4_500, 4_500])
    }
  })

  it('counts a 29 day stamp to its end', () => {
    const stamp = paidRow('stamp', 5, 34)
    expect(plannedCountDate(stamp)).toBeNull()
    expect(paidCarats(stamp)).toBe(4_500)
  })

  it('counts a step-up to its own end, with no limit', () => {
    expect(plannedCountDate(paidRow('step_up', 5, 65))).toBeNull()
    expect([14, 34, 65].map((end) => paidCarats(paidRow('step_up', 5, end)))).toEqual([4_000, 4_500, 5_000])
  })

  it('is charged when it opens, before a banner that opens later and ends sooner', () => {
    const rows = [umaRow(20, 28, 8), paidRow('stamp', 5, 51, 10)].sort(comparePlannedBanners)
    expect(rows.map((row) => row.id)).toEqual([1, 2])
    const [stamp, uma] = project(rows)
    expect(stamp.paidCaratsSpent).toBe(1_500)
    // Counted on day 28, two days before the pack renews, with the stamp's 1,500 gone.
    expect(uma.paidCarats).toBe(2_500)
  })

  it('stays in the banner menu after its window ends', () => {
    const now = new Date()
    expect(isSelectableBanner(umaBanner(-20, -5), now)).toBe(false)
    expect(isSelectableBanner(paidRow('stamp', -20, 25).banner_step_up!, now)).toBe(true)
  })
})
