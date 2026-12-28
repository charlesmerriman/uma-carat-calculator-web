/**
 * A row counted to its banner's Start counts only the free pulls handed out by
 * then (countedFreePulls), and pays for the rest of its pulls itself.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_CONSTANTS } from '../constants/gameConstants'
import { projectBannerResources } from '../hooks/useBannerResources'
import { DEFAULT_GUEST_STATS } from '../services/guestMigration'
import type { CountTo, UserPlannedBanner, UserStats } from '../types'
import { countedFreePulls } from '../utils/bannerHelpers'
import { bannerRowFigures } from '../utils/bannerRowFigures'

const NOW = new Date('2026-12-22T18:00:00Z')

beforeEach(() => {
	vi.useFakeTimers({ toFake: ['Date'], now: NOW })
})
afterEach(() => {
	vi.useRealTimers()
})

/** Only the daily login pays. */
const STATS: UserStats = {
	...DEFAULT_GUEST_STATS,
	daily_carat: false,
	training_pass: false,
	misc_earnings: false,
	monthly_shop_tickets: false,
	discounted_paid_pulls: true,
	full_price_paid_pulls: false,
	club_rank: null,
	team_trials_rank: null,
	champions_meeting_rank: null,
	league_of_heroes_rank: null,
	current_carat: 90_000,
	current_paid_carat: 2_000,
	uma_ticket: 30,
	support_ticket: 12,
}

const row = (
	kind: 'uma' | 'support',
	id: number,
	[start, end]: [string, string],
	pulls: number,
	freePulls: number,
	extra: Partial<UserPlannedBanner> = {}
) => {
	const banner = {
		id, name: `Banner ${id}`, admin_comments: '', umas: [], support_cards: [], free_pulls: freePulls, is_recommended: false,
		banner_timeline: { id, name: `Banner ${id}`, start_date: start, end_date: end },
	}
	return { id, number_of_pulls: pulls, reserved_copies: 0, [`banner_${kind}`]: banner, ...extra } as unknown as UserPlannedBanner
}

const project = (banners: UserPlannedBanner[], userStatsData = STATS) =>
	projectBannerResources({
		userStatsData, incomeLedger: [], careerPeriods: [], userPlannedBannerData: banners, constants: DEFAULT_CONSTANTS,
		clubRankData: [], teamTrialsRankData: [], championsMeetingRankData: [], leagueOfHeroesRankData: [],
		anniversaryEventData: [], userPlannedPurchaseData: [],
	})

/** A plan of every kind of row, the two `count_to` in question swapped in. */
const mixed = (running: CountTo | null, ahead: CountTo | null) => [
	row('uma', 1, ['2026-12-10T22:00:00Z', '2027-01-04T21:59:59Z'], 100, 0),
	// Seven resets in: 80 of its 120 are out, today's included.
	row('support', 2, ['2026-12-15T22:00:00Z', '2027-01-08T21:59:59Z'], 100, 120, { count_to: running, free_pulls_left: 60 }),
	row('support', 3, ['2027-01-05T22:00:00Z', '2027-01-20T21:59:59Z'], 60, 50, { count_to: 'free_pulls' }),
	row('uma', 4, ['2027-01-10T22:00:00Z', '2027-01-28T21:59:59Z'], 200, 120, { count_to: ahead }),
	row('uma', 5, ['2027-01-30T22:00:00Z', '2027-02-10T21:59:59Z'], 80, 7),
	row('support', 6, ['2027-02-12T22:00:00Z', '2027-02-20T21:59:59Z'], 40, 0),
]

/** [the first box, free carats, max pulls, free carats spent, paid spent, tickets spent, real ten-pulls]. */
const shown = (banners: UserPlannedBanner[]) => {
	const { rows, pullSources, now } = project(banners)
	return rows.map((result, index) => [
		bannerRowFigures(banners[index], result, pullSources, false, now).stats[0].value,
		result.freeCarats, result.maxPossiblePulls, result.freeCaratsSpent, result.paidCaratsSpent, result.ticketsSpent, result.tenPulls,
	])
}

