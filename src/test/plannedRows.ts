import { DEFAULT_CONSTANTS } from '../constants/gameConstants'
import { EMPTY_BANNER_RESOURCES, type BannerResources } from '../hooks/bannerResources'
import type { BannerStepUp, BannerSupport, BannerUma, LocalPlannedBanner, SupportCard, Uma, UserPlannedBanner } from '../types'
import type { PlanRowsInput } from '../utils/planRun'
import { ownedCopiesOf } from './ownedCopies'

/** Planned rows for the tests of a whole plan's run. Row `day` starts on that day of January 2099. */

const window = (day: number) => ({
  id: day, start_date: `2099-01-${String(day).padStart(2, '0')}T22:00:00Z`, end_date: '2099-02-20T21:59:59Z', banner_category: 'standard',
})

/** Cards are numbered from their banner: uma 1001, 1002 and support 101, 102 on day 1. */
export const umaRow = (day: number, pulls: number, over: Partial<LocalPlannedBanner> = {}, cards = 1): UserPlannedBanner => ({
  tempId: day, number_of_pulls: pulls, reserved_copies: 0,
  banner_uma: {
    id: day, name: `Uma banner ${day}`, free_pulls: 0, banner_timeline: window(day),
    umas: Array.from({ length: cards }, (_, i) => ({ id: day * 1000 + i + 1, name: `Uma ${day * 1000 + i + 1}`, image: '', rarity: 3 }) as Uma),
  } as unknown as BannerUma,
  ...over,
})

export const supportRow = (day: number, pulls: number, over: Partial<LocalPlannedBanner> = {}): UserPlannedBanner => ({
  tempId: 100 + day, number_of_pulls: pulls, reserved_copies: 0,
  banner_support: {
    id: day, name: `Support banner ${day}`, free_pulls: 0, banner_timeline: window(day),
    support_cards: [{ id: day * 100 + 1, name: `Card ${day * 100 + 1}`, image: '', rarity: 3 } as SupportCard],
  } as unknown as BannerSupport,
  ...over,
})

const paidRow = (day: number, count: number, banner: Partial<BannerStepUp>): UserPlannedBanner => ({
  tempId: 200 + day, number_of_pulls: count, reserved_copies: 0,
  banner_step_up: {
    id: day, name: `Paid ${day}`, card_type: 'uma', banner_count: 10, max_steps: 50, jp_cutoff_date: null, image: null, banner_timeline: window(day), ...banner,
  } as unknown as BannerStepUp,
})
export const stepUpRow = (day: number, steps: number) => paidRow(day, steps, {})
export const scoutRow = (day: number, scouts: number) => paidRow(day, scouts, { kind: 'scout' })
/** A Stamp Banner, whose number is pulls. The simulator has no rules for one. */
export const stampRow = (day: number, pulls: number) => paidRow(day, pulls, { kind: 'stamp', banner_count: 1, max_steps: 170 })

export const resourcesOf = (over: Partial<BannerResources> = {}): BannerResources => ({ ...EMPTY_BANNER_RESOURCES, ...over })

/** What planRows reads, for these rows and nothing else in the account. */
export const inputOf = (banners: UserPlannedBanner[], over: Partial<PlanRowsInput> = {}): PlanRowsInput => ({
  userPlannedBannerData: banners,
  resources: banners.map(() => resourcesOf()),
  now: new Date('2098-12-29T12:00:00Z'),
  ownedCopies: ownedCopiesOf(),
  constants: DEFAULT_CONSTANTS,
  userStepUpSelectionData: [],
  // Twelve ★3s for a step-up to pick from.
  umaBannerData: [{
    id: 900, name: 'Catalogue', umas: Array.from({ length: 12 }, (_, i) => ({ id: 9001 + i, name: `Pick ${i + 1}`, image: '', rarity: 3, first_jp_date: `2024-01-${28 - i}T03:00:00Z` })),
  }] as unknown as BannerUma[],
  supportBannerData: [],
  ...over,
})
