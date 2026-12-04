/**
 * The Lab's checks (notes/data-lab-plan.md, PR 6): for each check, data that
 * fails it and data that passes it. A check reads what the API worked out
 * (effective dates, a rule's number, whether it is met) and never re-derives it.
 */
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { MemoryRouter } from "react-router-dom"
import { describe, expect, it, vi } from "vitest"
import { currentLabChanges } from "../services/labChanges"
import { labKeys } from "../services/labSnapshot"
import { LabChecks } from "../components/admin/panel/lab/LabChecks"
import { CHECKS, runChecks, type CheckData } from "../components/admin/panel/lab/checks"
import type { StepFormat } from "../components/admin/panel/lab/datesModel"
import type { LabDateRow, LabField, LabRow, LabSnapshot, LabTable } from "../services/labSnapshot"

// jsdom has no sandboxed frame and no Worker: the cage is stood in for, and what it answers is each test's to say.
const cage = vi.hoisted(() => ({ runInCage: vi.fn() }))
vi.mock("../components/admin/panel/lab/scriptCage", () => ({ SCRIPT_TIMEOUT_MS: 10_000, runInCage: cage.runInCage }))

const format: StepFormat = {
	day: (iso) => (iso ? iso.slice(0, 10) : "–"),
	instant: (iso) => (iso ? `${iso.slice(0, 10)} ${iso.slice(11, 16)}` : "–"),
	zone: () => "UTC",
}

const field = (name: string, type: LabField["type"] = "datetime", resource?: string): LabField => ({ name, label: name, type, editable: true, resource })

const table = (resource: string, fields: LabField[], rows: Array<Partial<LabRow> & { id: number }>): LabTable => ({
	resource, label: resource, label_plural: resource, group: null, count: rows.length, fields, computed: [],
	rows: rows.map((row) => ({ label: `${resource} ${row.id}`, picture: null, ...row })),
})

const snapshotOf = (...tables: LabTable[]): LabSnapshot => ({ as_of: 1, tables, left_out: [] })

const date = (overrides: Partial<LabDateRow>): LabDateRow => ({
	resource: "bannertimeline", id: 1, label: "Row", jp_start: "2024-01-01T22:00:00Z", jp_end: "2024-01-10T21:59:59Z",
	global_start: null, global_end: null, offset: 0, rule: null, starts: "2027-01-01T22:00:00Z", ends: "2027-01-10T21:59:59Z",
	predicted: true, applied_offset_days: 0, rule_offset_days: null, rule_met: null, steps: null, ...overrides,
})

const RULE = { resource: "bannertimeline", id: 9, label: "Banner A", reference_point: "end" as const, own_point: "end" as const, days: 0 }
const DATE_FIELDS = [field("jp_start_date"), field("jp_end_date"), field("global_start_date"), field("global_end_date")]

/** One check's findings on some data. */
function found(key: string, data: Partial<CheckData>) {
	const check = CHECKS.find((item) => item.key === key)
	if (!check) throw new Error(`no check ${key}`)
	return check.run({ snapshot: snapshotOf(), dates: [], format, ...data })
}

