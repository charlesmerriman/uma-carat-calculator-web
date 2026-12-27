/**
 * "Where a number comes from" (notes/admin-mode-plan.md, PR 16): the
 * projection's breakdown is the engine's own sum, never a second calculation.
 * With every income source on (recurring parts, events, multi-day events,
 * Champions Meetings and League of Heroes at a rank, a campaign
 * purchase), for every end date over the next 120 days:
 *
 *   - the breakdown's totals ARE incomeTo's answer, to the last bit;
 *   - its parts add up to those totals;
 *   - each dated part's entries add up to the part.
 *
 * This PR changes no number: incomeTo's own tests (useBannerResources,
 * cumulativeIncome, incomeLedger) run unchanged beside this one.
 */
import { fireEvent, render, screen, within } from "@testing-library/react"
import { describe, expect, it } from "vitest"
import { TraceCard } from "../components/admin/TraceCard"
import { closeAdminEditor, currentAdminSelection } from "../components/admin/adminSelection"
import { publishTrace } from "../components/admin/traceStore"
import { DEFAULT_CONSTANTS } from "../constants/gameConstants"
import type {
	AnniversaryEvent, CareerPeriod, ChampionsMeetingRank, ClubRank, IncomeLedgerRow, LeagueOfHeroesRank, TeamTrialsRank,
	UserPlannedPurchase, UserStats,
} from "../types"
import { traceFor, type TraceInputs } from "../components/carat-calculator/incomeTraces"
import { averageMonthlyIncome, monthlyWindowEnd } from "../hooks/useAverageMonthlyIncome"
import { createIncomeProjection, type IncomePart, type IncomeTotals } from "../utils/incomeProjection"

const NOW = new Date("2026-12-01T09:30:00Z")
const day = (n: number, time = "T22:00:00Z") => {
	const d = new Date(NOW)
	d.setUTCDate(d.getUTCDate() + n)
	return `${d.toISOString().split("T")[0]}${time}`
}

const stats = {
	current_carat: 0, current_paid_carat: 0, uma_ticket: 0, support_ticket: 0, uma_selector_ticket: 0,
	support_selector_ticket: 0, include_purchases_in_projection: true, webstore_bonus: true, daily_carat: true,
	training_pass: true, misc_earnings: true, monthly_shop_tickets: true, spend_tickets_on_banners: true,
	discounted_paid_pulls: false, full_price_paid_pulls: true, club_rank: 1, team_trials_rank: 1,
	champions_meeting_rank: 1, league_of_heroes_rank: 1, ssr_crystals: 0,
	careers_enabled: true, careers_per_day: 8, races_per_career: 12, rerolls_per_career: 1, sr_crystals: 0, ssr_shards: 0, sr_shards: 0,
} as unknown as UserStats

const rank = { id: 1, name: "Rank", income_amount: 3000, uma_ticket_amount: 2, support_ticket_amount: 1, ssr_shard_amount: 5, sr_shard_amount: 3 }

const row = (overrides: Partial<IncomeLedgerRow>): IncomeLedgerRow => ({
	date: day(5), kind: "event", source_id: 1, name: "Event", is_predicted: false,
	event_number: null, carats: 0, uma_tickets: 0, support_tickets: 0, ssr_shards: 0,
	ssr_crystals: 0, sr_shards: 0, sr_crystals: 0, ...overrides,
})

const ledger: IncomeLedgerRow[] = [
	row({ source_id: 11, name: "Story event", date: day(4), carats: 1200, uma_tickets: 3, ssr_crystals: 1 }),
	row({ source_id: 12, name: "Login campaign", date: day(40), carats: 500, support_tickets: 2, ssr_shards: 10 }),
	// Multi-day events: a share each day (backend reward_schedule.py), one
	// already running and one ahead.
	row({ source_id: 13, name: "Running event", date: day(-3), carats: 3000,
		payouts: [day(-3), day(2), day(7)], day_carats: [1000, 1000, 1000] }),
	row({ source_id: 14, name: "Later event", date: day(30), carats: 2400,
		payouts: [day(30), day(31)], day_carats: [1200, 1200] }),
	row({ source_id: 21, kind: "champions_meeting", name: "CM", date: day(9, "T21:59:59Z"), event_number: 55 }),
	row({ source_id: 22, kind: "league_of_heroes", name: "LoH", date: day(25, "T21:59:59Z"), event_number: 20 }),
]

