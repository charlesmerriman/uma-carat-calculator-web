import { describe, it, expect } from 'vitest'
import { renderHook } from '@testing-library/react'
import { projectBannerResources, useBannerResources } from '../hooks/useBannerResources'
import { PULL_COST_CARATS, DEFAULT_CONSTANTS } from '../constants/gameConstants'
import type {
  UserStats,
  ClubRank,
  TeamTrialsRank,
  ChampionsMeetingRank,
  LeagueOfHeroesRank,
  UserPlannedBanner,
  BannerTimeline,
  Uma,
  AnniversaryEvent,
  UserPlannedPurchase,
  CareerPeriod,
  IncomeLedgerRow,
  BannerUma,
  BannerSupport,
} from '../types'

// ── Fixtures ──────────────────────────────────────────────────────────────────

/** ISO instant N days from now, at the 21:59:59 banners actually end at. */
function daysFromNow(n: number, time = 'T21:59:59Z'): string {
  const d = new Date()
  d.setUTCDate(d.getUTCDate() + n)
  return `${d.toISOString().split('T')[0]}${time}`
}

const zeroStats: UserStats = {
  current_carat: 0,
  current_paid_carat: 0,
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
  full_price_paid_pulls: true,
  club_rank: 1,
  team_trials_rank: 1,
  champions_meeting_rank: 1,
  league_of_heroes_rank: 1,
  ssr_crystals: 0,
  sr_crystals: 0,
  ssr_shards: 0,
  sr_shards: 0,
}

