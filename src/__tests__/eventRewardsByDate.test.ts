/**
 * The running totals behind the projection (eventRewardsByDate) against the
 * plain walk over the ledger (cumulativeEventRewards), which reads as the rule
 * itself. They must agree exactly, never "closely": a difference of one carat
 * is a wrong number on a row.
 *
 * First the two functions, on every day and at every instant something pays.
 * Then whole plans: the rows, the chart's line and the breakdown, with the
 * projection reading one and then the other.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { DEFAULT_CONSTANTS } from "../constants/gameConstants"
import { projectBannerResources } from "../hooks/useBannerResources"
import { DEFAULT_GUEST_STATS } from "../services/guestMigration"
import type {
	AnniversaryEvent, CareerPeriod, ChampionsMeetingRank, ClubRank, IncomeLedgerRow, LeagueOfHeroesRank,
	TeamTrialsRank, UserPlannedBanner, UserPlannedPurchase, UserStats, UserStepUpSelection,
} from "../types"
import { buildCaratForecast } from "../utils/caratForecast"
import { cumulativeEventRewards, eventRewardsByDate, parseLedger } from "../utils/incomeLedger"
import { createIncomeProjection, projectionWalkOrder } from "../utils/incomeProjection"
import { addUtcDays, endOfUtcDay } from "../utils/utcDates"

// The projection reads the running totals, or the plain walk while `plainWalk` is on.
const engine = vi.hoisted(() => ({ plainWalk: false, lookups: 0 }))
vi.mock("../utils/incomeLedger", async (importActual) => {
	const actual = await importActual<typeof import("../utils/incomeLedger")>()
	return {
		...actual,
		eventRewardsByDate: (...[ledger, now]: Parameters<typeof actual.eventRewardsByDate>) => {
			if (engine.plainWalk) return (end: Date) => actual.cumulativeEventRewards(ledger, now, end)
			const lookUp = actual.eventRewardsByDate(ledger, now)
			return (end: Date) => {
				engine.lookups += 1
				return lookUp(end)
			}
		},
	}
})

const NOW = new Date("2026-12-30T16:20:00Z")
const DAY = 86_400_000
const DAYS_AHEAD = 760
const iso = (days: number, hour = 22) => {
	const date = addUtcDays(new Date("2026-12-30T00:00:00Z"), days)
	date.setUTCHours(hour)
	return date.toISOString()
}

/** The same "random" numbers on every run, so a failure can be run again. */
function numbers(seed: number) {
	let state = seed
	return (below: number) => {
		state = (state * 1_103_515_245 + 12_345) % 2_147_483_648
		return Math.floor((state / 2_147_483_648) * below)
	}
}

const row = (extra: Partial<IncomeLedgerRow>): IncomeLedgerRow => ({
	date: iso(1), kind: "event", source_id: 1, name: "Event", is_predicted: false, event_number: null, carats: 0,
	uma_tickets: 0, support_tickets: 0, ssr_shards: 0, ssr_crystals: 0, sr_shards: 0, sr_crystals: 0, ...extra,
})

