/**
 * The Lab's Ledger (notes/data-lab-plan.md, PR 4): the planner's income laid
 * out per banner window and per day, WITHOUT a second engine.
 *
 * The engine answers "income up to this end date" and nothing else
 * (.claude/rules/income-engine.md). The Ledger's windows are subtractions of
 * two such answers, so what is held here is:
 *
 *   - "To this date" is incomeTo's answer for the row's end, to the last bit;
 *   - each column of windows adds up to the engine's part for the last row;
 *   - each row's cells add up to its window;
 *   - the day rows add up to the engine's total for the last day;
 *   - a cell's entries add up to the cell, or carry no amounts at all.
 *
 * The fixture is incomeBreakdown.test.tsx's: every income source on.
 */
import { describe, expect, it } from "vitest"
import { bannerEnds, ledgerCsv, ledgerTotals, oddCells, oddDays } from "../components/admin/panel/lab/ledgerRows"
import { EMPTY_SAMPLE, readSample, sampleStats } from "../components/admin/panel/lab/ledgerProfile"
import { INCOME_LABELS } from "../utils/incomeLabels"
import { LEDGER_CURRENCIES, buildLedger, dayEnds, type Ledger, type LedgerCurrency } from "../utils/incomeWindows"
import { DEFAULT_CONSTANTS } from "../constants/gameConstants"
import type {
	AnniversaryEvent, ChampionsMeetingRank, ClubRank, IncomeLedgerRow, LeagueOfHeroesRank, TeamTrialsRank,
	UserPlannedPurchase, UserStats,
} from "../types"
import { createIncomeProjection } from "../utils/incomeProjection"

const NOW = new Date("2026-12-01T09:30:00Z")
const day = (n: number, time = "T22:00:00Z") => {
	const d = new Date(NOW)
	d.setUTCDate(d.getUTCDate() + n)
	return `${d.toISOString().split("T")[0]}${time}`
}

const stats = {
	...sampleStats(EMPTY_SAMPLE),
	include_purchases_in_projection: true, webstore_bonus: true, daily_carat: true, training_pass: true,
	misc_earnings: true, monthly_shop_tickets: true, club_rank: 1, team_trials_rank: 1,
	champions_meeting_rank: 1, league_of_heroes_rank: 1,
} satisfies UserStats

const rank = { id: 1, name: "Rank", income_amount: 3000, uma_ticket_amount: 2, support_ticket_amount: 1, ssr_shard_amount: 5, sr_shard_amount: 3 }

const row = (overrides: Partial<IncomeLedgerRow>): IncomeLedgerRow => ({
	date: day(5), kind: "event", source_id: 1, name: "Event", is_predicted: false,
	event_number: null, carats: 0, uma_tickets: 0, support_tickets: 0, ssr_shards: 0,
	ssr_crystals: 0, sr_shards: 0, sr_crystals: 0, ...overrides,
})

const ledgerRows: IncomeLedgerRow[] = [
	row({ source_id: 11, name: "Story event", date: day(4), carats: 1200, uma_tickets: 3, ssr_crystals: 1 }),
	row({ source_id: 12, name: "Login campaign", date: day(40), carats: 500, support_tickets: 2, ssr_shards: 10 }),
	// A multi-day event already running, and one ahead: a share each payout day.
	row({ source_id: 13, name: "Running event", date: day(-3), carats: 3000,
		payouts: [day(-3), day(2), day(7)], day_carats: [1000, 1000, 1000] }),
	row({ source_id: 14, name: "Later event", date: day(30), carats: 2400,
		payouts: [day(30), day(31)], day_carats: [1200, 1200] }),
	// Legend Races: one row per race, sharing the event's id.
	row({ source_id: 15, name: "Legend Race: Oguri Cap", date: day(50), carats: 100 }),
	row({ source_id: 15, name: "Legend Race: Tamamo Cross", date: day(53), carats: 100 }),
	row({ source_id: 21, kind: "champions_meeting", name: "CM", date: day(9, "T21:59:59Z"), event_number: 55 }),
	row({ source_id: 22, kind: "league_of_heroes", name: "LoH", date: day(25, "T21:59:59Z"), event_number: 20 }),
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
	incomeLedger: ledgerRows,
	careerPeriods: [],
	constants: DEFAULT_CONSTANTS,
	now: NOW,
})

// Banners of uneven length, two of them ending together, one already over.
const banners = [
	{ id: 1, name: "Over", end_date: day(-1, "T21:59:59Z"), image: "" },
	{ id: 2, name: "First", end_date: day(6, "T21:59:59Z"), image: "first.png" },
	{ id: 3, name: "Second", end_date: day(20, "T21:59:59Z"), image: "" },
	{ id: 4, name: "Second's pair", end_date: day(20, "T21:59:59Z"), image: "" },
	{ id: 2, name: "First", end_date: day(6, "T21:59:59Z"), image: "first.png" },
	{ id: 5, name: "Third", end_date: day(33, "T21:59:59Z"), image: "" },
	{ id: 6, name: "Fourth", end_date: day(61, "T21:59:59Z"), image: "" },
	{ id: 7, name: "Fifth", end_date: day(110, "T21:59:59Z"), image: "" },
]
const ends = bannerEnds(banners, NOW)
const CURRENCIES = LEDGER_CURRENCIES.map((item) => item.key)
const columnSum = (ledger: Ledger, key: string) => ledger.rows.reduce((sum, item) => sum + item.cells[key].amount, 0)

