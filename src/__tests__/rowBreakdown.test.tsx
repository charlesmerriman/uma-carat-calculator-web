/**
 * "Where this comes from" on a planner row (notes/data-lab-plan.md, PR 11).
 *
 * The claim under test is ONE sentence: what the account holds, plus the
 * engine's income by the row's end, minus what the rows before it spend,
 * is the row's own figure. The rows here come from the real hook's function
 * (`projectBannerResources`) with every income source on, so if the engine
 * ever charges or pays in a way the breakdown does not mirror, `agrees`
 * goes false and this file fails.
 *
 * Then the card: it draws those sums, never lists parts that do not add up,
 * and closes the ways a card with no scrim has to.
 */
import { act, fireEvent, render, screen, within } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { RowBreakdown } from "../components/carat-calculator/RowBreakdown"
import { BALANCES, rowBreakdown, type BreakdownInputs } from "../components/carat-calculator/rowBreakdown"
import { eventKindNames } from "../utils/incomeLabels"
import { DEFAULT_CONSTANTS } from "../constants/gameConstants"
import { projectBannerResources } from "../hooks/useBannerResources"
import { buildCaratForecast } from "../utils/caratForecast"
import { createIncomeProjection, projectionWalkOrder } from "../utils/incomeProjection"
import type {
	AnniversaryEvent, BannerTimeline, ChampionsMeetingRank, ClubRank, IncomeLedgerRow, LeagueOfHeroesRank, StoryEvent, TeamTrialsRank,
	UserPlannedBanner, UserPlannedPurchase, UserStats,
} from "../types"

/** ISO instant N days from now (the hook reads the real clock), at the time banners end. */
function day(n: number, time = "T21:59:59Z"): string {
	const d = new Date()
	d.setUTCDate(d.getUTCDate() + n)
	return `${d.toISOString().split("T")[0]}${time}`
}

const stats = {
	current_carat: 8400, current_paid_carat: 300, uma_ticket: 12, support_ticket: 7, uma_selector_ticket: 0,
	support_selector_ticket: 0, include_purchases_in_projection: true, webstore_bonus: true, daily_carat: true,
	training_pass: true, misc_earnings: true, monthly_shop_tickets: true, spend_tickets_on_banners: true,
	discounted_paid_pulls: false, full_price_paid_pulls: true, club_rank: 1, team_trials_rank: 1,
	champions_meeting_rank: 1, league_of_heroes_rank: 1, ssr_crystals: 0, sr_crystals: 0, ssr_shards: 0, sr_shards: 0,
} as unknown as UserStats

const rank = { id: 1, name: "Rank", income_amount: 3000, uma_ticket_amount: 2, support_ticket_amount: 1, ssr_shard_amount: 5, sr_shard_amount: 3 }

const ledgerRow = (overrides: Partial<IncomeLedgerRow>): IncomeLedgerRow => ({
	date: day(5), kind: "event", source_id: 1, name: "Event", is_predicted: false,
	event_number: null, carats: 0, uma_tickets: 0, support_tickets: 0, ssr_shards: 0,
	ssr_crystals: 0, sr_shards: 0, sr_crystals: 0, ...overrides,
})

function timeline(id: number, name: string, startDay: number, endDay: number): BannerTimeline {
	return {
		id, name, banner_category: "standard", start_date: day(startDay, "T22:00:00Z"), end_date: day(endDay), is_predicted: false,
		jp_start_date: null, jp_end_date: null, global_start_date: day(startDay, "T22:00:00Z"), global_end_date: day(endDay),
		schedule_offset_days: 0, applied_offset_days: 0, image: "",
	} as BannerTimeline
}

const uma = (id: number, name: string, start: number, end: number, pulls: number, extra: Partial<UserPlannedBanner> = {}) => ({
	id, number_of_pulls: pulls, reserved_copies: 0,
	banner_uma: { id, name, admin_comments: "", umas: [], free_pulls: 0, is_recommended: false, banner_timeline: timeline(id, name, start, end) },
	...extra,
}) as UserPlannedBanner

const support = (id: number, name: string, start: number, end: number, pulls: number) => ({
	id, number_of_pulls: pulls, reserved_copies: 0,
	banner_support: { id, name, admin_comments: "", support_cards: [], free_pulls: 0, is_recommended: false, banner_timeline: timeline(id, name, start, end) },
}) as UserPlannedBanner