const zeroRankRewards = {
  uma_ticket_amount: 0,
  support_ticket_amount: 0,
  ssr_shard_amount: 0,
  sr_shard_amount: 0,
}
const noIncome = {
  clubRankData: [{ id: 1, name: 'None', income_amount: 0 }] as ClubRank[],
  teamTrialsRankData: [{ id: 1, name: 'None', income_amount: 0 }] as TeamTrialsRank[],
  championsMeetingRankData: [
    { id: 1, name: 'None', income_amount: 0, ...zeroRankRewards },
  ] as ChampionsMeetingRank[],
  leagueOfHeroesRankData: [
    { id: 1, name: 'None', income_amount: 0, ...zeroRankRewards },
  ] as LeagueOfHeroesRank[],
  anniversaryEventData: [] as AnniversaryEvent[],
  userPlannedPurchaseData: [] as UserPlannedPurchase[],
  incomeLedger: [] as IncomeLedgerRow[],
  careerPeriods: [] as CareerPeriod[],
  constants: DEFAULT_CONSTANTS,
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

function umaBanner(
  id: number,
  startDay: number,
  endDay: number,
  pulls = 0
): UserPlannedBanner {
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

function featuredUma(id: number, name: string): Uma {
  return {
    id,
    name,
    image: '',
    admin_comments: '',
    recommendation: '',
    purpose: '',
    first_jp_date: '2020-01-01T00:00:00Z',
    is_time_limited: false,
    is_three_star: true,
  }
}

function stepUpBanner(
  id: number,
  startDay: number,
  endDay: number,
  steps = 0,
  bannerCount = 3
): UserPlannedBanner {
  return {
    id,
    // number_of_pulls carries steps on a step-up row — read via plannedSteps().
    number_of_pulls: steps,
    reserved_copies: 0,
    banner_step_up: {
      id,
      banner_timeline: timeline(id, startDay, endDay),
      anniversary_event: 1,
      name: `Step-Up ${id}`,
      card_type: 'uma',
      banner_count: bannerCount,
      max_steps: bannerCount * 5,
      jp_cutoff_date: '2026-01-30',
      image: null,
      admin_comments: '',
      order: 0,
    },
  }
}

function render(banners: UserPlannedBanner[], stats: Partial<UserStats> = {}, extra = {}) {
  return renderHook(() =>
    useBannerResources({
      userStatsData: { ...zeroStats, ...stats },
      ...noIncome,
      ...extra,
      userPlannedBannerData: banners,
    })
  ).result.current
}

// ── Tests ─────────────────────────────────────────────────────────────────────

describe('income is a pure function of the end date', () => {
  // This is the invariant that replaces "banner count invariance" from the
  // walk-based engine. It is strictly stronger: rather than proving that
  // chained windows tile, income simply cannot depend on anything but the end
  // date, because nothing about the rest of the plan reaches the calculation.

  it('does not change when other banners are added before it', () => {
    const target = umaBanner(1, 10, 30)
    const alone = render([target])
    const crowded = render([
      umaBanner(2, 1, 5),
      umaBanner(3, 6, 9),
      target,
      umaBanner(4, 11, 20),
    ])
    // No banner spends anything (0 pulls), so the target's estimate must be
    // identical no matter how the timeline is sliced around it.
    expect(crowded[2].freeCarats).toBe(alone[0].freeCarats)
  })

  it('gives two banners sharing an end date the same income', () => {
    const [a, b] = render([umaBanner(1, 1, 20), umaBanner(2, 15, 20)])
    expect(a.freeCarats).toBe(b.freeCarats)
  })

  it('gives a nested banner its own end date\'s income, not the outer one\'s', () => {
    // Banner 2 opens later but closes sooner. Under the old walk this was the
    // case that produced a backwards window and reported the previous banner's
    // balance instead.
    const [outer, nested] = render([umaBanner(1, 1, 60), umaBanner(2, 10, 20)])
    expect(nested.freeCarats).toBeLessThan(outer.freeCarats)
  })

  it('grows monotonically with the end date', () => {
    const results = render([umaBanner(1, 1, 10), umaBanner(2, 2, 40), umaBanner(3, 3, 90)])
    expect(results[0].freeCarats).toBeLessThan(results[1].freeCarats)
    expect(results[1].freeCarats).toBeLessThan(results[2].freeCarats)
  })
})

describe('spend attribution', () => {
  it('charges a later banner for what an earlier one committed', () => {
    const withoutSpend = render([umaBanner(1, 1, 10, 0), umaBanner(2, 20, 30, 0)])
    const withSpend = render([umaBanner(1, 1, 10, 10), umaBanner(2, 20, 30, 0)])
    expect(withoutSpend[1].freeCarats - withSpend[1].freeCarats).toBe(
      10 * PULL_COST_CARATS
    )
  })

  it('carries held-back tickets past a banner when ticket spending is off', () => {
    const plan = [umaBanner(1, 1, 10, 10), umaBanner(2, 20, 30, 0)]
    const spending = render(plan, { uma_ticket: 6 })
    const holding = render(plan, { uma_ticket: 6, spend_tickets_on_banners: false })
    // On: banner 1 uses the 6 tickets, so banner 2 starts with none.
    expect(spending[1].umaTickets).toBe(0)
    // Off: all 6 reach banner 2, and the 6 pulls they would have paid for
    // were charged to carats instead.
    expect(holding[1].umaTickets).toBe(6)
    expect(spending[1].freeCarats - holding[1].freeCarats).toBe(6 * PULL_COST_CARATS)
  })

  it('does not charge a banner for pulls committed after it', () => {
    const baseline = render([umaBanner(1, 1, 10, 0), umaBanner(2, 20, 30, 0)])
    const laterSpend = render([umaBanner(1, 1, 10, 0), umaBanner(2, 20, 30, 50)])
    expect(laterSpend[0].freeCarats).toBe(baseline[0].freeCarats)
  })

  it('orders spend by START date, so a nested banner pays after the one it sits inside', () => {
    // The outer banner opens first, so it spends first even though it closes
    // last — the sheet's AH44 ordering.
    const results = render([umaBanner(1, 1, 60, 5), umaBanner(2, 10, 20, 5)])
    const [outer, nested] = results
    // The nested banner's balance is already net of the outer banner's spend.
    const nestedAlone = render([umaBanner(2, 10, 20, 5)])
    expect(nested.freeCarats).toBe(nestedAlone[0].freeCarats - 5 * PULL_COST_CARATS)
    expect(outer.freeCarats).toBeGreaterThan(0)
  })

  it('cascades an unaffordable plan forward as a negative balance', () => {
    // Overplanning is reported, not clamped: the shortfall becomes a carat debt
    // on the free balance, which is what the row's red state reads. The banner
    // that overspends still shows its own pre-spend balance; the debt lands on
    // everything after it.
    const results = render([umaBanner(1, 1, 10, 1000), umaBanner(2, 20, 30, 0)])
    expect(results[0].freeCarats).toBeGreaterThanOrEqual(0)
    expect(results[1].freeCarats).toBeLessThan(0)
  })

  it('floors paid carats at zero while free carats absorb the debt', () => {
    const results = render([umaBanner(1, 1, 10, 1000), umaBanner(2, 20, 30, 0)], {
      current_paid_carat: 100,
      discounted_paid_pulls: true,
    })
    expect(results[1].paidCarats).toBeGreaterThanOrEqual(0)
    expect(results[1].freeCarats).toBeLessThan(0)
  })
})

describe('row options', () => {
  it('a row left out of the projection spends nothing, but still shows its own numbers', () => {
    const counted = [umaBanner(1, 1, 10, 10), umaBanner(2, 20, 30, 0)]
    const leftOut = [
      { ...umaBanner(1, 1, 10, 10), excluded_from_projection: true },
      umaBanner(2, 20, 30, 0),
    ]
    const baseline = render([umaBanner(1, 1, 10, 0), umaBanner(2, 20, 30, 0)])
    const withSpend = render(counted)
    const withoutSpend = render(leftOut)
    // The later banner sees the balance as if the first were not planned.
    expect(withoutSpend[1].freeCarats).toBe(baseline[1].freeCarats)
    expect(withSpend[1].freeCarats).toBeLessThan(withoutSpend[1].freeCarats)
    // The left-out row itself still reports what it would have.
    expect(withoutSpend[0].maxPossiblePulls).toBe(withSpend[0].maxPossiblePulls)
  })

  it('a row ticket number wins over the global switch, in both directions', () => {
    const plan = (limit: number | null) => [
      { ...umaBanner(1, 1, 10, 10), tickets_to_use: limit },
      umaBanner(2, 20, 30, 0),
    ]
    // Switch OFF, row says 4: the row spends 4 of the 6.
    const off = render(plan(4), { uma_ticket: 6, spend_tickets_on_banners: false })
    expect(off[0].ticketsSpent).toBe(4)
    expect(off[1].umaTickets).toBe(2)
    // Switch ON, row says 0: the row holds every ticket back.
    const zero = render(plan(0), { uma_ticket: 6 })
    expect(zero[0].ticketsSpent).toBe(0)
    expect(zero[1].umaTickets).toBe(6)
    // Automatic: as many as the pulls need.
    const auto = render(plan(null), { uma_ticket: 6 })
    expect(auto[0].ticketsSpent).toBe(6)
  })

  it("a row's paid-carat choice replaces both global paid toggles", () => {
    const row = (use: 'none' | 'all' | null) => [
      { ...umaBanner(1, 1, 10, 10), paid_carat_use: use },
      umaBanner(2, 20, 30, 0),
    ]
    const stats = { current_paid_carat: 1500, discounted_paid_pulls: true, full_price_paid_pulls: true }
    // 'none': the 10 pulls go on free carats (a debt here), paid untouched.
    const none = render(row('none'), stats)
    expect(none[1].paidCarats).toBe(none[0].paidCarats)
    // Following the globals spends paid carats.
    const globals = render(row(null), stats)
    expect(globals[1].paidCarats).toBeLessThan(globals[0].paidCarats)
  })
})

describe('ledger rewards', () => {
  const ledgerRow = (overrides: Partial<IncomeLedgerRow>): IncomeLedgerRow => ({
    date: daysFromNow(5, 'T22:00:00Z'),
    kind: 'event',
    source_id: 1,
    name: 'Event',
    is_predicted: false,
    event_number: null,
    carats: 0,
    uma_tickets: 0,
    support_tickets: 0,
    ssr_shards: 0,
    ssr_crystals: 0,
    sr_shards: 0,
    sr_crystals: 0,
    ...overrides,
  })

  it('credits event carats and tickets that land before the end date', () => {
    const baseline = render([umaBanner(1, 1, 30)])
    const withEvent = render([umaBanner(1, 1, 30)], {}, {
      incomeLedger: [ledgerRow({ carats: 1200, uma_tickets: 3 })],
    })
    expect(withEvent[0].freeCarats - baseline[0].freeCarats).toBe(1200)
    expect(withEvent[0].umaTickets).toBe(3)
  })

  it('excludes an event landing after the end date', () => {
    const baseline = render([umaBanner(1, 1, 10)])
    const withEvent = render([umaBanner(1, 1, 10)], {}, {
      incomeLedger: [ledgerRow({ date: daysFromNow(50, 'T22:00:00Z'), carats: 1200 })],
    })
    expect(withEvent[0].freeCarats).toBe(baseline[0].freeCarats)
  })

  it('scales race events by the user\'s rank', () => {
    const rankedIncome = {
      ...noIncome,
      championsMeetingRankData: [
        { id: 1, name: 'Ranked', income_amount: 1250, ...zeroRankRewards, uma_ticket_amount: 2 },
      ] as ChampionsMeetingRank[],
      incomeLedger: [
        ledgerRow({ kind: 'champions_meeting', date: daysFromNow(5, 'T00:00:00Z') }),
      ],
    }
    const baseline = render([umaBanner(1, 1, 30)])
    const withRace = render([umaBanner(1, 1, 30)], {}, rankedIncome)
    expect(withRace[0].freeCarats - baseline[0].freeCarats).toBe(1250)
    expect(withRace[0].umaTickets).toBe(2)
  })

  it("pays each League of Heroes at its own number's reward", () => {
    // The rows' side of the per-event rewards (raceRewardAmount): the team's
    // Platinum 3 pays 2250 at #1, its own 2950 for #2-5, 3400 from #6. The
    // tiles have the matching test in useAverageMonthlyIncome.test.ts.
    const platinumLadder = [
      {
        id: 8,
        name: 'Platinum 3',
        income_amount: 2950,
        ...zeroRankRewards,
        rewards: [
          { from_event_number: 1, income_amount: 2250 },
          { from_event_number: 2, income_amount: 2950 },
          { from_event_number: 6, income_amount: 3400 },
        ],
      },
    ] as LeagueOfHeroesRank[]
    // The same two dates every time; only WHICH events they are changes.
    const withLeagues = (firstEvent: number) =>
      render([umaBanner(1, 1, 30)], { league_of_heroes_rank: 8 }, {
        ...noIncome,
        leagueOfHeroesRankData: platinumLadder,
        incomeLedger: [
          ledgerRow({ kind: 'league_of_heroes', date: daysFromNow(5, 'T21:59:59Z'), event_number: firstEvent }),
          ledgerRow({ kind: 'league_of_heroes', date: daysFromNow(10, 'T21:59:59Z'), event_number: firstEvent + 1 }),
        ],
      })[0].freeCarats
    // #2 + #3 pay 2950 + 2950; #1 + #2 pay 2250 + 2950; #5 + #6 pay 2950 + 3400.
    expect(withLeagues(2) - withLeagues(1)).toBe(700)
    expect(withLeagues(5) - withLeagues(2)).toBe(450)
  })
})

describe('training pass shards', () => {
  // The pass does not launch until 2027, so every test here backdates the
  // constant rather than faking the clock. 35 days out is one complete month
  // whatever month it starts in.
  const launched = {
    constants: { ...DEFAULT_CONSTANTS, training_pass_start_date: '2020-01-01' },
  }
  const perMonth = DEFAULT_CONSTANTS.training_pass_paid_ssr_shards

  it('credits the paid pass its monthly SSR shard', () => {
    const off = render([umaBanner(1, 1, 35)], { training_pass: false }, launched)
    const on = render([umaBanner(1, 1, 35)], { training_pass: true }, launched)
    expect(off[0].ssrShards).toBe(0)
    expect(on[0].ssrShards).toBe(perMonth)
  })

  it('rolls its shards into a crystal at the banner, not at the end of the plan', () => {
    // A crystal earned here is spendable on THIS banner's reserved copies, so
    // the shard has to reach the same rollover the event shards do.
    const stats = { training_pass: true, ssr_shards: 20 - perMonth }
    const [row] = render([umaBanner(1, 1, 35)], stats, launched)
    expect(row.ssrCrystals).toBe(1)
    expect(row.ssrShards).toBe(0)
  })
})

describe('result shape', () => {
  it('aligns results positionally with the input list, not the spend order', () => {
    // Banner 2 opens first, so it resolves first — but its result must still
    // land in slot 1, where it appears on screen.
    const results = render([umaBanner(1, 20, 30), umaBanner(2, 1, 10)])
    expect(results).toHaveLength(2)
    expect(results[1].freeCarats).toBeLessThan(results[0].freeCarats)
  })

  it('leaves a zeroed slot for a banner with no resolvable end date', () => {
    const undated: UserPlannedBanner = {
      id: 9,
      number_of_pulls: 0,
      reserved_copies: 0,
      banner_uma: {
        id: 9,
        name: 'Undated',
        admin_comments: '',
        umas: [],
        free_pulls: 0,
        is_recommended: false,
        banner_timeline: undefined as unknown as BannerTimeline,
      },
    }
    const results = render([undated, umaBanner(1, 1, 30)])
    expect(results[0].freeCarats).toBe(0)
    expect(results[0].maxPossiblePulls).toBe(0)
    expect(results[1].freeCarats).toBeGreaterThan(0)
  })

  it('returns an empty array with no user stats', () => {
    const results = renderHook(() =>
      useBannerResources({
        userStatsData: null,
        ...noIncome,
        userPlannedBannerData: [umaBanner(1, 1, 30)],
      })
    ).result.current
    expect(results).toEqual([])
  })
})

describe('campaign purchase crediting', () => {
  /**
   * A campaign whose Part 1 run-up opens on `openDay` and whose anniversary
   * proper starts on `mainDay`, selling one 7500-carat pack.
   *
   * The two dates are what this block is about: `start_date` is when the
   * campaign opens, `main_start_date` is when the anniversary actually is, and
   * the packs go on sale with the anniversary.
   */
  function campaign(openDay: number, mainDay: number): AnniversaryEvent {
    return {
      id: 1,
      name: '4th Anniversary',
      event_type: 'anniversary',
      jp_cutoff_date: null,
      image: null,
      accent_label: '',
      start_date: daysFromNow(openDay, 'T22:00:00Z'),
      main_start_date: daysFromNow(mainDay, 'T22:00:00Z'),
      end_date: daysFromNow(mainDay + 30),
      is_predicted: false,
      applied_offset_days: 0,
      products: [{
        id: 50,
        product_type: 'carat_pack',
        name: '7500 Carat Pack',
        usd_cost: 70,
        paid_carat_amount: 7500,
        webstore_multiplier: 1,
        max_quantity: 3,
        jp_cutoff_date: null,
        jp_cutoff_date_override: null,
        order: 1,
      }],
      banner_parts: [],
    }
  }

  const boughtOnePack: UserPlannedPurchase[] = [
    { id: 1, user: 1, product: 50, quantity: 1 },
  ]

  const withPurchase = (event: AnniversaryEvent) => ({
    anniversaryEventData: [event],
    userPlannedPurchaseData: boughtOnePack,
  })

  it('credits paid carats at the MAIN part, not at the Part 1 run-up', () => {
    // Banner 1 closes between the run-up opening (day 10) and the anniversary
    // (day 20); banner 2 closes after it. Only banner 2 has the pack.
    const results = render(
      [umaBanner(1, 5, 15), umaBanner(2, 25, 40)],
      { include_purchases_in_projection: true },
      withPurchase(campaign(10, 20))
    )
    expect(results[0].paidCarats).toBe(0)
    expect(results[1].paidCarats).toBe(7500)
  })

  it('would have credited the earlier banner had it kept the opening date', () => {
    // The same plan with a campaign whose main part IS its opening — a New Year
    // campaign's shape. This is the behaviour the anniversary case used to have,
    // pinned here so the difference between the two is explicit rather than
    // implied by the test above.
    const results = render(
      [umaBanner(1, 5, 15), umaBanner(2, 25, 40)],
      { include_purchases_in_projection: true },
      withPurchase(campaign(10, 10))
    )
    expect(results[0].paidCarats).toBe(7500)
    expect(results[1].paidCarats).toBe(7500)
  })

  it('falls back to the opening date when main_start_date is absent', () => {
    // A payload predating the field, or a campaign kind that never had a
    // separate main part.
    const legacy = {
      ...campaign(10, 20),
      main_start_date: null,
    }
    const results = render(
      [umaBanner(1, 5, 15)],
      { include_purchases_in_projection: true },
      withPurchase(legacy)
    )
    expect(results[0].paidCarats).toBe(7500)
  })

  it('credits a product at the later part it opens with', () => {
    // Day 10 Part 1, day 20 Part 2, day 30 Part 3; the pack opens with Part 3.
    // Banner 1 ends on day 25 (after Part 2, before Part 3): no pack. Banner 2
    // ends on day 40: the pack.
    const base = campaign(10, 20)
    const part3: AnniversaryEvent = {
      ...base,
      products: [{ ...base.products[0], opens_with_part: 3, opens_at: daysFromNow(30, 'T22:00:00Z') }],
    }
    const results = render(
      [umaBanner(1, 5, 25), umaBanner(2, 35, 40)],
      { include_purchases_in_projection: true },
      withPurchase(part3)
    )
    expect(results[0].paidCarats).toBe(0)
    expect(results[1].paidCarats).toBe(7500)
  })

  it('credits the webstore bonus as FREE carats, leaving the pack paid', () => {
    // The whole point of the split: buying through the webstore must not
    // enlarge the PAID balance, because that is what step-ups and discounted
    // pulls spend. Only the free pool grows.
    const base = campaign(10, 10)
    const webstoreCampaign: AnniversaryEvent = {
      ...base,
      products: [{ ...base.products[0], webstore_multiplier: 1.1 }],
    }
    const bonus = render(
      [umaBanner(1, 25, 40)],
      { include_purchases_in_projection: true, webstore_bonus: true },
      withPurchase(webstoreCampaign)
    )
    const plain = render(
      [umaBanner(1, 25, 40)],
      { include_purchases_in_projection: true, webstore_bonus: false },
      withPurchase(webstoreCampaign)
    )

    expect(plain[0].paidCarats).toBe(7500)
    expect(bonus[0].paidCarats).toBe(7500)
    expect(bonus[0].freeCarats - plain[0].freeCarats).toBe(750)
  })
})

// ── Step-up rows ──────────────────────────────────────────────────────────────

describe('step-up rows', () => {
  it('reports step fields on a step-up row and omits them on a normal one', () => {
    const [step, uma] = render([stepUpBanner(1, 1, 10, 7), umaBanner(2, 1, 10)], {
      current_paid_carat: 20_000,
    })
    expect(step.chargeableSteps).toBe(7)
    expect(step.stepLabel).toBe('5x1-2')
    // Three banners exist (15 steps) and 20,000 carats reach 20, so existence binds.
    expect(step.maxPossibleSteps).toBe(15)
    // A step-up has no pulls in the "Max Pulls" sense — the row relabels the column.
    expect(step.maxPossiblePulls).toBe(0)

    expect(uma.chargeableSteps).toBeUndefined()
    expect(uma.maxPossibleSteps).toBeUndefined()
    expect(uma.stepLabel).toBeUndefined()
  })

  it('spends paid carats and nothing else', () => {
    // The defining constraint. Compared against the same plan at zero steps so
    // income is identical and only the spend differs.
    const spent = render([stepUpBanner(1, 1, 10, 5), umaBanner(2, 20, 30)], {
      current_carat: 3_000,
      current_paid_carat: 10_000,
      uma_ticket: 4,
      support_ticket: 4,
    })
    const unspent = render([stepUpBanner(1, 1, 10, 0), umaBanner(2, 20, 30)], {
      current_carat: 3_000,
      current_paid_carat: 10_000,
      uma_ticket: 4,
      support_ticket: 4,
    })

    expect(spent[1].paidCarats).toBe(unspent[1].paidCarats - 5_000)
    expect(spent[1].freeCarats).toBe(unspent[1].freeCarats)
    expect(spent[1].umaTickets).toBe(unspent[1].umaTickets)
    expect(spent[1].supportTickets).toBe(unspent[1].supportTickets)
  })

  it('floors a later row at zero paid carats when the plan outruns the balance', () => {
    const results = render([stepUpBanner(1, 1, 10, 15), umaBanner(2, 20, 30)], {
      current_paid_carat: 1_000,
    })
    // 15 steps cost 15,000 against 1,000 available: charged in full, floored for
    // display on the next row, and the red input comes from maxPossibleSteps.
    expect(results[0].maxPossibleSteps).toBe(1)
    expect(results[1].paidCarats).toBe(0)
  })

  it('lets a selector fund a reserve off a selectable featured uma', () => {
    const banner = umaBanner(1, 1, 10)
    banner.reserved_copies = 1
    banner.banner_uma!.umas = [featuredUma(1, 'Ordinary')]
    const [row] = render([banner], { uma_selector_ticket: 2 })
    expect(row.reservedFunding).toEqual({ selectors: 1, crystals: 0, unfunded: 0 })
  })

  it('refuses to fund a reserve when every featured uma is barred', () => {
    // The ticket here is UNRESTRICTED (a stat-held selector carries a null
    // cutoff), so the date gate waves everything through. Only the intrinsic
    // gate can stop it — and it must, because no selector can take this unit.
    const banner = umaBanner(1, 1, 10)
    banner.reserved_copies = 1
    banner.banner_uma!.umas = [
      { ...featuredUma(1, 'Limited'), is_time_limited: true },
    ]
    const [row] = render([banner], { uma_selector_ticket: 2 })
    expect(row.reservedFunding).toEqual({ selectors: 0, crystals: 0, unfunded: 1 })
  })

  it('still funds when a barred uma sits alongside a selectable one', () => {
    // A selector reaches ONE card and the user picks which, so a barred unit
    // must not poison its siblings.
    const banner = umaBanner(1, 1, 10)
    banner.reserved_copies = 1
    banner.banner_uma!.umas = [
      { ...featuredUma(1, 'Limited'), is_time_limited: true },
      featuredUma(2, 'Ordinary'),
    ]
    const [row] = render([banner], { uma_selector_ticket: 2 })
    expect(row.reservedFunding).toEqual({ selectors: 1, crystals: 0, unfunded: 0 })
  })

  // A step-up's reserved copies are copies of its step 5 pick, funded like any
  // row's: a selector that can take that card, then (support only) crystals.
  // Until 2026-10-21 the engine zeroed them while the field still took input,
  // so the odds strip ignored what the user typed.
  function upWithPick(pick: Uma, reserved = 1) {
    const banner = stepUpBanner(1, 1, 10, 5)
    banner.reserved_copies = reserved
    const catalogue = umaBanner(9, -400, -390).banner_uma!
    catalogue.umas = [pick]
    return {
      banner,
      extra: {
        umaBannerData: [catalogue],
        userStepUpSelectionData: [
          { banner_step_up: 1, uma: pick.id, support: null, slot: 1, is_target: true },
        ],
      },
    }
  }

  it('lets a selector fund a step-up reserve of its step 5 pick', () => {
    const { banner, extra } = upWithPick(featuredUma(7, 'Pick'))
    const [row] = render(
      [banner],
      { current_paid_carat: 10_000, uma_selector_ticket: 2, ssr_crystals: 5 },
      extra
    )
    expect(row.reservedFunding).toEqual({ selectors: 1, crystals: 0, unfunded: 0 })
  })

  it('funds reserved copies by the first climb\'s pick, whichever card the odds are about', () => {
    const { banner, extra } = upWithPick(featuredUma(7, 'Pick'))
    const later = { ...featuredUma(8, 'Limited'), is_time_limited: true }
    extra.umaBannerData[0].umas.push(later)
    banner.primary_card = 8
    const [row] = render(
      [banner],
      { current_paid_carat: 10_000, uma_selector_ticket: 2 },
      {
        ...extra,
        userStepUpSelectionData: [
          ...extra.userStepUpSelectionData,
          { banner_step_up: 1, uma: 8, support: null, slot: 2, is_target: false, later_pick: 2 },
        ],
      }
    )
    expect(row.reservedFunding).toEqual({ selectors: 1, crystals: 0, unfunded: 0 })
  })

  it('bars selectors when the step 5 pick is one no selector can take', () => {
    const { banner, extra } = upWithPick({ ...featuredUma(7, 'Limited'), is_time_limited: true })
    const [row] = render(
      [banner],
      { current_paid_carat: 10_000, uma_selector_ticket: 2 },
      extra
    )
    expect(row.reservedFunding).toEqual({ selectors: 0, crystals: 0, unfunded: 1 })
  })

  it('keeps SSR crystals off an uma step-up, as on an uma banner', () => {
    const { banner, extra } = upWithPick(featuredUma(7, 'Pick'))
    const [row] = render([banner], { current_paid_carat: 10_000, ssr_crystals: 5 }, extra)
    expect(row.reservedFunding).toEqual({ selectors: 0, crystals: 0, unfunded: 1 })
  })

  it('pays a support step-up reserve from SSR crystals', () => {
    const banner = stepUpBanner(1, 1, 10, 5)
    banner.banner_step_up!.card_type = 'support'
    banner.reserved_copies = 2
    const [row, after] = render(
      [banner, umaBanner(2, 20, 30)],
      { current_paid_carat: 10_000, ssr_crystals: 5 }
    )
    expect(row.reservedFunding).toEqual({ selectors: 0, crystals: 2, unfunded: 0 })
    expect(after.ssrCrystals).toBe(row.ssrCrystals - 2)
  })

  it('charges rows sharing a window in display order', () => {
    // Same timeline start, so the tiebreak is position on the sheet. Each row
    // reports its PRE-spend balance, so the second one shows the first's damage.
    const stepFirst = render(
      [stepUpBanner(1, 1, 10, 5), umaBanner(2, 1, 10, 10)],
      { current_paid_carat: 10_000 }
    )
    expect(stepFirst[0].paidCarats).toBe(10_000)
    expect(stepFirst[1].paidCarats).toBe(5_000)

    // Reversed, the uma row is charged first and the step-up sees the damage.
    // Asserted against the same plan at zero pulls rather than a literal, because
    // free carats absorb part of a full-price pull before paid carats are touched.
    const umaFirst = render(
      [umaBanner(2, 1, 10, 10), stepUpBanner(1, 1, 10, 5)],
      { current_paid_carat: 10_000 }
    )
    const umaFirstIdle = render(
      [umaBanner(2, 1, 10, 0), stepUpBanner(1, 1, 10, 5)],
      { current_paid_carat: 10_000 }
    )
    expect(umaFirst[0].paidCarats).toBe(10_000)
    expect(umaFirst[1].paidCarats).toBeLessThan(umaFirstIdle[1].paidCarats)
    expect(umaFirstIdle[1].paidCarats).toBe(10_000)
  })

  it('competes with discounted pulls for the same paid pool', () => {
    // The one user-visible interaction with no equivalent elsewhere in the
    // projection: both draw paid carats, and walk order decides who drains it.
    const withStepUp = render(
      [stepUpBanner(1, 1, 10, 5), umaBanner(2, 20, 30, 20)],
      { current_paid_carat: 10_000, discounted_paid_pulls: true }
    )
    const alone = render([umaBanner(2, 20, 30, 20)], {
      current_paid_carat: 10_000,
      discounted_paid_pulls: true,
    })
    expect(withStepUp[1].maxPossiblePulls).toBeLessThan(alone[0].maxPossiblePulls)
  })
})

describe('picked selectors', () => {
  /**
   * A campaign selling two uma selectors: product 60 (cutoff 2024-02-01) and
   * product 61 (cutoff 2024-08-01). Dates are irrelevant here — selector
   * tickets are banked up front rather than credited at the campaign.
   */
  const selectorCampaign: AnniversaryEvent = {
    id: 1,
    name: '4th Anniversary',
    event_type: 'anniversary',
    jp_cutoff_date: null,
    image: null,
    accent_label: '',
    start_date: daysFromNow(1, 'T22:00:00Z'),
    main_start_date: daysFromNow(1, 'T22:00:00Z'),
    end_date: daysFromNow(60),
    is_predicted: false,
    applied_offset_days: 0,
    products: [60, 61].map((id, index) => ({
      id,
      product_type: 'uma_selector' as const,
      name: `Uma Selector ${id}`,
      usd_cost: 30,
      paid_carat_amount: 0,
      webstore_multiplier: 1,
      max_quantity: 1,
      jp_cutoff_date: index === 0 ? '2024-02-01' : '2024-08-01',
      jp_cutoff_date_override: null,
      order: index,
    })),
    banner_parts: [],
  }

  const CARD_X = { ...featuredUma(7, 'Card X'), first_jp_date: '2023-11-01T00:00:00Z' }
  const CARD_Y = { ...featuredUma(8, 'Card Y'), first_jp_date: '2023-05-01T00:00:00Z' }
  const CARD_Z = { ...featuredUma(9, 'Card Z'), first_jp_date: '2024-03-01T00:00:00Z' }

  function reserving(id: number, startDay: number, uma: Uma): UserPlannedBanner {
    const banner = umaBanner(id, startDay, startDay + 5)
    banner.reserved_copies = 1
    banner.banner_uma!.umas = [uma]
    return banner
  }

  const banners = () => [
    reserving(1, 1, CARD_Y),
    reserving(2, 10, CARD_X),
    reserving(3, 20, CARD_Z),
  ]

  const purchases = (targetForB: number | null): UserPlannedPurchase[] => [
    { id: 1, user: 1, product: 60, quantity: 1, target_uma: 7 },
    { id: 2, user: 1, product: 61, quantity: 1, target_uma: targetForB },
  ]

  const stats = { include_purchases_in_projection: true, uma_selector_ticket: 1 }

  it('matches the worked example in selector-pick-gating-plan.md', () => {
    // Ticket A is picked for card X, ticket B has no pick, ticket C is owned.
    const rows = render(banners(), stats, {
      anniversaryEventData: [selectorCampaign],
      userPlannedPurchaseData: purchases(null),
    })

    // Banner 1 (card Y): A is for X only and B has no pick, so the owned C pays.
    expect(rows[0].reservedFunding).toEqual({ selectors: 1, crystals: 0, unfunded: 0 })
    // Banner 2 (card X): A's pick.
    expect(rows[1].reservedFunding).toEqual({ selectors: 1, crystals: 0, unfunded: 0 })
    // Banner 3 (card Z): nothing left that can pay, and the row knows why.
    expect(rows[2].reservedFunding).toEqual({ selectors: 0, crystals: 0, unfunded: 1 })
    expect(rows[2].unpickedSelectorTickets).toBe(1)
  })

  it('funds the last banner once the second selector is picked for its card', () => {
    const rows = render(banners(), stats, {
      anniversaryEventData: [selectorCampaign],
      userPlannedPurchaseData: purchases(9),
    })

    expect(rows[2].reservedFunding).toEqual({ selectors: 1, crystals: 0, unfunded: 0 })
    expect(rows[2].unpickedSelectorTickets).toBe(0)
  })

  it('never spends a picked ticket on a different card', () => {
    // Only banner 1 (card Y) is planned. Ticket A must NOT pay for it, so it is
    // still in the pool afterwards, still tied to card X.
    const rows = render([reserving(1, 1, CARD_Y), umaBanner(2, 10, 15)], {
      include_purchases_in_projection: true,
    }, {
      anniversaryEventData: [selectorCampaign],
      userPlannedPurchaseData: [purchases(null)[0]],
    })

    expect(rows[0].reservedFunding).toEqual({ selectors: 0, crystals: 0, unfunded: 1 })
    expect(rows[1].umaSelectorTickets).toEqual([
      { jpCutoff: '2024-02-01', targetCardId: 7, count: 1 },
    ])
  })

  it('gives the ticket to the EARLIEST banner featuring the picked card', () => {
    const rows = render([reserving(1, 1, CARD_X), reserving(2, 10, CARD_X)], {
      include_purchases_in_projection: true,
    }, {
      anniversaryEventData: [selectorCampaign],
      userPlannedPurchaseData: [purchases(null)[0]],
    })

    expect(rows[0].reservedFunding.selectors).toBe(1)
    expect(rows[1].reservedFunding).toEqual({ selectors: 0, crystals: 0, unfunded: 1 })
  })

  it('counts no unpicked selectors while purchases are left out of the projection', () => {
    const rows = render(banners(), { uma_selector_ticket: 0 }, {
      anniversaryEventData: [selectorCampaign],
      userPlannedPurchaseData: purchases(null),
    })

    expect(rows[2].unpickedSelectorTickets).toBe(0)
  })
})

// ── Daily pulls on banners outside the plan ──────────────────────────────────

describe('daily pulls on banners outside the plan', () => {
  // The catalogue entries, built from the planned-row fixtures so a row and
  // its catalogue banner share an id the way the API's do.
  const umaCatalogue = (id: number, startDay: number, endDay: number) =>
    umaBanner(id, startDay, endDay).banner_uma!
  const supportCatalogue = (id: number, startDay: number, endDay: number): BannerSupport => ({
    id,
    name: `Support Banner ${id}`,
    admin_comments: '',
    support_cards: [],
    free_pulls: 0,
    is_recommended: false,
    banner_timeline: timeline(100 + id, startDay, endDay),
  })

  function project(
    banners: UserPlannedBanner[],
    stats: Partial<UserStats>,
    catalogue: { uma?: BannerUma[]; support?: BannerSupport[] }
  ) {
    return projectBannerResources({
      userStatsData: { ...zeroStats, ...stats },
      ...noIncome,
      userPlannedBannerData: banners,
      umaBannerData: catalogue.uma ?? [],
      supportBannerData: catalogue.support ?? [],
    })
  }

  // The worked example agreed with the owner: 1,000 paid carats, one planned
  // banner X (days 20 to 30), and banners around it the plan has no row on.
  const x = umaBanner(1, 20, 30)
  const catalogue = {
    uma: [umaCatalogue(2, 0, 9), umaCatalogue(3, 10, 19), umaCatalogue(1, 20, 30), umaCatalogue(4, 31, 40)],
    support: [supportCatalogue(10, 0, 9)],
  }

  it('changes nothing while both switches are off, which is the default', () => {
    const off = project([x], { current_paid_carat: 1000 }, catalogue)
    expect(off.backgroundSpends).toEqual([])
    expect(off.rows[0].paidCarats).toBe(1000)
  })

  it('spends 50 paid carats a day on each uma banner outside the plan', () => {
    const { rows, backgroundSpends } = project(
      [x],
      { current_paid_carat: 1000, daily_pulls_other_uma_banners: true },
      catalogue
    )
    // A: 10 days, C: 10 days. The support banner is not switched on, the
    // planned banner X takes no background pull, and banner 4 opens after X
    // ends, past the horizon.
    expect(backgroundSpends.map((s) => [s.bannerId, s.pulls])).toEqual([[2, 10], [3, 10]])
    expect(rows[0].paidCarats).toBe(0)
  })

  it('stops when the paid carats run out, and never touches free carats', () => {
    const { rows, backgroundSpends } = project(
      [x],
      {
        current_paid_carat: 1000,
        current_carat: 5000,
        daily_pulls_other_uma_banners: true,
        daily_pulls_other_support_banners: true,
      },
      catalogue
    )
    // A and the support banner share days 0 to 9 and take the 1,000 between
    // them, so C, ten days later, has nothing left to pull with.
    const pulls = Object.fromEntries(backgroundSpends.map((s) => [`${s.kind}${s.bannerId}`, s.pulls]))
    expect(pulls).toEqual({ uma2: 10, support10: 10, uma3: 0 })
    expect(rows[0].paidCarats).toBe(0)
    // Free carats are what they would be with both switches off.
    const off = project([x], { current_paid_carat: 1000, current_carat: 5000 }, catalogue)
    expect(rows[0].freeCarats).toBe(off.rows[0].freeCarats)
  })

  it("gives an excluded row's banner the background pull, since the row spends nothing", () => {
    const excluded = { ...umaBanner(5, 5, 9), excluded_from_projection: true }
    const { backgroundSpends } = project(
      [excluded, x],
      { current_paid_carat: 10000, daily_pulls_other_uma_banners: true },
      { uma: [umaCatalogue(5, 5, 9), umaCatalogue(1, 20, 30)] }
    )
    expect(backgroundSpends.map((s) => [s.bannerId, s.pulls])).toEqual([[5, 5]])
  })

  it('counts from today on a running banner and stops at the last planned banner', () => {
    const { backgroundSpends } = project(
      [x],
      { current_paid_carat: 10000, daily_pulls_other_uma_banners: true },
      // One started five days ago; one runs past X's end on day 30.
      { uma: [umaCatalogue(6, -5, 4), umaCatalogue(7, 25, 40)] }
    )
    expect(backgroundSpends.map((s) => [s.bannerId, s.days])).toEqual([[6, 5], [7, 6]])
  })

  it('lets a planned row starting the same day take the paid carats first', () => {
    const planned = umaBanner(1, 20, 30, 10)
    const { rows, backgroundSpends } = project(
      [planned],
      {
        current_paid_carat: 500,
        discounted_paid_pulls: true,
        full_price_paid_pulls: false,
        daily_pulls_other_support_banners: true,
      },
      { support: [supportCatalogue(10, 20, 30)] }
    )
    expect(rows[0].paidCaratsSpent).toBe(500)
    expect(backgroundSpends[0].pulls).toBe(0)
  })

  it('dates a spend no later than the first row measured after it', () => {
    // A long background banner (days 0 to 30) is charged before X (5 to 15)
    // and Y (16 to 40), so the chart must take it off by X's end.
    const plan = [umaBanner(1, 5, 15), umaBanner(8, 16, 40)]
    const { backgroundSpends } = project(
      plan,
      { current_paid_carat: 10000, daily_pulls_other_uma_banners: true },
      { uma: [umaCatalogue(9, 0, 30)] }
    )
    expect(backgroundSpends[0].endDate.toISOString()).toBe(daysFromNow(30).replace('Z', '.000Z'))
    expect(backgroundSpends[0].at.toISOString()).toBe(daysFromNow(15).replace('Z', '.000Z'))
  })
})

// ── What the rows' first box names ───────────────────────────────────────────

describe('pullSources: which kinds of pull the plan uses', () => {
  // The free training pass and the ledger give nearly everyone tickets, so a
  // player with none has to be built: no free pass tickets, no shop, no events.
  const noTicketIncome = {
    ...DEFAULT_CONSTANTS,
    training_pass_free_uma_tickets: 0,
    training_pass_free_support_tickets: 0,
  }
  // Every row ends within three weeks, before a monthly pass pays out.
  const rows = [umaBanner(1, 1, 10), umaBanner(2, 11, 20)]

  const project = (banners: UserPlannedBanner[], stats: Partial<UserStats> = {}, extra = {}) =>
    projectBannerResources({
      userStatsData: { ...zeroStats, ...stats },
      ...noIncome,
      constants: noTicketIncome,
      ...extra,
      userPlannedBannerData: banners,
    })

  it('leaves both out when the player has neither and nothing gives any', () => {
    expect(project(rows).pullSources).toEqual({ tickets: false, paid: false })
  })

  it('counts what is held now', () => {
    expect(project(rows, { current_paid_carat: 50 }).pullSources).toEqual({ tickets: false, paid: true })
    // Either kind of ticket names them on every row, so the labels stay alike.
    expect(project(rows, { support_ticket: 1 }).pullSources).toEqual({ tickets: true, paid: false })
  })

  it('counts a source that first pays after the last row', () => {
    expect(project(rows, { training_pass: true }).pullSources.paid).toBe(true)
    expect(project(rows, { daily_carat: true }).pullSources.paid).toBe(true)
    expect(project(rows, {}, { constants: DEFAULT_CONSTANTS }).pullSources.tickets).toBe(true)
  })

  it('counts a campaign purchase only while purchases are in the projection', () => {
    const extra = {
      anniversaryEventData: [
        { id: 1, name: 'Anniversary', start_date: daysFromNow(500), main_start_date: daysFromNow(500), products: [
          { id: 9, product_type: 'carat_pack', name: 'Pack', paid_carat_amount: 1500, usd_cost: 20, webstore_multiplier: 1, jp_cutoff_date: null },
        ] },
      ] as unknown as AnniversaryEvent[],
      userPlannedPurchaseData: [{ id: 1, product: 9, quantity: 1 }] as UserPlannedPurchase[],
    }
    expect(project(rows, { include_purchases_in_projection: true }, extra).pullSources.paid).toBe(true)
    expect(project(rows, { include_purchases_in_projection: false }, extra).pullSources.paid).toBe(false)
  })

  it('leaves a kind out when the projection settings do not spend it', () => {
    const stats = { current_paid_carat: 9000, uma_ticket: 40 }
    expect(
      project(rows, { ...stats, discounted_paid_pulls: false, full_price_paid_pulls: false }).pullSources
    ).toEqual({ tickets: true, paid: false })
    expect(project(rows, { ...stats, spend_tickets_on_banners: false }).pullSources).toEqual({ tickets: false, paid: true })
  })

  it("lets one row's own option bring a kind back, and never take one away", () => {
    const off = { current_paid_carat: 9000, uma_ticket: 40, full_price_paid_pulls: false, spend_tickets_on_banners: false }
    const asked = [{ ...rows[0], paid_carat_use: 'all' as const, tickets_to_use: 5 }, rows[1]]
    expect(project(asked, off).pullSources).toEqual({ tickets: true, paid: true })

    const on = { current_paid_carat: 9000, uma_ticket: 40 }
    const refused = rows.map((row) => ({ ...row, paid_carat_use: 'none' as const, tickets_to_use: 0 }))
    expect(project(refused, on).pullSources).toEqual({ tickets: true, paid: true })
  })

  it('ignores a step-up row, which spends paid carats whatever the settings say', () => {
    const stats = { current_paid_carat: 9000, full_price_paid_pulls: false }
    expect(project([rows[0], { ...stepUpBanner(3, 1, 10, 3), paid_carat_use: 'all' }], stats).pullSources.paid).toBe(false)
  })

  it('never leaves out a kind that any row has pulls from', () => {
    // Every mix of balance, settings and one row's override: a part that is
    // left out of the box has to be 0 on every row, or the box hides pulls.
    const flags = [false, true]
    for (const paid of flags) for (const tickets of flags) for (const full of flags)
      for (const spend of flags) for (const pass of flags) for (const override of flags) {
        const banners = [rows[0], override ? { ...rows[1], paid_carat_use: 'discount' as const, tickets_to_use: 3 } : rows[1], umaBanner(3, 40, 90)]
        const { rows: results, pullSources } = project(banners, {
          current_paid_carat: paid ? 9000 : 0,
          uma_ticket: tickets ? 12 : 0,
          full_price_paid_pulls: full,
          spend_tickets_on_banners: spend,
          training_pass: pass,
        })
        if (!pullSources.paid) expect(results.every((row) => row.maxPullBreakdown.paidPulls === 0)).toBe(true)
        if (!pullSources.tickets) expect(results.every((row) => row.maxPullBreakdown.tickets === 0)).toBe(true)
      }
  })
})

// ── Free pulls left, and a limit on daily paid pulls ─────────────────────────
// The two tables of notes/planner-dates-plan.md, Design 2.

describe('free pulls left', () => {
  /** An uma row on a banner with 120 free pulls. */
  const live = (pulls: number, extra: Partial<UserPlannedBanner> = {}): UserPlannedBanner => {
    const row = umaBanner(1, 1, 25, pulls)
    return { ...row, ...extra, banner_uma: { ...row.banner_uma!, free_pulls: 120 } } as UserPlannedBanner
  }
  const held = { current_carat: 100_000 }

  // 600 pulls in total, 480 of them paid for: 72,000 whichever day it is typed on.
  it.each([
    // made, to go, left, spent already, charged with every free pull, charged with what is left
    [0, 600, 120, 0, 72_000, 72_000],
    [200, 400, 80, 24_000, 42_000, 48_000],
    [350, 250, 50, 42_000, 19_500, 30_000],
    [470, 130, 0, 52_500, 1_500, 19_500],
  ])('%i made, %i to go, %i left: the total stays 72,000', (made, toGo, left, spent, before, after) => {
    const row = live(toGo, { pulls_already_made: made })
    expect(render([row], held)[0].freeCaratsSpent).toBe(before)
    const [result, later] = render([{ ...row, free_pulls_left: left }, umaBanner(2, 40, 50)], held)
    expect(result.freeCaratsSpent).toBe(after)
    expect(spent + after).toBe(72_000)
    // The next row starts from what is left, and the breakdown counts the same free pulls.
    expect(later.freeCarats).toBe(render([umaBanner(2, 40, 50)], held)[0].freeCarats - after)
    expect(result.maxPullBreakdown.freePulls).toBe(left)
  })

  it('makes ten-pulls of the pulls on carats alone', () => {
    // 200 planned: 120 free, 13 tickets, 67 on carats.
    expect(render([live(200)], { ...held, uma_ticket: 13 })[0].tenPulls).toBe(6)
    // With 15 free pulls left, 172 are on carats.
    expect(render([live(200, { free_pulls_left: 15 })], { ...held, uma_ticket: 13 })[0].tenPulls).toBe(17)
  })

  it('takes the free pulls that are gone off Max Pulls', () => {
    const [all] = render([live(0)], held)
    const [some] = render([live(0, { free_pulls_left: 50 })], held)
    expect(all.maxPossiblePulls - some.maxPossiblePulls).toBe(70)
  })

  it('is no change at all when it is empty, or more than the banner has', () => {
    const rows = (extra: Partial<UserPlannedBanner>) => [live(250, extra), umaBanner(2, 40, 50, 30)]
    const today = render(rows({}), held)
    for (const left of [null, undefined, 120, 9999]) {
      expect(render(rows({ free_pulls_left: left, daily_pulls_to_use: null }), held)).toEqual(today)
    }
  })
})

describe('a limit on daily paid pulls', () => {
  // 100 paid-for pulls on a 25-day banner, 3,000 paid carats held, full-price paid off.
  const stats = { current_carat: 50_000, current_paid_carat: 3_000, discounted_paid_pulls: true, full_price_paid_pulls: false }
  const row = (limit?: number | null) => ({ ...umaBanner(1, 1, 25, 100), daily_pulls_to_use: limit })

  it.each([
    [null, 1_250, 11_250, 25],
    [20, 1_000, 12_000, 20],
    [18, 900, 12_300, 18],
    [0, 0, 15_000, 0],
    // Still one a day: a number past the window buys no more than the window.
    [40, 1_250, 11_250, 25],
  ])('%o: %i paid carats and %i free', (limit, paid, free, pulls) => {
    const [result] = render([row(limit)], stats)
    expect(result.paidCaratsSpent).toBe(paid)
    expect(result.freeCaratsSpent).toBe(free)
    expect(result.maxPullBreakdown.paidPulls).toBe(pulls)
    expect(result.dailyPullsAllowed).toBe(pulls)
    expect(result.dailyPullDays).toBe(25)
  })

  it('wins over the switch being off, and not over "no paid" on the same row', () => {
    const off = { ...stats, discounted_paid_pulls: false }
    expect(render([row()], off)[0]).toMatchObject({ paidCaratsSpent: 0, dailyPullsAllowed: 0 })
    expect(render([row(20)], off)[0].paidCaratsSpent).toBe(1_000)
    expect(render([{ ...row(20), paid_carat_use: 'none' }], off)[0].paidCaratsSpent).toBe(0)
  })

  it('names paid pulls in the box only when some row can make one', () => {
    const sources = (limit: number | null) => projectBannerResources({
      userStatsData: { ...zeroStats, ...stats, discounted_paid_pulls: false },
      ...noIncome,
      userPlannedBannerData: [row(limit)],
    }).pullSources.paid
    expect([sources(null), sources(0), sources(20)]).toEqual([false, false, true])
  })

  it('leaves a step-up row alone, with both fields set', () => {
    const steps = stepUpBanner(3, 1, 10, 3)
    expect(render([{ ...steps, free_pulls_left: 0, daily_pulls_to_use: 0 }], stats)).toEqual(render([steps], stats))
  })
})