// Two periods that overlap, so all four kinds of day are in the fixture.
const careerWeeks: CareerPeriod[] = [
	{ kind: "tp", value: 15, start: day(10, "T22:00:00Z"), end: day(30, "T21:59:59Z") },
	{ kind: "rewards", value: 200, start: day(20, "T22:00:00Z"), end: day(45, "T21:59:59Z") },
]

const campaign = {
	id: 1, name: "Anniversary", event_type: "anniversary", start_date: day(20), main_start_date: day(20),
	products: [{ id: 7, name: "Pack", product_type: "carat_pack", usd_cost: 9.99, paid_carat_amount: 1000, webstore_multiplier: 1.1, opens_at: null, jp_cutoff_date: null }],
} as unknown as AnniversaryEvent

const projection = createIncomeProjection({
	userStatsData: stats,
	clubRankData: [{ id: 1, name: "Club", income_amount: 3000 }] as ClubRank[],
	teamTrialsRankData: [{ id: 1, name: "TT", income_amount: 2500 }] as TeamTrialsRank[],
	championsMeetingRankData: [rank] as unknown as ChampionsMeetingRank[],
	leagueOfHeroesRankData: [rank] as unknown as LeagueOfHeroesRank[],
	anniversaryEventData: [campaign],
	userPlannedPurchaseData: [{ id: 1, product: 7, quantity: 2, target_uma: null, target_support: null }] as unknown as UserPlannedPurchase[],
	incomeLedger: ledger,
	careerPeriods: careerWeeks,
	constants: DEFAULT_CONSTANTS,
	now: NOW,
})

const FIELDS = ["freeCarats", "paidCarats", "umaTickets", "supportTickets", "ssrShards", "ssrCrystals"] as const
const sumOf = (parts: IncomePart[], field: (typeof FIELDS)[number]) => parts.reduce((sum, part) => sum + part[field], 0)