// In the plan's order, which is NOT the order they start in: the walk sorts them.
const PLAN: UserPlannedBanner[] = [
	uma(1, "Second Uma", 14, 24, 60),
	uma(2, "First Uma", 2, 12, 100),
	support(3, "A Support", 20, 30, 80),
	// Left out of the projection: it shows what it would cost and commits nothing.
	uma(4, "Left Out", 5, 15, 200, { excluded_from_projection: true }),
	uma(5, "Last Uma", 40, 50, 30),
]

const INPUTS: BreakdownInputs = {
	userStatsData: stats,
	clubRankData: [{ id: 1, name: "Club", income_amount: 3000 }] as ClubRank[],
	teamTrialsRankData: [{ id: 1, name: "TT", income_amount: 2500 }] as TeamTrialsRank[],
	championsMeetingRankData: [rank] as unknown as ChampionsMeetingRank[],
	leagueOfHeroesRankData: [rank] as unknown as LeagueOfHeroesRank[],
	anniversaryEventData: [] as AnniversaryEvent[],
	userPlannedPurchaseData: [] as UserPlannedPurchase[],
	careerPeriods: [],
	incomeLedger: [
		ledgerRow({ source_id: 11, name: "Story event", date: day(4, "T22:00:00Z"), carats: 1200, uma_tickets: 3, event_kind: "story" }),
		ledgerRow({ source_id: 12, name: "Login campaign", date: day(18, "T22:00:00Z"), carats: 500, support_tickets: 2, event_kind: "login_gift" }),
		ledgerRow({ source_id: 13, name: "Login campaign 2", date: day(19, "T22:00:00Z"), carats: 900, event_kind: "login_gift" }),
		ledgerRow({ source_id: 14, name: "17th Legend Race: Oguri Cap", date: day(6, "T22:00:00Z"), carats: 100, event_kind: "legend_race" }),
		// A kind this payload has no event of, so nothing names it.
		ledgerRow({ source_id: 15, name: "Something new", date: day(7, "T22:00:00Z"), carats: 50, event_kind: "brand_new" }),
		ledgerRow({ source_id: 21, kind: "champions_meeting", name: "CM", date: day(9), event_number: 55 }),
		ledgerRow({ source_id: 22, kind: "league_of_heroes", name: "LoH", date: day(25), event_number: 20 }),
	],
	constants: DEFAULT_CONSTANTS,
	userPlannedBannerData: PLAN,
}

const ROWS = projectBannerResources(INPUTS).rows

/** The events the kinds are named by: a built-in kind, and one of the admin's in the list the Timeline leaves out. */
const EVENTS = {
	storyEventData: [{ kind: "story", kind_label: null }],
	optionalStoryEventData: [{ kind: "login_gift", kind_label: "Login gift" }],
} as unknown as { storyEventData: StoryEvent[]; optionalStoryEventData: StoryEvent[] }

vi.mock("../services/CalculatorContext", () => ({
	useCalculatorData: () => ({ ...INPUTS, calculationConstants: INPUTS.constants, ...EVENTS }),
}))