describe("each check", () => {
	it("an end before its start, on any table with a start and an end", () => {
		const events = (end: string) => snapshotOf(table("storyevent", [field("jp_start_at"), field("jp_end_at")], [{ id: 5, label: "Event", jp_start_at: "2026-10-13T03:00:00Z", jp_end_at: end }]))
		const bad = found("end-before-start", { snapshot: events("2026-09-21T03:00:00Z") })
		expect(bad).toEqual([{ resource: "storyevent", id: 5, label: "Event", note: "JP end 2026-09-21 is before JP start 2026-10-13" }])
		expect(found("end-before-start", { snapshot: events("2026-10-20T03:00:00Z") })).toEqual([])
		// A row with only one of the two dates is not judged.
		expect(found("end-before-start", { snapshot: snapshotOf(table("storyevent", [field("jp_start_at"), field("jp_end_at")], [{ id: 5, jp_start_at: "2026-10-13T03:00:00Z", jp_end_at: null }])) })).toEqual([])
	})

	it("a confirmed banner date off the daily reset, one line per record, on the UTC clock", () => {
		const windows = (start: string, end: string) => snapshotOf(table("bannertimeline", DATE_FIELDS, [{ id: 3, label: "Hokko Tarumae", global_start_date: start, global_end_date: end }]))
		const bad = found("confirmed-off-reset", { snapshot: windows("2026-10-24T06:00:00Z", "2026-11-01T06:00:00Z") })
		expect(bad).toHaveLength(1)
		expect(bad[0].note).toBe("Global start 2026/10/24 06:00 UTC, Global end 2026/11/1 06:00 UTC. A window opens at 22:00 UTC and closes at 21:59:59")
		expect(found("confirmed-off-reset", { snapshot: windows("2026-10-24T22:00:00Z", "2026-11-01T21:59:59Z") })).toEqual([])
		// A Champions Meeting's confirmed dates sit at midnight UTC: another convention, not judged.
		const races = snapshotOf(table("championsmeeting", DATE_FIELDS, [{ id: 16, global_start_date: "2026-07-15T00:00:00Z", global_end_date: "2026-07-21T00:00:00Z" }]))
		expect(found("confirmed-off-reset", { snapshot: races })).toEqual([])
	})

	it("a predicted row older than the newest confirmed one, per calendar", () => {
		const confirmed = date({ id: 1, label: "Confirmed", jp_start: "2024-03-01T22:00:00Z", predicted: false })
		const old = date({ id: 2, label: "Left behind", jp_start: "2024-02-01T22:00:00Z" })
		const later = date({ id: 3, label: "Later", jp_start: "2024-04-01T22:00:00Z" })
		// Another calendar's confirmed row is no measure for a banner.
		const race = date({ resource: "championsmeeting", id: 4, jp_start: "2025-01-01T22:00:00Z", predicted: false })
		expect(found("predicted-before-confirmed", { dates: [confirmed, old, later, race] }).map((item) => item.label)).toEqual(["Left behind"])
		expect(found("predicted-before-confirmed", { dates: [confirmed, later, race] })).toEqual([])
	})

	it("a confirmed row with a schedule offset", () => {
		expect(found("confirmed-with-offset", { dates: [date({ predicted: false, offset: 3 })] })[0].note).toBe("Its +3 does nothing: the dates are typed in")
		expect(found("confirmed-with-offset", { dates: [date({ predicted: false }), date({ id: 2, offset: 3 })] })).toEqual([])
	})

	it("a predicted order that differs from JP's", () => {
		const first = date({ id: 1, label: "First in JP", jp_start: "2024-01-01T22:00:00Z", starts: "2027-01-20T22:00:00Z" })
		const second = date({ id: 2, label: "Second in JP", jp_start: "2024-01-10T22:00:00Z", starts: "2027-01-15T22:00:00Z" })
		const bad = found("order-differs-from-jp", { dates: [second, first] })
		expect(bad.map((item) => item.label)).toEqual(["Second in JP"])
		expect(bad[0].note).toBe("Starts 2027-01-15, before First in JP (2027-01-20), which is earlier in JP")
		expect(found("order-differs-from-jp", { dates: [first, { ...second, starts: "2027-01-25T22:00:00Z" }] })).toEqual([])
	})

	it("two rows with one name and one JP start", () => {
		const one = date({ id: 1, label: "Twin" })
		expect(found("twins", { dates: [one, date({ id: 2, label: "Twin" })] }).map((item) => item.id)).toEqual([2])
		// The same name on another day, or in another table, is two things.
		expect(found("twins", { dates: [one, date({ id: 2, label: "Twin", jp_start: "2024-06-01T22:00:00Z" }), date({ resource: "championsmeeting", id: 3, label: "Twin" })] })).toEqual([])
	})

	it("two Champions Meetings that overlap, and never a banner", () => {
		const cm = (id: number, starts: string, ends: string) => date({ resource: "championsmeeting", id, label: `CM ${id}`, starts, ends })
		const bad = found("races-overlap", { dates: [cm(1, "2027-01-01T22:00:00Z", "2027-01-08T21:59:59Z"), cm(2, "2027-01-05T22:00:00Z", "2027-01-12T21:59:59Z")] })
		expect(bad.map((item) => item.label)).toEqual(["CM 2"])
		expect(found("races-overlap", { dates: [cm(1, "2027-01-01T22:00:00Z", "2027-01-08T21:59:59Z"), cm(2, "2027-01-08T22:00:00Z", "2027-01-12T21:59:59Z")] })).toEqual([])
		// Banners overlap all the time.
		expect(found("races-overlap", { dates: [date({ id: 1 }), date({ id: 2 })] })).toEqual([])
	})

	it("a banner window that nothing is on", () => {
		const windows = table("bannertimeline", [...DATE_FIELDS, field("offset_relative_to", "one", "bannertimeline")], [{ id: 1, label: "Used" }, { id: 2, label: "Empty", offset_relative_to: 1 }])
		const banners = table("banneruma", [field("banner_timeline", "one", "bannertimeline")], [{ id: 7, banner_timeline: 1 }])
		expect(found("window-with-nothing", { snapshot: snapshotOf(windows, banners) }).map((item) => item.label)).toEqual(["Empty"])
		const events = table("storyevent", [field("banner_timeline", "one", "bannertimeline")], [{ id: 8, banner_timeline: 2 }])
		expect(found("window-with-nothing", { snapshot: snapshotOf(windows, banners, events) })).toEqual([])
		// Without a table that points at windows the check cannot tell, and says nothing.
		expect(found("window-with-nothing", { snapshot: snapshotOf(windows) })).toEqual([])
	})

	it("the three rule checks read the API's answers", () => {
		const works = date({ id: 1, rule: RULE, rule_offset_days: 5.71, rule_met: true })
		const stuck = date({ id: 2, label: "Stuck", rule: RULE, rule_offset_days: null })
		const broken = date({ id: 3, label: "Broken", rule: RULE, rule_offset_days: 2, rule_met: false })
		const left = date({ id: 4, label: "Left on", rule: RULE, predicted: false })
		const dates = [works, stuck, broken, left]
		expect(found("rule-cant-apply", { dates }).map((item) => item.label)).toEqual(["Stuck"])
		expect(found("rule-not-met", { dates })).toEqual([{ resource: "bannertimeline", id: 3, label: "Broken", note: "End 0 days after Banner A's end" }])
		expect(found("rule-on-confirmed", { dates }).map((item) => item.label)).toEqual(["Left on"])
		for (const key of ["rule-cant-apply", "rule-not-met", "rule-on-confirmed"]) expect(found(key, { dates: [works, date({ id: 9 })] })).toEqual([])
	})

	it("an event dated before the site's first window", () => {
		const computed = (starts: string) => ({ starts, ends: null, predicted: false, applied_offset_days: 0 })
		const windows = table("bannertimeline", DATE_FIELDS, [{ id: 1, computed: computed("2025-06-26T22:00:00Z") }, { id: 2, computed: computed("2025-07-02T22:00:00Z") }])
		const events = (starts: string) => table("storyevent", [], [{ id: 5, label: "Dashing towards Your Dreams", computed: computed(starts) }])
		const bad = found("event-before-first-window", { snapshot: snapshotOf(windows, events("2025-06-01T22:00:00Z")) })
		expect(bad[0].note).toBe("Starts 2025-06-01. The first window opens 2025-06-26")
		expect(found("event-before-first-window", { snapshot: snapshotOf(windows, events("2025-06-26T22:00:00Z")) })).toEqual([])
	})

	it("every check in the list is exercised above, and finds nothing in no data", () => {
		expect(CHECKS.map((check) => check.key)).toEqual([
			"end-before-start", "confirmed-off-reset", "predicted-before-confirmed", "confirmed-with-offset",
			"order-differs-from-jp", "twins", "races-overlap", "window-with-nothing",
			"rule-cant-apply", "rule-not-met", "rule-on-confirmed", "event-before-first-window",
		])
		for (const result of runChecks({ snapshot: snapshotOf(), dates: [], format })) expect(result.items, result.key).toEqual([])
	})
})