describe("the income breakdown", () => {
	const ends = Array.from({ length: 121 }, (_, n) => new Date(day(n, "T21:59:59Z")))

	it("is the engine's own answer, and its parts add up to it, on every end date", () => {
		for (const end of ends) {
			const engine: IncomeTotals = projection.incomeTo(end)
			const { totals, parts } = projection.incomeBreakdownTo(end)
			expect(totals).toEqual(engine)
			for (const field of FIELDS) expect(sumOf(parts, field)).toBeCloseTo(totals[field], 6)
		}
	})

	it("lists each dated part's entries, adding up to the part", () => {
		let sawEntries = 0
		for (const end of ends) {
			for (const part of projection.incomeBreakdownTo(end).parts.filter((item) => item.kind === "dated")) {
				const entries = part.entries ?? []
				sawEntries += entries.length
				const carats = entries.reduce((sum, entry) => sum + entry.freeCarats, 0)
				expect(carats).toBeCloseTo(part.freeCarats, 6)
				expect(entries.reduce((sum, entry) => sum + entry.paidCarats, 0)).toBeCloseTo(part.paidCarats, 6)
				expect(entries.reduce((sum, entry) => sum + entry.umaTickets, 0)).toBe(part.umaTickets)
			}
		}
		// The fixture really exercises every dated kind.
		expect(sawEntries).toBeGreaterThan(100)
		const far = projection.incomeBreakdownTo(ends[120]).parts
		for (const key of ["events", "champions_meeting", "league_of_heroes", "purchases"]) {
			expect(far.find((part) => part.key === key)?.entries?.length, key).toBeGreaterThan(0)
		}
	})

	it("gives every recurring part its working, adding up to the part exactly, on every end date", () => {
		// The working is shown only when it adds up (incomeWorking.addsUp), so a
		// missing one here means the engine and the working have drifted apart.
		for (const end of ends) {
			for (const part of projection.incomeBreakdownTo(end).parts.filter((item) => item.kind === "recurring")) {
				const pays = part.freeCarats || part.paidCarats || part.umaTickets || part.supportTickets || part.ssrShards
				if (pays) expect(part.working, `${part.key} on ${end.toISOString()}`).toBeDefined()
			}
		}
	})

	it("works careers as each kind of day x its own carats, below zero and all", () => {
		const careers = projection.incomeBreakdownTo(new Date(day(60, "T21:59:59Z"))).parts.find((part) => part.key === "careers")
		// The first reset is Dec 1 at 15:00, after the 09:30 the balances are from.
		expect(careers?.working?.terms.map((term) => [term.count, term.unit[1], term.each])).toEqual([
			[26, "ordinary days", expect.closeTo(-90)], [15, "days with double rewards", expect.closeTo(-68)],
			[10, "days at half TP", expect.closeTo(-50)], [10, "days at half TP with double rewards", expect.closeTo(-28)],
		])
		expect(careers?.freeCarats).toBe(26 * -90 + 15 * -68 + 10 * -50 + 10 * -28)
	})

	it("works the days before and after more rerolls as lines of their own", () => {
		const careerPeriods: CareerPeriod[] = [{ kind: "max_rerolls", value: 3, start: day(20), end: null }]
		const careers = createIncomeProjection({
			userStatsData: { ...stats, rerolls_per_career: 3 }, clubRankData: [], teamTrialsRankData: [], championsMeetingRankData: [], leagueOfHeroesRankData: [],
			anniversaryEventData: [], userPlannedPurchaseData: [], incomeLedger: [], careerPeriods, constants: DEFAULT_CONSTANTS, now: NOW,
		}).incomeBreakdownTo(new Date(day(60, "T21:59:59Z"))).parts.find((part) => part.key === "careers")
		// The resets of day 0 to day 20, then day 21 to day 60.
		expect(careers?.working?.terms.map((term) => [term.count, term.unit[1], Math.round(term.each)])).toEqual([
			[21, "ordinary days with 1 reroll", -90],
			[40, "ordinary days with 3 rerolls", -570],
		])
		expect(careers?.freeCarats).toBe(21 * -90 + 40 * -570)
	})

	it("works the daily carats as days x the blended rate, rounded up to the next 10", () => {
		const end = new Date(day(24, "T21:59:59Z"))
		const daily = projection.incomeBreakdownTo(end).parts.find((part) => part.key === "daily")
		const rate = DEFAULT_CONSTANTS.daily_base_carats + DEFAULT_CONSTANTS.weekly_bonus_carats / 7
		expect(daily?.working?.terms).toEqual([{ count: 24, unit: ["day", "days"], each: rate, pays: "freeCarats" }])
		expect(daily?.freeCarats).toBe(Math.ceil((24 * rate) / 10) * 10)
	})
})

