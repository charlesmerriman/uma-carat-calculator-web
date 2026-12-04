/**
 * The schedule board (notes/admin-mode-plan.md, PR 11): the layout (first-fit
 * lanes, JP or Global, three months), and trying an offset before saving it:
 * the impact route's answer drawn under each row that would move, then one
 * save of the one offset. The catalogue rows are built from a real impact
 * answer's own rows (fixtures/siteAdmin/impact_bannertimeline.json), with the
 * clock set to November 2026, where they fall.
 */
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { MemoryRouter } from "react-router-dom"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { ScheduleBoard } from "../components/admin/panel/ScheduleBoard"
import { StartsSoon } from "../components/admin/panel/StartsSoon"
import { boardRange, layoutBoard, ruleWords, shiftRange } from "../components/admin/panel/scheduleLayout"
import { CalculatorContext } from "../services/CalculatorContext"
import { clearAdminFlags } from "../services/adminModeStore"
import type { CalculatorContextType, TimelineEvent } from "../types/calculator"
import { formatDate } from "../utils/dateFormat"
import BANNER from "./fixtures/siteAdmin/record_bannertimeline.json"
import IMPACT from "./fixtures/siteAdmin/impact_bannertimeline.json"
import SCHEMA from "./fixtures/siteAdmin/schema.json"

const TYPE: Record<string, string> = {
	bannertimeline: "banner_timeline",
	championsmeeting: "champions_meeting",
	leagueofheroes: "league_of_heroes",
}

/** The impact answer's rows as the catalogue draws them, before the offset. */
const EVENTS = IMPACT.answer.dates.map((row) => ({
	event_type: TYPE[row.resource],
	id: row.id,
	name: row.label,
	start_date: row.before.start,
	end_date: row.before.end,
	is_predicted: row.before.predicted,
	jp_start_date: "2025-11-01T03:00:00Z",
	jp_end_date: "2025-11-10T03:00:00Z",
	global_start_date: null,
	global_end_date: null,
	schedule_offset_days: 0,
	applied_offset_days: 0,
})) as unknown as TimelineEvent[]

function event(fields: Partial<Record<string, unknown>>): TimelineEvent {
	return { event_type: "banner_timeline", jp_start_date: null, jp_end_date: null, is_predicted: false, schedule_offset_days: 0, banner_umas: [], banner_supports: [], image: null, ...fields } as unknown as TimelineEvent
}

const fetchMock = vi.fn()
const answer = (status: number, body: unknown) => ({ ok: status < 400, status, json: async () => body }) as unknown as Response
const calls = (method: string, suffix: string) =>
	fetchMock.mock.calls.filter(([url, init]) => ((init as RequestInit | undefined)?.method ?? "GET") === method && String(url).endsWith(suffix))

function renderWith(element: React.ReactNode, events: TimelineEvent[]) {
	const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
	const calculator = { isLoading: false, organizedTimelineData: events } as unknown as CalculatorContextType
	return render(
		<QueryClientProvider client={client}>
			<CalculatorContext.Provider value={calculator}>
				<MemoryRouter>{element}</MemoryRouter>
			</CalculatorContext.Provider>
		</QueryClientProvider>,
	)
}

beforeEach(() => {
	vi.useFakeTimers({ toFake: ["Date"] })
	vi.setSystemTime(new Date("2026-11-05T12:00:00Z"))
	fetchMock.mockReset()
	vi.stubGlobal("fetch", fetchMock)
	clearAdminFlags()
})
afterEach(() => {
	vi.useRealTimers()
	vi.unstubAllGlobals()
})

