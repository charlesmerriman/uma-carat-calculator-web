/**
 * The marked umas' lines on the calculator itself: a guest's and an account's marks,
 * who gets no line, the switch, and that no figure of any banner moves for them.
 *
 * jsdom applies no CSS, so each row is here twice, as the card and as the table row.
 */
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { MemoryRouter } from "react-router-dom"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { CaratCalculator } from "../components/carat-calculator/CaratCalculator"
import { CalculatorProvider } from "../services/CalculatorProvider"
import { initialCalculatorDataFetch, toBannerPayload, userCalculatorDataPatch } from "../services/calculatorFetchCalls"
import { clearAuthToken, setAuthToken } from "../services/authToken"
import { DEFAULT_GUEST_STATS } from "../services/guestMigration"
import { writeGuestPlan } from "../services/guestPlanStore"
import { resetLegendLines } from "../services/legendLinesStore"
import { TestQueryProvider } from "../test/TestQueryProvider"
import { formatDate } from "../utils/dateFormat"
import type { BannerUma, CalculatorData, StarPieceRow, UserPlannedBanner } from "../types"

vi.mock("../components/carat-calculator/IncomeForm", () => ({ IncomeForm: () => null }))
vi.mock("../components/carat-calculator/PlanSwitcher", () => ({ PlanSwitcher: () => null }))
vi.mock("../components/carat-calculator/CaratForecastChart", () => ({ CaratForecastChart: () => null }))
vi.mock("../components/carat-calculator/plan-run/SimulatePlanButton", () => ({ SimulatePlanButton: () => null }))
// The picture is drawn from the rows this button is given.
vi.mock("../components/carat-calculator/share/SharePlanButton", () => ({
	SharePlanButton: ({ plannerRows }: { plannerRows: { kind: string }[] }) => <output>{plannerRows.map((row) => row.kind).join()}</output>,
}))
vi.mock("../services/calculatorFetchCalls", async (importOriginal) => ({
	...(await importOriginal<typeof import("../services/calculatorFetchCalls")>()),
	initialCalculatorDataFetch: vi.fn(),
	userCalculatorDataPatch: vi.fn(),
}))

const NOW = "2027-01-05T18:00:00.000Z"
const timeline = (id: number, start: string, end: string) => ({ id, name: `Window ${id}`, start_date: start, end_date: end, is_predicted: false })
const BANNERS = [
	{ id: 100, name: "First Banner", free_pulls: 0, umas: [], banner_timeline: timeline(1, "2027-01-20T22:00:00Z", "2027-01-30T21:59:59Z") },
	{ id: 200, name: "Second Banner", free_pulls: 0, umas: [], banner_timeline: timeline(2, "2027-02-20T22:00:00Z", "2027-03-02T21:59:59Z") },
] as unknown as BannerUma[]

const uma = (id: number, name: string) => ({ id, name, image: null, rarity: 3 })
const release = (id: number, start: string | null, umas: ReturnType<typeof uma>[]) => ({ id, name: `Batch ${id}`, image: null, banner_timeline: null, start_date: start, is_predicted: false, applied_offset_days: 0, umas })
const RELEASES = [
	release(1, "2026-01-01T22:00:00Z", [uma(1, "Hishi Amazon"), uma(2, "Agnes Digital"), uma(3, "Oguri Cap"), uma(4, "King Halo (Festival)")]),
	release(2, null, [uma(5, "Durandal")]),
]
const pieces = (id: number, count: number | null, over: Partial<StarPieceRow> = {}): StarPieceRow =>
	({ uma: id, pieces: count, pieces_at: count === null ? null : NOW, goal_kind: "unlock", goal: null, ...over })
/** 25 days of races, then 40 more for the next. The other three have no line: ready already, no count, no date. */
const ROWS = [pieces(1, 125), pieces(4, 160, { goal_kind: "star", goal: 4 }), pieces(2, 150), pieces(3, null), pieces(5, 20)]
const ALL = [1, 2, 3, 4, 5]

const planned = BANNERS.map((banner_uma, index) => ({ id: index + 1, plan: 1, number_of_pulls: 100, reserved_copies: 0, banner_uma, banner_support: null, banner_step_up: null })) as unknown as UserPlannedBanner[]
const STATS = { ...DEFAULT_GUEST_STATS, current_carat: 42_000, daily_carat: true }
const payload = (account: boolean, marks: number[]) => ({
	club_rank_data: [], team_trials_rank_data: [], champions_meeting_rank_data: [], league_of_heroes_rank_data: [],
	banner_uma_data: BANNERS, banner_support_data: [], banner_step_up_data: [], champions_meeting_data: [],
	league_of_heroes_event_data: [], banner_timeline_data: [], anniversary_event_data: [], scenario_data: [],
	user_planned_purchase_data: [], user_step_up_selection_data: [], income_ledger: [], daily_legend_race_data: RELEASES,
	calculation_constants: { star_pieces_to_star_4: 200, star_pieces_to_star_5: null },
	user_stats_data: account ? STATS : null, user_planned_banner_data: account ? planned : [],
	user_plans: account ? [{ id: 1, name: "Main plan", is_active: true, updated_at: "" }] : [], active_plan_id: account ? 1 : null,
	user_legend_race_mark_data: account ? marks : [], user_star_piece_data: { version: 1, rows: account ? ROWS : [] },
}) as unknown as CalculatorData