describe("a row's breakdown", () => {
	it("comes to the row's own figure, for every row and every balance", () => {
		for (const index of PLAN.keys()) {
			const model = rowBreakdown(index, INPUTS, ROWS)
			expect(model, `row ${index}`).not.toBeNull()
			for (const { key, field } of BALANCES) {
				const side = model!.sides[key]
				expect(side.agrees, `row ${index}, ${key}`).toBe(true)
				expect(side.total).toBe(ROWS[index][field])
				expect(side.held + side.income - side.spentTotal).toBeCloseTo(side.total, 6)
				// The lines are the income, and the listed banners are the spending.
				expect(side.lines.reduce((sum, line) => sum + line.amount, 0)).toBeCloseTo(side.income, 6)
				expect(side.spent.reduce((sum, item) => sum + item.amount, 0)).toBe(side.spentTotal)
				for (const line of side.lines) {
					if (line.entries.length > 0) expect(line.entries.reduce((sum, entry) => sum + entry.amount, 0)).toBeCloseTo(line.amount, 6)
				}
			}
		}
	})

	it("groups the event rewards by kind, the biggest first, adding up to the line", () => {
		const eventKinds = eventKindNames([...EVENTS.storyEventData, ...EVENTS.optionalStoryEventData])
		// "Last Uma" ends after all of them.
		const events = rowBreakdown(4, { ...INPUTS, eventKinds }, ROWS)!.sides.carats.lines.find((line) => line.key === "events")!
		expect(events.types.map((type) => [type.name, type.entries.length, type.amount])).toEqual([
			["Login gift", 2, 1400], ["Story events", 1, 1200], ["Legend Races", 1, 100], ["Other events", 1, 50],
		])
		expect(events.types.reduce((sum, type) => sum + type.amount, 0)).toBe(events.amount)
		// Only event rewards have kinds.
		expect(rowBreakdown(4, INPUTS, ROWS)!.sides.carats.lines.filter((line) => line.types.length > 0).map((line) => line.key)).toEqual(["events"])
	})

	it("counts the banners charged before it, in the order they start, and never one left out", () => {
		// "Second Uma" is first in the plan and second to start: only "First Uma" spends before it.
		expect(rowBreakdown(0, INPUTS, ROWS)!.sides.carats.spent.map((item) => item.name)).toEqual(["First Uma"])
		expect(rowBreakdown(1, INPUTS, ROWS)!.sides.carats.spent).toEqual([])
		// The last banner: everything before it bar the row left out of the projection.
		const last = rowBreakdown(4, INPUTS, ROWS)!.sides
		expect(last.carats.spent.map((item) => item.name)).not.toContain("Left Out")
		expect(ROWS[3].freeCaratsSpent).toBeGreaterThan(0)
		// Tickets are spent by the banners of their own kind.
		expect(last.umaTickets.spent.every((item) => item.name.endsWith("Uma"))).toBe(true)
		expect(last.supportTickets.spent.map((item) => item.name)).toEqual(["A Support"])
	})

	it("spends the free pulls that are left and the daily pulls allowed, as the row and the chart do", () => {
		const live = uma(1, "Live", -7, 17, 250, { free_pulls_left: 50, daily_pulls_to_use: 18 })
		live.banner_uma!.free_pulls = 120
		const plan = [live, uma(2, "Next", 30, 40, 20)]
		const inputs = { ...INPUTS, userStatsData: { ...stats, discounted_paid_pulls: true, current_carat: 60000, current_paid_carat: 3000 }, userPlannedBannerData: plan }
		const { rows } = projectBannerResources(inputs)
		const next = rowBreakdown(1, inputs, rows)!.sides.carats
		expect(next.agrees).toBe(true)
		expect(next.spentTotal).toBe(rows[0].freeCaratsSpent)
		const chart = buildCaratForecast({
			projection: createIncomeProjection(inputs), walkOrder: projectionWalkOrder(plan), resources: rows,
			currentFreeCarats: 60000, currentPaidCarats: 3000,
		})!
		expect(chart.markers[0].before - chart.markers[0].after).toBeCloseTo(rows[0].freeCaratsSpent, 6)
		expect(chart.markers[1].before).toBeCloseTo(rows[1].freeCarats, 6)
	})

	it("says so when the sums do not come to the row", () => {
		const off = ROWS.map((row, index) => (index === 0 ? { ...row, freeCarats: row.freeCarats + 500 } : row))
		const sides = rowBreakdown(0, INPUTS, off)!.sides
		expect(sides.carats.agrees).toBe(false)
		expect(sides.umaTickets.agrees).toBe(true)
	})

	it("has nothing for a row with no banner, or one that has ended", () => {
		expect(rowBreakdown(9, INPUTS, ROWS)).toBeNull()
		const ended = { ...INPUTS, userPlannedBannerData: [uma(1, "Gone", -20, -3, 10)] }
		expect(rowBreakdown(0, ended, projectBannerResources(ended).rows)).toBeNull()
	})

	// The card says "these parts don't add up" when they don't. Nobody should ever read it.
	it.each([
		["a set balance date", { balances_at: day(-20, "T18:00:00Z") }],
		["careers counted", { careers_enabled: true, careers_per_day: 8, races_per_career: 12, rerolls_per_career: 1 }],
		["paid pulls at both prices", { discounted_paid_pulls: true, full_price_paid_pulls: true, current_paid_carat: 9000 }],
		["tickets kept", { spend_tickets_on_banners: false }],
	])("agrees with the row at every hour of the day (%s)", (_, extra) => {
		const inputs = { ...INPUTS, userStatsData: { ...stats, ...extra } as UserStats }
		const today = day(0)
		for (let hour = 0; hour < 24; hour++) {
			// The hook reads the clock, and hands on the instant it read.
			vi.useFakeTimers({ toFake: ["Date"], now: new Date(today.replace("T21:59:59", `T${String(hour).padStart(2, "0")}:30:00`)) })
			const { rows, now } = projectBannerResources(inputs)
			vi.useRealTimers()
			for (const index of PLAN.keys()) {
				const model = rowBreakdown(index, inputs, rows, now)
				for (const { key } of BALANCES) expect(model?.sides[key].agrees, `${hour}:30, row ${index}, ${key}`).toBe(true)
			}
		}
	})
})