describe("the Ledger's rows", () => {
	it("has one row per banner end ahead, in order, with banners that end together sharing it", () => {
		expect(ends.map((end) => end.label)).toEqual(["First", "Second", "Third", "Fourth", "Fifth"])
		expect(ends[1].others).toEqual(["Second's pair"])
		expect(ends[0].picture).toBe("first.png")
		expect(ends[1].picture).toBeNull()
	})

	it.each(CURRENCIES)("shows the engine's own total to each date, and windows that add up to it (%s)", (currency: LedgerCurrency) => {
		const ledger = buildLedger(projection, ends, currency)
		let running = 0
		for (const item of ledger.rows) {
			// The engine's answer, untouched.
			expect(item.toDate).toBe(projection.incomeTo(item.end.end)[currency])
			running += item.window
			expect(running).toBeCloseTo(item.toDate, 6)
			// A row's cells are its window.
			const cells = Object.values(item.cells).reduce((sum, cell) => sum + cell.amount, 0)
			expect(cells).toBeCloseTo(item.window, 6)
		}
		// Each source's column is the engine's part for the last banner.
		const last = projection.incomeBreakdownTo(ends[ends.length - 1].end)
		for (const part of last.parts) expect(columnSum(ledger, part.key), part.key).toBeCloseTo(part[currency], 6)
	})

	it("totals each column, and the windows, to the engine's figures for the last end", () => {
		const ledger = buildLedger(projection, ends, "freeCarats")
		const totals = ledgerTotals(ledger)
		const last = projection.incomeBreakdownTo(ends[ends.length - 1].end)
		for (const part of last.parts) {
			if (part.key in totals.cells) expect(totals.cells[part.key], part.key).toBeCloseTo(part.freeCarats, 6)
		}
		expect(Object.keys(totals.cells)).toEqual(ledger.columns.map((column) => column.key))
		expect(totals.window).toBeCloseTo(ledger.rows.reduce((sum, item) => sum + item.window, 0), 6)
	})

	it("lists only the sources that pay in the balance shown", () => {
		const paid = buildLedger(projection, ends, "paidCarats").columns.map((column) => column.key)
		// The training pass pays free carats and tickets, never paid carats.
		expect(paid).toEqual(["daily_carat_pack", "purchases"])
		const carats = buildLedger(projection, ends, "freeCarats").columns.map((column) => column.key)
		expect(carats).toContain("daily")
		expect(carats).toContain("events")
		expect(carats).not.toContain("shop_tickets")
		for (const key of carats) expect(INCOME_LABELS[key], key).toBeDefined()
	})

	it("lists what paid inside each window, adding up to the cell", () => {
		const ledger = buildLedger(projection, ends, "freeCarats")
		const names = (index: number, key: string) => ledger.rows[index].cells[key].entries.map((entry) => entry.name)
		// The running event pays its second share in the first window and its third in the second.
		expect(names(0, "events")).toEqual(["Story event", "Running event"])
		expect(ledger.rows[0].cells.events.entries[1].amount).toBe(1000)
		expect(names(1, "events")).toEqual(["Running event"])
		expect(names(1, "champions_meeting")).toEqual(["CM"])
		expect(names(2, "league_of_heroes")).toEqual(["LoH"])
		// Two Legend Races share one event id and stay two entries.
		expect(names(3, "events")).toEqual(expect.arrayContaining(["Legend Race: Oguri Cap", "Legend Race: Tamamo Cross"]))
		for (const item of ledger.rows) {
			for (const [key, cell] of Object.entries(item.cells)) {
				if (cell.entries.length === 0 || cell.entries[0].amount === null) continue
				expect(cell.entries.reduce((sum, entry) => sum + (entry.amount ?? 0), 0), key).toBeCloseTo(cell.amount, 2)
			}
		}
	})

	it("lists a purchase in its window by name, its paid carats apart from the free bonus", () => {
		const paid = buildLedger(projection, ends, "paidCarats")
		// Credited at 22:00 UTC on day 20, a second after the second banner ends: the third window's.
		expect(paid.rows[1].cells.purchases.amount).toBe(0)
		const bought = paid.rows[2].cells.purchases
		expect(bought.amount).toBeGreaterThan(0)
		expect(bought.entries).toHaveLength(1)
		expect(bought.entries[0]).toMatchObject({ name: "Anniversary: 2x Pack", amount: bought.amount })
		const free = buildLedger(projection, ends, "freeCarats").rows[2].cells.purchases
		expect(free.entries[0].amount).toBe(free.amount)
		// And in no other window.
		expect(paid.rows.filter((item) => item.cells.purchases.entries.length > 0)).toHaveLength(1)
	})
})