describe("the traces X-ray opens on the Calculator (incomeTraces.traceFor, notes/data-lab-plan.md PR 7)", () => {
	// The bridge publishes what `traceFor` answers, so this is the shipped code.
	const purchases = [{ id: 1, product: 7, quantity: 2, target_uma: null, target_support: null }] as unknown as UserPlannedPurchase[]
	const inputs: TraceInputs = {
		userStatsData: stats,
		clubRankData: [{ id: 1, name: "Club", income_amount: 3000 }] as ClubRank[],
		teamTrialsRankData: [{ id: 1, name: "TT", income_amount: 2500 }] as TeamTrialsRank[],
		championsMeetingRankData: [rank] as unknown as ChampionsMeetingRank[],
		leagueOfHeroesRankData: [rank] as unknown as LeagueOfHeroesRank[],
		anniversaryEventData: [campaign],
		userPlannedPurchaseData: purchases,
		incomeLedger: ledger,
		careerPeriods: careerWeeks,
		constants: DEFAULT_CONSTANTS,
		userPlannedBannerData: [],
	}

	it("the monthly tiles: the engine's breakdown divides down to the tiles' own figures, on every clock tried", () => {
		// The tiles add their income up themselves (useAverageMonthlyIncome).
		// 150 clocks: each of 50 days back from the fixture's, at three hours of the day.
		for (let back = 0; back < 50; back += 1) {
			for (const hour of [0, 9, 22]) {
				const now = new Date(NOW)
				now.setUTCDate(now.getUTCDate() - back)
				now.setUTCHours(hour, 30, 0, 0)
				const trace = traceFor("monthly", inputs, now)
				const at = now.toISOString()
				expect(trace?.monthly?.agrees, at).toBe(true)
				// The figures beside the breakdown ARE the tiles', from the tiles' own function.
				expect(trace?.monthly, at).toMatchObject(averageMonthlyIncome(inputs, now))
				expect(trace?.end, at).toBe(monthlyWindowEnd(now).toISOString())
			}
		}
	})

	it("the monthly tiles: every currency really pays, and campaign purchases are left out", () => {
		const trace = traceFor("monthly", inputs, NOW)
		const tiles = trace?.monthly
		for (const figure of [tiles?.carats, tiles?.umaTickets, tiles?.supportTickets, tiles?.ssrShards]) expect(figure).toBeGreaterThan(0)
		// The plan holds a purchase, and the rows' breakdown lists it; the tiles' never does.
		expect(trace?.breakdown.parts.find((part) => part.key === "purchases")?.entries ?? []).toEqual([])
		expect(trace?.breakdown.totals.paidCarats).toBe(
			createIncomeProjection({ ...inputs, userPlannedPurchaseData: [], now: NOW }).incomeTo(monthlyWindowEnd(NOW)).paidCarats,
		)
	})

	it("a chart day: the engine's answer to that instant, purchases included, named by its UTC date", () => {
		const dayEnd = new Date(day(60, "T23:59:59.999Z"))
		const trace = traceFor(`day-${dayEnd.getTime()}`, inputs, NOW)
		expect(trace?.breakdown.totals).toEqual(projection.incomeTo(dayEnd))
		expect(trace?.utcDay).toBe(true)
		// The chart's first point is the only one on a midnight.
		expect(traceFor(`day-${new Date(day(0, "T00:00:00Z")).getTime()}`, inputs, NOW)?.utcDay).toBe(true)
		expect(trace?.monthly).toBeUndefined()
		// A banner's end is an instant, read on the viewer's clock like its row.
		const instant = new Date(day(60, "T21:59:59Z"))
		expect(traceFor(`day-${instant.getTime()}`, inputs, NOW)?.utcDay).toBe(false)
		expect(traceFor("day-nonsense", inputs, NOW)).toBeNull()
	})

	it("a row that is not in the plan has no trace", () => {
		expect(traceFor("3", inputs, NOW)).toBeNull()
	})

	it("the card shows the tiles' figures over the parts, and says the window", () => {
		const trace = traceFor("monthly", inputs, NOW)!
		publishTrace(trace)
		render(<TraceCard id="monthly" />)
		expect(screen.getByText(new RegExp(`^${trace.monthly!.carats.toLocaleString("en-US")} carats, .* a month$`))).toBeInTheDocument()
		// The window ends on a UTC midnight and is read in UTC: 2027/5/1, whatever the viewer's zone.
		expect(screen.getByText(/Income up to 2027\/5\/1, before any spending and with no campaign purchases/)).toBeInTheDocument()
		expect(screen.getByText(/The tiles are this over 5 months\./)).toBeInTheDocument()
		expect(screen.getByRole("region", { name: "Every day" })).toBeInTheDocument()
	})

	it("the card lists no parts when the two sums differ, and says so", () => {
		const trace = traceFor("monthly", inputs, NOW)!
		publishTrace({ ...trace, monthly: { ...trace.monthly!, carats: 1, agrees: false } })
		render(<TraceCard id="monthly" />)
		expect(screen.getByRole("alert")).toHaveTextContent("so the parts are not listed")
		expect(screen.queryByRole("region", { name: "Every day" })).not.toBeInTheDocument()
	})
})