describe("the breakdown card", () => {
	const anchor = { top: 100, left: 300, right: 500, bottom: 144 }
	const onClose = vi.fn()
	const resized = { place: () => {} }
	beforeEach(() => {
		onClose.mockClear()
		vi.stubGlobal("ResizeObserver", class { constructor(place: () => void) { resized.place = place } observe() {} disconnect() {} })
	})
	afterEach(() => vi.unstubAllGlobals())
	const open = (extra: Partial<Parameters<typeof RowBreakdown>[0]> = {}) => render(<RowBreakdown index={0} rows={ROWS} anchor={anchor} sheet={false} onClose={onClose} {...extra} />)

	it("lays the figure out as three sums and ends on the row's figure", () => {
		open()
		const card = screen.getByRole("dialog", { name: "Second Uma" })
		const side = rowBreakdown(0, INPUTS, ROWS)!.sides.carats
		expect(within(card).getByText("You have now").nextSibling).toHaveTextContent("8,400")
		expect(within(card).getByText(/^Income by /).nextSibling).toHaveTextContent(`+${Math.round(side.income).toLocaleString("en-US")}`)
		expect(within(card).getByText("Spent on earlier banners").nextSibling).toHaveTextContent(`-${Math.round(side.spentTotal).toLocaleString("en-US")}`)
		// The same figure the row shows: rounded down to the ten below.
		expect(within(card).getByText(/^Carat Est\. by /).nextSibling).toHaveTextContent((Math.floor(side.total / 10) * 10).toLocaleString("en-US"))
		// Written for players: no admin link unless the caller hands one in.
		expect(within(card).queryByRole("button", { name: "Open the trace" })).toBeNull()
	})

	it("opens event rewards to their kinds and a kind to its events, and switches balance", () => {
		open()
		const events = screen.getByRole("button", { name: /Event rewards/ })
		expect(events).toHaveAttribute("aria-expanded", "false")
		expect(screen.queryByText("Story event")).toBeNull()
		fireEvent.click(events)
		expect(screen.queryByText("Story event")).toBeNull()
		fireEvent.click(screen.getByRole("button", { name: /Story events/ }))
		expect(screen.getByText("Story event")).toBeInTheDocument()
		// A dated line with no kinds opens straight to its entries.
		fireEvent.click(screen.getByRole("button", { name: /Champions Meetings/ }))
		expect(screen.getByText("CM")).toBeInTheDocument()

		fireEvent.click(screen.getByRole("tab", { name: "Uma tickets" }))
		expect(screen.getByRole("tab", { name: "Uma tickets" })).toHaveAttribute("aria-selected", "true")
		expect(screen.getByText("You have now").nextSibling).toHaveTextContent("12")
		expect(screen.getByText(/^Uma tickets by /)).toBeInTheDocument()
	})

	it("lists no parts when they do not add up to the row", () => {
		const off = ROWS.map((row, index) => (index === 0 ? { ...row, freeCarats: row.freeCarats + 500 } : row))
		open({ rows: off })
		expect(screen.getByText(/don't add up/)).toBeInTheDocument()
		expect(screen.queryByText(/^Income by /)).toBeNull()
		expect(screen.queryByText("Daily carats")).toBeNull()
	})

	it("closes on Escape, on its button and on a press outside, and not on a press inside", () => {
		open()
		fireEvent.pointerDown(screen.getByText("You have now"))
		expect(onClose).not.toHaveBeenCalled()
		fireEvent.keyDown(document, { key: "Escape" })
		fireEvent.click(screen.getByRole("button", { name: "Close" }))
		fireEvent.pointerDown(document.body)
		expect(onClose).toHaveBeenCalledTimes(3)
	})

	it("carries the link to the admin's trace only when it is handed one", () => {
		const onOpenTrace = vi.fn()
		open({ onOpenTrace })
		fireEvent.click(screen.getByRole("button", { name: "Open the trace" }))
		expect(onOpenTrace).toHaveBeenCalledTimes(1)
	})

	it("moves up when an opened line makes it taller, so the total stays on the screen", () => {
		open({ anchor: { ...anchor, top: 500, bottom: 544 } })
		const card = screen.getByRole("dialog")
		const tall = (height: number) => {
			card.getBoundingClientRect = () => ({ height }) as DOMRect
			act(() => resized.place())
			return card.style.top
		}
		expect(tall(200)).toBe("484px")
		expect(tall(600)).toBe(`${window.innerHeight - 600 - 8}px`)
		expect(tall(200)).toBe("484px")
	})
})