describe("the board's layout", () => {
	const range = boardRange(new Date(2026, 10, 1))

	it("packs overlapping windows into the fewest lanes, first fit", () => {
		const layout = layoutBoard([
			event({ id: 1, name: "A", start_date: "2026-11-02T00:00:00Z", end_date: "2026-11-12T00:00:00Z" }),
			event({ id: 2, name: "B", start_date: "2026-11-05T00:00:00Z", end_date: "2026-11-15T00:00:00Z" }),
			event({ id: 3, name: "C", start_date: "2026-11-12T00:00:00Z", end_date: "2026-11-20T00:00:00Z" }),
		], "global", range)
		expect(layout.banners.map((lane) => lane.map((bar) => bar.name))).toEqual([["A", "C"], ["B"]])
	})

	it("reads JP's own dates on JP, and leaves out what the three months don't show", () => {
		const rows = [
			event({ id: 1, name: "Here on JP", start_date: "2027-06-01T00:00:00Z", end_date: "2027-06-10T00:00:00Z",
				jp_start_date: "2026-11-02T00:00:00Z", jp_end_date: "2026-11-12T00:00:00Z" }),
			event({ id: 2, name: "Long gone", start_date: "2026-01-01T00:00:00Z", end_date: "2026-01-10T00:00:00Z" }),
			event({ id: 3, name: "A CM", event_type: "champions_meeting", start_date: "2026-11-20T00:00:00Z", end_date: "2026-11-28T00:00:00Z" }),
		]
		expect(layoutBoard(rows, "global", range).banners.flat()).toEqual([])
		expect(layoutBoard(rows, "global", range).races.flat()[0]).toMatchObject({ resource: "championsmeeting", id: 3 })
		expect(layoutBoard(rows, "jp", range).banners.flat().map((bar) => bar.name)).toEqual(["Here on JP"])
		expect(shiftRange(new Date(2026, 10, 1), 1)).toEqual(new Date(2027, 1, 1))
	})
})

describe("trying an offset on the board", () => {
	const [picked, later] = IMPACT.answer.dates

	beforeEach(() => {
		fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
			const path = new URL(url, "http://api.test").pathname.replace(/^.*\/site-admin\//, "")
			const method = init?.method ?? "GET"
			if (method === "POST" && path.endsWith("/impact")) return answer(200, IMPACT.answer)
			if (method === "GET" && path === `bannertimeline/${picked.id}`) return answer(200, { ...BANNER, id: picked.id })
			if (method === "PATCH") return answer(200, { ...BANNER, id: picked.id, saved_change: 9 })
			if (path === "schema") return answer(200, SCHEMA)
			return answer(404, {})
		})
	})

	it("draws where each later row would land, then saves the one offset", async () => {
		renderWith(<ScheduleBoard />, EVENTS)
		fireEvent.click(screen.getByRole("button", { name: new RegExp(`^${picked.label.replace(/[()+]/g, "\\$&")},`) }))
		const panel = screen.getByRole("region", { name: "Offset" })
		for (let step = 0; step < 3; step += 1) fireEvent.click(within(panel).getByRole("button", { name: "One day later" }))
		expect(within(panel).getByLabelText("Offset")).toHaveTextContent("3")
		await waitFor(() => expect(screen.getByTestId(`lands-${later.resource}-${later.id}`)).toBeInTheDocument())
		const asked = calls("POST", `/bannertimeline/${picked.id}/impact`).at(-1) as [string, RequestInit]
		expect(JSON.parse(asked[1].body as string)).toEqual({ fields: { schedule_offset_days: 3 }, inlines: {} })
		fireEvent.click(within(panel).getByRole("button", { name: "Save" }))
		await waitFor(() => expect(calls("PATCH", `/bannertimeline/${picked.id}`)).toHaveLength(1))
		const [, init] = calls("PATCH", `/bannertimeline/${picked.id}`)[0] as [string, RequestInit]
		expect(JSON.parse(init.body as string)).toEqual({ version: BANNER.version, fields: { schedule_offset_days: 3 } })
	})

	it("offers no offset on a confirmed row", () => {
		renderWith(<ScheduleBoard />, [event({ id: 5, name: "Confirmed window", start_date: "2026-11-10T00:00:00Z", end_date: "2026-11-20T00:00:00Z" })])
		fireEvent.click(screen.getByRole("button", { name: /^Confirmed window,/ }))
		expect(screen.getByText("Confirmed dates: an offset here moves nothing")).toBeInTheDocument()
		expect(screen.queryByRole("button", { name: "One day later" })).toBeNull()
	})
})