describe("the trace card", () => {
	it("shows the row's total, its parts by kind, and opens the record behind a line", () => {
		const end = day(60, "T21:59:59Z")
		const breakdown = projection.incomeBreakdownTo(new Date(end))
		publishTrace({ id: "0", title: "A banner", end, breakdown, clubRankId: 1, teamTrialsRankId: 1 })
		render(<TraceCard id="0" />)
		expect(screen.getByText(`${Math.round(breakdown.totals.freeCarats).toLocaleString("en-US")} carats`, { exact: false })).toBeTruthy()
		const daily = within(screen.getByRole("region", { name: "Every day" }))
		fireEvent.click(daily.getByRole("button", { name: "Club rank" }))
		expect(currentAdminSelection()).toMatchObject({ kind: "record", resource: "clubrank", id: "1" })
		const dated = within(screen.getByRole("region", { name: "On their dates" }))
		// Event rewards come by kind, closed: this ledger says no kind, so there is one.
		expect(dated.queryByRole("button", { name: "Story event" })).toBeNull()
		fireEvent.click(dated.getByRole("button", { name: /^Other events/ }))
		fireEvent.click(dated.getByRole("button", { name: "Story event" }))
		expect(currentAdminSelection()).toMatchObject({ resource: "storyevent", id: "11" })
		closeAdminEditor(true)
		publishTrace(null)
	})

	it("lists event rewards by kind, adding up to the line, the most carats first", () => {
		const kinds: Record<number, string> = { 11: "story", 12: "login_gift", 13: "login_gift" }
		const inputs = (rows: IncomeLedgerRow[]): TraceInputs => ({
			userStatsData: stats, clubRankData: [], teamTrialsRankData: [], championsMeetingRankData: [], leagueOfHeroesRankData: [],
			anniversaryEventData: [], userPlannedPurchaseData: [], incomeLedger: rows, careerPeriods: null, constants: DEFAULT_CONSTANTS, userPlannedBannerData: [],
			eventKinds: new Map([["story", "Story events"], ["login_gift", "Login gift"]]),
		})
		const id = `day-${new Date(day(60, "T21:59:59Z")).getTime()}`
		const trace = traceFor(id, inputs(ledger.map((one) => ({ ...one, event_kind: kinds[one.source_id] ?? null }))), NOW)!
		// The kinds move no total.
		expect(trace.breakdown.totals).toEqual(traceFor(id, inputs(ledger), NOW)!.breakdown.totals)
		publishTrace(trace)
		render(<TraceCard id={id} />)
		const dated = within(screen.getByRole("region", { name: "On their dates" }))
		const groups = dated.getAllByRole("button", { expanded: false })
		const carats = groups.map((group) => Number(/([\d,]+) carats/.exec(group.lastElementChild?.textContent ?? "")?.[1].replace(/,/g, "") ?? 0))
		expect(groups.map((group) => /^\D+/.exec(group.textContent ?? "")?.[0])).toEqual(expect.arrayContaining(["Story events", "Login gift", "Other events"]))
		expect(carats).toEqual([...carats].sort((a, b) => b - a))
		expect(carats.reduce((sum, value) => sum + value, 0)).toBe(trace.breakdown.parts.find((part) => part.key === "events")!.freeCarats)
		publishTrace(null)
	})

	it("names a bought pack and splits its free bonus from its paid carats", () => {
		const end = day(60, "T21:59:59Z")
		publishTrace({ id: "0", title: "A banner", end, breakdown: projection.incomeBreakdownTo(new Date(end)), clubRankId: 1, teamTrialsRankId: 1 })
		render(<TraceCard id="0" />)
		expect(screen.getByText("Anniversary: 2x Pack").nextSibling).toHaveTextContent("200 carats, 2,000 paid carats")
		publishTrace(null)
	})

	it("shows a recurring line's working under it", () => {
		const end = day(24, "T21:59:59Z")
		publishTrace({ id: "0", title: "A banner", end, breakdown: projection.incomeBreakdownTo(new Date(end)), clubRankId: 1, teamTrialsRankId: 1 })
		render(<TraceCard id="0" />)
		const daily = within(screen.getByRole("region", { name: "Every day" }))
		// 24 days at 75 a day plus 150 a week: 2,314.29, rounded up to 2,320.
		expect(daily.getByText("24 days × 96.43 carats = 2,314.29, rounded up to 2,320")).toBeInTheDocument()
		expect(daily.getByText(/^\d+ weeks? × 2,500 carats$/)).toBeInTheDocument()
		publishTrace(null)
	})
})