describe("the Ledger by day", () => {
	const days = dayEnds(NOW, 120)

	it("is whole UTC days, today's first at any hour", () => {
		expect(days[0].end.toISOString()).toBe("2026-12-01T23:59:59.999Z")
		expect(days[1].end.toISOString()).toBe("2026-12-02T23:59:59.999Z")
		expect(dayEnds(new Date("2026-12-01T23:00:00Z"), 1)[0].end.toISOString()).toBe("2026-12-01T23:59:59.999Z")
	})

	// Not to each banner's window any more: a banner ends at 21:59:59 and the day goes on for two hours.
	it.each(CURRENCIES)("has day rows that add up to the engine's total for the last day (%s)", (currency: LedgerCurrency) => {
		const byDay = buildLedger(projection, days, currency)
		const { totals, parts } = projection.incomeBreakdownTo(days[days.length - 1].end)
		expect(byDay.rows.reduce((sum, item) => sum + item.window, 0)).toBeCloseTo(totals[currency], 6)
		for (const part of parts) expect(columnSum(byDay, part.key), part.key).toBeCloseTo(part[currency], 6)
	})

	it("shows the day an event pays, and what paid it", () => {
		const byDay = buildLedger(projection, days, "freeCarats")
		// The Story event opens at 22:00 UTC on day 4, and it is day 4's.
		const paid = byDay.rows.find((item) => item.cells.events.entries.some((entry) => entry.name === "Story event"))
		expect(paid?.end.end.toISOString()).toBe(day(4, "T23:59:59.999Z"))
		expect(paid?.cells.events.entries.find((entry) => entry.name === "Story event")?.amount).toBe(1200)
		expect(oddDays(byDay).has(paid?.end.key ?? "")).toBe(true)
	})
})

describe("a figure far from the usual", () => {
	// A made ledger: five windows whose events pay about the same, and one that pays ten times it.
	const made = (events: number[], daily: number[]): Ledger => ({
		columns: [{ key: "daily", kind: "recurring" }, { key: "events", kind: "dated" }],
		rows: events.map((amount, index) => ({
			end: { key: `row-${index}`, end: new Date(day(index + 1)), label: `Banner ${index}`, picture: null, others: [] },
			cells: { daily: { amount: daily[index], entries: [] }, events: { amount, entries: [] } },
			window: amount + daily[index],
			toDate: 0,
		})),
	})

	it("marks a dated cell over twice its column's usual, and never a recurring one", () => {
		const odd = oddCells(made([1000, 1200, 0, 900, 12000, 1100, 0], [75, 75, 75, 75, 75, 75, 3000]))
		expect([...odd]).toEqual(["row-4|events"])
	})

	it("judges nothing in a column with too few paying cells to have a usual", () => {
		expect(oddCells(made([0, 0, 100, 0, 9000, 0], [75, 75, 75, 75, 75, 75])).size).toBe(0)
	})

	it("marks a day over four times the usual day", () => {
		const odd = oddDays(made([0, 0, 0, 5400, 0, 200, 0], [75, 75, 75, 75, 75, 75, 75]))
		expect([...odd]).toEqual(["row-3"])
	})
})

describe("the Lab's sample profile", () => {
	it("reads one kept from when rerolls were typed per career", () => {
		localStorage.setItem("lab.ledger.sample", JSON.stringify({ careers_enabled: true, careers_per_day: 8, rerolls_per_career: 1 }))
		expect(readSample()).toEqual({ ...EMPTY_SAMPLE, careers_enabled: true, careers_per_day: 8, rerolls_per_day: 8 })
		localStorage.clear()
	})
})

describe("the Ledger's download", () => {
	it("writes what the grid shows, whole figures, a heading line first", () => {
		const ledger = buildLedger(projection, ends.slice(0, 2), "freeCarats")
		const text = ledgerCsv(
			ledger, INCOME_LABELS,
			{ heading: "Banner", text: (item) => [item.end.label, ...item.end.others].join(" + ") },
			(item) => item.end.end.toISOString().slice(0, 10),
		)
		const lines = text.split("\n")
		expect(lines[0].startsWith("Banner,Ends,Daily carats,Team Trials,")).toBe(true)
		expect(lines[0].endsWith(',Champions Meetings,This window,To this date')).toBe(true)
		expect(lines[2].startsWith("Second + Second's pair,2026-12-21,")).toBe(true)
		expect(lines).toHaveLength(3)
		const last = lines[2].split(",")
		expect(Number(last[last.length - 1])).toBe(Math.round(projection.incomeTo(ends[1].end).freeCarats))
	})
})