describe("a banner placed against another (relative offset)", () => {
	const reference = event({ id: 7, name: "Duramente", start_date: "2026-11-02T22:00:00Z", end_date: "2026-11-28T21:59:59Z", is_predicted: true })
	const placed = event({
		id: 8, name: "Transcend", start_date: "2026-11-19T22:00:00Z", end_date: "2026-11-28T21:59:59Z", is_predicted: true,
		offset_relative_to: 7, offset_own_point: "end", offset_reference_point: "end", offset_relative_days: 0,
		rule_offset_days: 5.71, rule_met: true,
	})

	beforeEach(() => {
		fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
			const path = new URL(url, "http://api.test").pathname.replace(/^.*\/site-admin\//, "")
			const method = init?.method ?? "GET"
			if (method === "POST" && path.endsWith("/impact")) return answer(200, { ...IMPACT.answer, dates: [] })
			if (method === "GET" && path === "bannertimeline/8") return answer(200, { ...BANNER, id: 8 })
			if (method === "PATCH") return answer(200, { ...BANNER, id: 8, saved_change: 9 })
			if (path === "schema") return answer(200, SCHEMA)
			return answer(404, {})
		})
	})

	it("words the rule the way the Django admin does", () => {
		const bar = layoutBoard([reference, placed], "global", boardRange(new Date(2026, 10, 1))).banners.flat().find((row) => row.id === 8)
		expect(bar?.rule).toMatchObject({ reference: "Duramente", worked: 5.71, met: true })
		expect(ruleWords({ reference: "Part 1", ownPoint: "start", referencePoint: "end", days: -1 })).toBe("Start 1 day before Part 1's end")
	})

	it("shows the worked-out offset, and steps and saves the rule's days", async () => {
		renderWith(<ScheduleBoard />, [reference, placed])
		fireEvent.click(screen.getByRole("button", { name: /^Transcend,/ }))
		const panel = screen.getByRole("region", { name: "Offset" })
		expect(within(panel).getByText(/End 0 days after Duramente's end/)).toHaveTextContent("Worked out: +5.71 days")
		fireEvent.click(within(panel).getByRole("button", { name: "One day later" }))
		expect(within(panel).getByLabelText("Days")).toHaveTextContent("1")
		expect(within(panel).getByText(/End 1 day after Duramente's end/)).not.toHaveTextContent("Worked out")
		await waitFor(() => expect(calls("POST", "/bannertimeline/8/impact")).not.toHaveLength(0))
		const asked = calls("POST", "/bannertimeline/8/impact").at(-1) as [string, RequestInit]
		expect(JSON.parse(asked[1].body as string)).toEqual({ fields: { offset_relative_days: 1 }, inlines: {} })
		fireEvent.click(within(panel).getByRole("button", { name: "Save" }))
		await waitFor(() => expect(calls("PATCH", "/bannertimeline/8")).toHaveLength(1))
		const [, init] = calls("PATCH", "/bannertimeline/8")[0] as [string, RequestInit]
		expect(JSON.parse(init.body as string)).toEqual({ version: BANNER.version, fields: { offset_relative_days: 1 } })
	})

	it("says when a rule can't apply", () => {
		renderWith(<ScheduleBoard />, [reference, { ...placed, rule_offset_days: null, rule_met: false } as TimelineEvent])
		fireEvent.click(screen.getByRole("button", { name: /^Transcend,/ }))
		expect(screen.getByText(/This rule can't apply/)).toBeInTheDocument()
	})
})

describe("the board on a phone", () => {
	it("lists the same rows by month instead of drawing bars", () => {
		vi.stubGlobal("matchMedia", (query: string) => ({ matches: true, media: query, addEventListener: () => {}, removeEventListener: () => {} }))
		renderWith(<ScheduleBoard />, [event({ id: 5, name: "A window", start_date: "2026-12-03T00:00:00Z", end_date: "2026-12-13T00:00:00Z", is_predicted: true })])
		const december = screen.getByRole("region", { name: "December 2026" })
		expect(within(december).getByText("A window")).toBeInTheDocument()
		expect(within(december).getByText("Estimated")).toBeInTheDocument()
		expect(screen.queryByLabelText("Banner windows")).toBeNull()
	})
})

describe("Up next on Today", () => {
	it("lists what starts on Global in the next 14 days, saying which dates are estimated", () => {
		fetchMock.mockResolvedValue(answer(200, SCHEMA))
		renderWith(<StartsSoon />, [
			event({ id: 1, name: "Next week", start_date: "2026-11-10T22:00:00Z", end_date: "2026-11-20T21:59:59Z", is_predicted: true }),
			event({ id: 2, name: "Next month", start_date: "2026-12-10T22:00:00Z", end_date: "2026-12-20T21:59:59Z" }),
		])
		const item = screen.getByText("Next week").closest("li") as HTMLElement
		expect(within(item).getByText(formatDate("2026-11-10T22:00:00Z"))).toBeInTheDocument()
		expect(within(item).getByText("Estimated")).toBeInTheDocument()
		expect(screen.queryByText("Next month")).toBeNull()
	})
})