/** About as many rows as the site serves, from a year back to two and a half ahead. */
function bigLedger(count = 600): IncomeLedgerRow[] {
	const next = numbers(20261230)
	const rows = Array.from({ length: count }, (_, index) => {
		const start = next(1_270) - 365
		const days = next(4) === 0 ? 2 + next(6) : 1
		const day_carats = days > 1 ? Array.from({ length: days }, () => next(900)) : []
		return row({
			source_id: index,
			date: iso(start, next(2) ? 22 : 15),
			carats: days > 1 ? day_carats.reduce((sum, carats) => sum + carats, 0) : next(3_000),
			uma_tickets: next(4), support_tickets: next(4), ssr_shards: next(20), ssr_crystals: next(2), sr_shards: next(30), sr_crystals: next(3),
			...(days > 1 && { day_carats, payouts: day_carats.map((_, day) => iso(start + day, day ? 15 : 22)) }),
		})
	})
	const races = Array.from({ length: 30 }, (_, index) => [
		row({ kind: "champions_meeting", source_id: index, event_number: 21 + index, date: iso(12 + index * 28) }),
		row({ kind: "league_of_heroes", source_id: index, event_number: 4 + index, date: iso(20 + index * 45) }),
	]).flat()
	return [
		...rows,
		...races,
		// Pays on the minute the balances are from, a second before it, and a second after.
		row({ name: "At now", date: NOW.toISOString(), carats: 111, uma_tickets: 1 }),
		row({ name: "Just paid", date: new Date(NOW.getTime() - 1_000).toISOString(), carats: 222, uma_tickets: 1 }),
		row({ name: "Next", date: new Date(NOW.getTime() + 1_000).toISOString(), carats: 333, uma_tickets: 1 }),
		// Half paid already: its tickets are in the balance, its last days are not.
		row({ name: "Running", date: iso(-3), carats: 3_000, uma_tickets: 5, payouts: [iso(-3), iso(1), iso(4)], day_carats: [1_000, 1_200, 800] }),
		// Lists that don't line up pay everything at the start.
		row({ name: "Odd lists", date: iso(9), carats: 900, payouts: [iso(9), iso(10), iso(11)], day_carats: [450, 450] }),
		// Nothing but hint books, and a date that doesn't parse.
		row({ name: "Books", date: iso(6), hint_books: [8, 4, 2, 1] }),
		row({ name: "No date", date: "", carats: 5_000, uma_tickets: 9 }),
	]
}

const LEDGER = bigLedger()

beforeEach(() => {
	vi.useFakeTimers({ toFake: ["Date"], now: NOW })
	engine.plainWalk = false
	engine.lookups = 0
})
afterEach(() => {
	vi.useRealTimers()
})

describe("eventRewardsByDate", () => {
	// Fewer rows than the site serves: every date walks every row, and 600 of them outran CI's five seconds.
	const ledger = parseLedger(bigLedger(150))
	const instants = ledger.flatMap((item) => [item.parsedDate, ...item.parsedPayouts]).map((date) => date.getTime()).filter(Number.isFinite)
	const ends = [
		...Array.from({ length: DAYS_AHEAD + 30 }, (_, day) => endOfUtcDay(addUtcDays(NOW, day - 30)).getTime()),
		...Array.from({ length: DAYS_AHEAD }, (_, day) => new Date(iso(day, 21)).getTime() + 3_599_000),
		...instants.flatMap((at) => [at - 1, at, at + 1]),
	].map((at) => new Date(at))

	it.each([
		["the clock", NOW],
		["a balance date in the middle of an event", new Date("2026-12-28T09:00:00Z")],
		["a balance date a year back", new Date(NOW.getTime() - 365 * DAY)],
		["a day after everything", new Date("2031-01-01T00:00:00Z")],
	])("gives the plain walk's answer on every date, from %s", (_, now) => {
		const lookUp = eventRewardsByDate(ledger, now)
		const differ = ends.filter((end) => JSON.stringify(lookUp(end)) !== JSON.stringify(cumulativeEventRewards(ledger, now, end)))
		expect(ends.length).toBeGreaterThan(2_500)
		expect(differ).toStrictEqual([])
		// Under 2 s here; CI's slower machine went past the usual 5 s.
	}, 30_000)

	it("answers nothing for an empty ledger and for a date that doesn't parse", () => {
		for (const end of [NOW, new Date("")]) {
			expect(eventRewardsByDate([], NOW)(end)).toStrictEqual(cumulativeEventRewards([], NOW, end))
			expect(eventRewardsByDate(ledger, NOW)(new Date(""))).toStrictEqual(cumulativeEventRewards(ledger, NOW, new Date("")))
		}
	})
})

// ── Whole plans ───────────────────────────────────────────────────────────────