describe('the free pulls a row counted to its Start counts on', () => {
	const AHEAD: [string, string] = ['2027-01-10T22:00:00Z', '2027-01-28T21:59:59Z']
	/** Opened four days ago: the fifth batch came three hours ago. */
	const DAY_FIVE: [string, string] = ['2026-12-18T22:00:00Z', '2027-01-08T21:59:59Z']

	it.each([
		['not open yet', AHEAD, 120, null, 10],
		['day 5, nothing used', DAY_FIVE, 120, null, 50],
		["day 5, today's not used yet", DAY_FIVE, 120, 80, 10],
		["day 5, today's used", DAY_FIVE, 120, 70, 0],
		['a small banner, not open yet', AHEAD, 7, null, 1],
		['all of one batch', AHEAD, 1, null, 1],
		['none at all', AHEAD, 0, null, 0],
	])('%s: %o with %i free, %o left, counts %i', (_name, window, total, free_pulls_left, counted) => {
		const start = row('uma', 1, window, 200, total, { free_pulls_left, count_to: 'start' })
		expect(countedFreePulls(start, NOW)).toBe(counted)
		// The end and "End of free pulls" count every one that is left.
		for (const count_to of [null, 'free_pulls'] as const) {
			expect(countedFreePulls({ ...start, count_to }, NOW)).toBe(free_pulls_left ?? total)
		}
	})

	it('is worked out on the day the balances are from, when one is set', () => {
		const start = row('uma', 1, DAY_FIVE, 200, 120, { count_to: 'start', free_pulls_left: 110 })
		const at = (balances_at: string | null) => project([start], { ...STATS, balances_at }).rows[0].maxPullBreakdown.freePulls
		expect([at(null), at('2026-12-19T18:00:00Z')]).toEqual([40, 10])
	})

	it('counts 923,420 carats as 6,166 pulls, and 200 pulls as 190 to pay for', () => {
		// 1,840 of the 923,420 is the daily login up to Jan 10.
		const held = { ...STATS, current_carat: 921_580, current_paid_carat: 0, uma_ticket: 0 }
		const result = (count_to: CountTo | null) => project([row('uma', 1, AHEAD, 200, 120, { count_to })], held).rows[0]
		expect(result('start')).toMatchObject({ freeCarats: 923_420, maxPossiblePulls: 6_166, freeCaratsSpent: 28_500, tenPulls: 19 })
		expect(result('start').maxPullBreakdown).toMatchObject({ freePulls: 10, freeCaratPulls: 6_156 })
		expect(result(null)).toMatchObject({ freeCaratsSpent: 12_000, tenPulls: 8 })
	})
})

describe('a mixed plan, against its numbers from before Start counted fewer', () => {
	it.each([
		// Nothing on Start: what the site said before, to the carat.
		[null, null, [
			['0/30/26', 91_260, 664, 6_600, 1_300, 30, 4],
			['60/12/14', 85_040, 652, 2_100, 700, 12, 1],
			['50/0/0', 83_040, 603, 1_500, 0, 0, 1],
			['120/0/0', 83_370, 675, 12_000, 0, 0, 8],
			['7/0/0', 72_780, 492, 10_950, 0, 0, 7],
			['0/0/0', 63_290, 421, 6_000, 0, 0, 4],
		]],
		// 40 of its 60 are still to come, so it pays for them: 6,000 carats more, off
		// every later row. The figures it was before are the ones subtracted from.
		['start', null, [
			['0/30/26', 91_260, 664, 6_600, 1_300, 30, 4],
			['20/12/1', 83_400, 589, 10_050, 50, 12, 6], // was 60, max 629, 4,050 spent
			['50/0/5', 81_090 - 6_000, 555, 750, 250, 0, 0],
			['120/0/8', 82_170 - 6_000, 635, 10_800, 400, 0, 7],
			['7/0/0', 72_780 - 6_000, 452, 10_950, 0, 0, 7],
			['0/0/0', 63_290 - 6_000, 381, 6_000, 0, 0, 4],
		]],
		// 110 of its 120 are still to come, 16,500 carats. The rows before it stand.
		[null, 'start', [
			['0/30/26', 91_260, 664, 6_600, 1_300, 30, 4],
			['60/12/14', 85_040, 652, 2_100, 700, 12, 1],
			['50/0/0', 83_040, 603, 1_500, 0, 0, 1],
			['10/0/0', 81_640, 554, 28_500, 0, 0, 19], // was 120, max 664, 12,000 spent
			['7/0/0', 72_780 - 16_500, 382, 10_950, 0, 0, 7],
			['0/0/0', 63_290 - 16_500, 311, 6_000, 0, 0, 4],
		]],
	] as const)('banner 2 to %s, banner 4 to %s', (running, ahead, expected) => {
		expect(shown(mixed(running, ahead))).toEqual(expected)
	})
})