describe("the Checks screen", () => {
	it("lists what was found with each record one click from open, and what passes", () => {
		const results = runChecks({
			snapshot: snapshotOf(),
			dates: [date({ id: 1, label: "Hishi Miracle", predicted: false, offset: 2 }), date({ id: 2, label: "Stuck", rule: RULE, rule_offset_days: null })],
			format,
		})
		render(
			<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false, enabled: false } } })}>
				<MemoryRouter><LabChecks results={results} /></MemoryRouter>
			</QueryClientProvider>,
		)
		expect(screen.getByText("10 pass")).toBeInTheDocument()
		expect(screen.getByText("2 found something")).toBeInTheDocument()
		const failing = screen.getByRole("region", { name: "Found something" })
		// The first check that found something is open, its record listed with what is wrong.
		expect(within(failing).getByText("Its +2 does nothing: the dates are typed in")).toBeInTheDocument()
		expect(within(failing).getByRole("button", { name: "Open Hishi Miracle" })).toBeInTheDocument()
		// The second is closed, with its records' names under the title, and opens in its place.
		expect(within(failing).getByText("Stuck")).toBeInTheDocument()
		fireEvent.click(within(failing).getByRole("button", { name: "Show: A rule that can't apply" }))
		expect(within(failing).getByRole("button", { name: "Open Stuck" })).toBeInTheDocument()
		expect(within(failing).queryByRole("button", { name: "Open Hishi Miracle" })).not.toBeInTheDocument()
		expect(within(screen.getByRole("region", { name: "Passing" })).getByText("An end before its start")).toBeInTheDocument()
		// Nobody saved a check, so the team's card is not drawn.
		expect(screen.queryByRole("region", { name: "Team checks" })).not.toBeInTheDocument()
	})

	it("runs the team's checks read-only, one after another, with how long each took and the one that was stopped", async () => {
		const events = table("storyevent", [field("jp_start_at")], [{ id: 5, label: "Event" }, { id: 6, label: "Another" }])
		const snapshot = snapshotOf(events)
		const script = (id: number, name: string, kind = "check") => ({ id, name, kind, source: name, by: id === 3 ? null : "ann", mine: false, can_change: false, updated_at: "2026-12-03T10:00:00Z" })
		const none = { error: null, timedOut: false, logs: [], tables: [], changes: [], adds: [], flags: [] }
		let running = 0
		let most = 0
		cage.runInCage.mockImplementation(async (source: string) => {
			running += 1
			most = Math.max(most, running)
			await new Promise((done) => setTimeout(done, 5))
			running -= 1
			if (source === "Loops") return { ...none, error: "Stopped after 10 seconds. A loop in it never ends.", timedOut: true }
			if (source === "Breaks") return { ...none, error: "nope is not defined" }
			// A change planted in the answer goes nowhere: Checks reads the flags only.
			if (source === "Finds one") return { ...none, flags: [{ resource: "storyevent", id: 5, why: "no end date" }, { resource: "storyevent", id: 77, why: "not a row" }], changes: [{ resource: "storyevent", id: 5, field: "jp_start_at", value: null }] }
			return none
		})
		const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
		client.setQueryData(labKeys.scripts, { scripts: [script(1, "Finds one"), script(2, "Loops"), script(3, "Passes"), script(4, "Breaks"), script(5, "Not a check", "script")], cap: 200 })
		render(
			<QueryClientProvider client={client}>
				<MemoryRouter><LabChecks results={[]} snapshot={snapshot} readAt={1} /></MemoryRouter>
			</QueryClientProvider>,
		)
		const team = screen.getByRole("region", { name: "Team checks" })
		expect(within(team).getAllByRole("status")).toHaveLength(4)
		await waitFor(() => expect(within(team).queryByRole("status")).not.toBeInTheDocument())
		// Only the checks ran, each as a check, never two at once.
		expect(cage.runInCage.mock.calls.map(([source, , , mode]) => [source, mode])).toEqual([["Finds one", "check"], ["Loops", "check"], ["Passes", "check"], ["Breaks", "check"]])
		expect(most).toBe(1)
		expect(within(team).queryByText("Not a check")).not.toBeInTheDocument()
		expect(within(team).getAllByText(/^Saved by ann\. Took (under 0\.1|\d+\.\d) s$/)).toHaveLength(1)
		expect(within(team).getByText(/^Took (under 0\.1|\d+\.\d) s$/)).toBeInTheDocument()
		// The stopped one and the broken one are said, not dropped.
		expect(within(team).getByText("Saved by ann. Stopped after 10 seconds. A loop in it never ends.")).toBeInTheDocument()
		expect(within(team).getByText("Saved by ann. It failed: nope is not defined")).toBeInTheDocument()
		fireEvent.click(within(team).getByRole("button", { name: "Show: Finds one" }))
		expect(within(team).getByText("no end date")).toBeInTheDocument()
		expect(within(team).getByRole("button", { name: "Open Event" })).toBeInTheDocument()
		expect(currentLabChanges()).toEqual([])
	})
})