const window = (id: number, start: number, length: number) => ({
	id, name: `Banner ${id}`, start_date: iso(start), end_date: new Date(new Date(iso(start + length)).getTime() - 1_000).toISOString(),
})
const uma = (id: number, start: number, extra: Partial<UserPlannedBanner> = {}) => ({
	id, number_of_pulls: 120, reserved_copies: 0,
	banner_uma: {
		id, name: `Uma ${id}`, admin_comments: "", free_pulls: 10, is_recommended: false, banner_timeline: window(id, start, 10),
		umas: [{ id: 500 + id, name: `Card ${id}`, image: "", first_jp_date: "2023-01-01", is_time_limited: false, is_three_star: true }],
	},
	...extra,
}) as unknown as UserPlannedBanner
const support = (id: number, start: number, extra: Partial<UserPlannedBanner> = {}) => ({
	id, number_of_pulls: 200, reserved_copies: 0,
	banner_support: {
		id, name: `Support ${id}`, admin_comments: "", free_pulls: 0, is_recommended: false, banner_timeline: window(id, start, 12),
		support_cards: [{ id: 700 + id, name: `Card ${id}`, image: "", first_jp_date: "2023-01-01" }],
	},
	...extra,
}) as unknown as UserPlannedBanner
const stepUp = (id: number, start: number, extra: Partial<UserPlannedBanner> = {}) => ({
	id, number_of_pulls: 10, reserved_copies: 0,
	banner_step_up: { id, name: `Step-up ${id}`, card_type: "uma", max_steps: 15, jp_cutoff_date: "2024-06-01", banner_timeline: window(id, start, 14) },
	...extra,
}) as unknown as UserPlannedBanner

const PLAN = [uma(1, -4), support(2, 3), uma(3, 30), uma(4, 33, { number_of_pulls: 400 }), support(5, 90), uma(6, 200), support(7, 480), uma(8, 700)]
const UMA_BANNERS = PLAN.flatMap((banner) => (banner.banner_uma ? [banner.banner_uma] : []))
const SUPPORT_BANNERS = PLAN.flatMap((banner) => (banner.banner_support ? [banner.banner_support] : []))

const account: UserStats = {
	...DEFAULT_GUEST_STATS,
	current_carat: 41_250, current_paid_carat: 6_300, uma_ticket: 14, support_ticket: 9, ssr_crystals: 2, ssr_shards: 13,
	daily_carat: true, training_pass: true, misc_earnings: true, monthly_shop_tickets: true, discounted_paid_pulls: true, full_price_paid_pulls: true,
	club_rank: 1, team_trials_rank: 1, champions_meeting_rank: 1, league_of_heroes_rank: 1,
	careers_enabled: true, careers_per_day: 8, races_per_career: 12, rerolls_per_day: 8,
}
const race = { id: 1, name: "Rank", income_amount: 2_800, uma_ticket_amount: 2, support_ticket_amount: 1, ssr_shard_amount: 5, sr_shard_amount: 3 }
const product = (id: number, product_type: string) => ({
	id, name: `Pack ${id}`, product_type, usd_cost: 59.99, paid_carat_amount: product_type === "carat_pack" ? 7_500 : 0,
	webstore_multiplier: 1.1, opens_at: null, jp_cutoff_date: product_type === "carat_pack" ? null : "2024-12-31",
})
const anniversary = {
	id: 1, name: "Anniversary", event_type: "anniversary", start_date: iso(25), main_start_date: iso(31),
	products: [product(7, "carat_pack"), product(8, "uma_selector"), product(9, "support_selector")],
} as unknown as AnniversaryEvent
const bought = (id: number, quantity: number, target: Partial<UserPlannedPurchase> = {}) =>
	({ id, product: id, quantity, target_uma: null, target_support: null, ...target }) as unknown as UserPlannedPurchase
const careerPeriods: CareerPeriod[] = [{ kind: "tp", value: 15, start: iso(10), end: iso(40) }]

interface Plan {
	stats?: Partial<UserStats>
	banners?: UserPlannedBanner[]
	purchases?: UserPlannedPurchase[]
	picks?: UserStepUpSelection[]
}