async function open({ account = false, marks = ALL } = {}) {
	if (account) setAuthToken("a-token")
	else writeGuestPlan(STATS, toBannerPayload(planned), [], [], [], marks, ROWS)
	vi.mocked(initialCalculatorDataFetch).mockResolvedValue({ ok: true, status: 200, json: async () => structuredClone(payload(account, marks)) } as unknown as Response)
	render(<TestQueryProvider><MemoryRouter><CalculatorProvider><CaratCalculator /></CalculatorProvider></MemoryRouter></TestQueryProvider>)
	await waitFor(() => expect(document.querySelectorAll("[data-planner-index]")).toHaveLength(2))
}

const list = () => document.querySelector<HTMLElement>("[data-plan-rows]")!
/** What the list holds, in order. */
const order = () => [...list().children].map((row) => (row as HTMLElement).dataset.plannerIndex ?? (row as HTMLElement).dataset.planKey)
const figures = () => [...document.querySelectorAll("[data-planner-index]")].map((row) => [...row.querySelectorAll("[data-figure]")].map((one) => one.textContent))
const lineSwitch = () => screen.queryByRole("checkbox", { name: "Marked umas" })

beforeEach(() => {
	localStorage.clear()
	clearAuthToken()
	resetLegendLines()
	vi.mocked(userCalculatorDataPatch).mockResolvedValue({ ok: true, status: 200, json: async () => ({}) } as unknown as Response)
	vi.stubGlobal("IntersectionObserver", class { observe() {} unobserve() {} disconnect() {} })
	// The clock alone: a line that goes fades first, on real timers.
	vi.useFakeTimers({ toFake: ["Date"], now: new Date(NOW) })
})
afterEach(() => {
	cleanup()
	vi.useRealTimers()
	vi.unstubAllGlobals()
	clearAuthToken()
})

describe.each([["a guest", false], ["an account", true]])("the marks of %s", (_who, account) => {
	it("are lines on their days, and an uma who is ready, uncounted or undated has none", async () => {
		await open({ account })
		expect(order()).toEqual(["0", "legend-1", "1", "legend-4"])
		const [first, second] = list().querySelectorAll<HTMLElement>("[data-plan-key^=legend]")
		expect(first).toHaveTextContent("Hishi Amazon")
		expect(first).toHaveTextContent("Unlock, 150 Star Pieces")
		// 25 races from the day after the count was typed, one a day.
		expect(within(first).getAllByText(formatDate("2027-01-30T15:00:00Z"))).toHaveLength(2)
		expect(second).toHaveTextContent("Festival")
		expect(second).toHaveTextContent("★4, 200 Star Pieces")
		expect(within(second).getAllByText(formatDate("2027-03-11T15:00:00Z"))).toHaveLength(2)
	})
})

it("no banner's figures move for them", async () => {
	await open({ marks: [] })
	expect(order()).toEqual(["0", "1"])
	const without = figures()
	expect(without.flat().length).toBeGreaterThan(8)
	expect(without.flat().join()).toMatch(/\d,\d{3}/)
	cleanup()
	await open()
	expect(order()).toHaveLength(4)
	expect(figures()).toEqual(without)
})

it("the share picture never gets them", async () => {
	await open()
	expect(order()).toHaveLength(4)
	expect(document.querySelector("output")).toHaveTextContent(/^banner,banner$/)
})

describe("the switch", () => {
	it("starts on, takes the lines away, and is remembered on the device", async () => {
		await open()
		expect(lineSwitch()).toBeChecked()
		fireEvent.click(lineSwitch()!)
		await waitFor(() => expect(order()).toEqual(["0", "1"]))
		cleanup()
		resetLegendLines()

		await open()
		expect(lineSwitch()).not.toBeChecked()
		expect(order()).toEqual(["0", "1"])
		await act(async () => { fireEvent.click(lineSwitch()!) })
		expect(order()).toHaveLength(4)
	})

	it("isn't there for somebody with no line to show", async () => {
		await open({ marks: [2, 3, 5] })
		expect(lineSwitch()).toBeNull()
		expect(order()).toEqual(["0", "1"])
	})
})