const PLANS: [string, Plan][] = [
	["a guest's", { stats: DEFAULT_GUEST_STATS }],
	["an account's, with every income on", {}],
	["one with step-ups, picks and reserved copies", {
		banners: [...PLAN, stepUp(20, 30, { reserved_copies: 1 }), stepUp(21, 120), stepUp(22, 480, { reserved_copies: 2 })],
		picks: [{ banner_step_up: 21, uma: 503, support: null, slot: 1, is_target: true }],
	}],
	["one paying with selectors", {
		stats: { uma_selector_ticket: 1, support_selector_ticket: 1, include_purchases_in_projection: true },
		banners: PLAN.map((banner) => ({ ...banner, reserved_copies: 1 })),
		purchases: [bought(8, 1, { target_uma: 503 }), bought(9, 2)],
	}],
	["one with campaign purchases", {
		stats: { include_purchases_in_projection: true, webstore_bonus: true }, purchases: [bought(7, 3)],
	}],
	["one with a balance date", { stats: { balances_at: "2026-12-11T18:00:00Z" } }],
	["one with rows counted early, left out, and daily pulls outside it", {
		stats: { daily_pulls_other_uma_banners: true, daily_pulls_other_support_banners: true },
		banners: PLAN.map((banner, index) => ({
			...banner, ...(index === 2 && { count_to: "start" as const }), ...(index === 4 && { excluded_from_projection: true }),
		})),
	}],
]

/** Everything the calculator reads off the engine for one plan. */
function everythingShown({ stats, banners = PLAN, purchases = [], picks = [] }: Plan, plainWalk: boolean) {
	engine.plainWalk = plainWalk
	const userStatsData = { ...account, ...stats }
	const inputs = {
		userStatsData, userPlannedBannerData: banners, incomeLedger: LEDGER, careerPeriods, constants: DEFAULT_CONSTANTS,
		clubRankData: [{ id: 1, name: "Club", income_amount: 3_000 }] as ClubRank[],
		teamTrialsRankData: [{ id: 1, name: "TT", income_amount: 2_500 }] as TeamTrialsRank[],
		championsMeetingRankData: [race] as unknown as ChampionsMeetingRank[],
		leagueOfHeroesRankData: [race] as unknown as LeagueOfHeroesRank[],
		anniversaryEventData: [anniversary], userPlannedPurchaseData: purchases, userStepUpSelectionData: picks,
		umaBannerData: UMA_BANNERS, supportBannerData: SUPPORT_BANNERS,
	}
	const plan = projectBannerResources(inputs)
	const projection = createIncomeProjection({ ...inputs, now: plan.now })
	const forecast = buildCaratForecast({
		projection, resources: plan.rows, backgroundSpends: plan.backgroundSpends,
		walkOrder: projectionWalkOrder(banners, plan.now),
		currentFreeCarats: userStatsData.current_carat, currentPaidCarats: userStatsData.current_paid_carat,
		currentUmaTickets: userStatsData.uma_ticket, currentSupportTickets: userStatsData.support_ticket,
		uncap: { crystals: userStatsData.ssr_crystals, shards: userStatsData.ssr_shards, shardsPerCrystal: DEFAULT_CONSTANTS.shards_per_crystal },
	})
	const days = Array.from({ length: DAYS_AHEAD }, (_, day) => projection.incomeTo(endOfUtcDay(addUtcDays(plan.now, day))))
	const breakdowns = Array.from({ length: 25 }, (_, month) => projection.incomeBreakdownTo(new Date(iso(month * 30))))
	return { ...plan, forecast, days, breakdowns }
}

describe("a plan reads the same either way", () => {
	it.each(PLANS)("%s", (_, plan) => {
		const before = everythingShown(plan, true)
		const after = everythingShown(plan, false)
		// The second run really did read the running totals, for a chart and a plan worth comparing.
		expect(engine.lookups).toBeGreaterThan(1_000)
		expect(after.forecast!.points.length).toBeGreaterThan(300)
		expect(after.rows.some((item) => item.freeCarats !== 0)).toBe(true)
		expect(after).toStrictEqual(before)
	})
})
