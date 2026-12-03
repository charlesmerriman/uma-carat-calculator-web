/**
 * The Lab's Dates tool (notes/data-lab-plan.md, PR 5): the working behind a
 * predicted date, laid out from what the API sends and never worked out here.
 *
 * The fixture is the plan's worked example (Design 5): Transcend, measured
 * from Daitaku Helios, 417 JP days, the 0.664 factor, twelve earlier offsets,
 * and its own rule "End 0 days after Duramente + Ikuno Dictus's end".
 */
import { fireEvent, render, screen, within } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { MemoryRouter } from "react-router-dom"
import { describe, expect, it } from "vitest"
import { LabDates } from "../components/admin/panel/lab/LabDates"
import {
	dateSteps, datesCsv, filterDates, isMoved, offsetText, reachOf, type StepFormat, type StepPart,
} from "../components/admin/panel/lab/datesModel"
import type { LabDateRow, LabDateStepOffset, LabDates as LabDatesAnswer, LabSnapshot } from "../services/labSnapshot"
import { formatDate } from "../utils/dateFormat"

// Plain UTC text, so the sentences can be read in the assertions.
const FORMAT: StepFormat = {
	day: (iso) => (iso ? iso.slice(0, 10) : "–"),
	instant: (iso) => (iso ? `${iso.slice(0, 10)} ${iso.slice(11, 16)}` : "–"),
	zone: () => "UTC",
}

const HELIOS = { resource: "bannertimeline", id: 70, label: "Daitaku Helios" }
const DURAMENTE = { resource: "bannertimeline", id: 90, label: "Duramente + Ikuno Dictus" }

const offset = (id: number, label: string, days: number, rule = false): LabDateStepOffset => ({ resource: "bannertimeline", id, label, days, rule })

const row = (overrides: Partial<LabDateRow>): LabDateRow => ({
	resource: "bannertimeline", id: 1, label: "Row", jp_start: null, jp_end: null, global_start: null, global_end: null,
	offset: 0, rule: null, starts: null, ends: null, predicted: false, applied_offset_days: 0,
	rule_offset_days: null, rule_met: null, steps: null, ...overrides,
})

const helios = row({
	...HELIOS, jp_start: "2023-01-20T22:00:00Z", jp_end: "2023-01-30T21:59:59Z",
	global_start: "2026-11-04T22:00:00Z", global_end: "2026-11-14T21:59:59Z",
	starts: "2026-11-04T22:00:00Z", ends: "2026-11-14T21:59:59Z",
})

// Twelve earlier rows' numbers, +15 in all.
const earlier = [
	...Array.from({ length: 9 }, (_, index) => offset(71 + index, `Earlier ${index + 1}`, 1)),
	offset(80, "Gold Ship (Project L'Arc)", 3), offset(81, "Satono Crown", 1), offset(90, DURAMENTE.label, 2),
]

const duramente = row({
	...DURAMENTE, jp_start: "2024-02-24T22:00:00Z", jp_end: "2024-03-21T21:59:59Z", offset: 2, predicted: true,
	starts: "2027-08-12T22:00:00Z", ends: "2027-09-07T21:59:59Z", applied_offset_days: 15,
	steps: {
		anchor: { ...HELIOS, jp_start: helios.jp_start, global_start: helios.global_start },
		jp_days: 400, factor: 0.664, factor_days: 265.6, raw_start: "2027-07-28T12:24:00Z", raw_end: "2027-08-23T12:23:59Z",
		base_start: "2027-07-28T22:00:00Z", base_end: "2027-08-23T21:59:59Z",
		offsets: earlier, offset_days: 15, shifted_start: "2027-08-12T12:24:00Z", shifted_end: "2027-09-07T12:23:59Z", rule: null,
	},
})

const transcend = row({
	id: 91, label: "Transcend", jp_start: "2024-03-12T22:00:00Z", jp_end: "2024-03-21T21:59:59Z", predicted: true,
	rule: { ...DURAMENTE, reference_point: "end", own_point: "end", days: 0 },
	starts: "2027-08-29T22:00:00Z", ends: "2027-09-07T21:59:59Z", applied_offset_days: 20.71,
	rule_offset_days: 5.71, rule_met: true,
	steps: {
		anchor: { ...HELIOS, jp_start: helios.jp_start, global_start: helios.global_start },
		jp_days: 417, factor: 0.664, factor_days: 276.888, raw_start: "2027-08-08T19:18:00Z", raw_end: "2027-09-01T19:18:00Z",
		base_start: "2027-08-08T22:00:00Z", base_end: "2027-09-01T21:59:59Z",
		offsets: [...earlier, offset(91, "Transcend", 5.71, true)], offset_days: 20.71,
		shifted_start: "2027-08-29T12:24:00Z", shifted_end: "2027-09-22T12:24:00Z",
		rule: { target: "2027-09-07T12:23:00Z", own: "2027-09-01T19:18:00Z", days: 5.71 },
	},
})

// A later row that Transcend's rule and Duramente's number both reach.
const later = row({
	id: 92, label: "Rhein Kraft", jp_start: "2024-03-21T22:00:00Z", jp_end: "2024-03-29T21:59:59Z", offset: -1, predicted: true,
	starts: "2027-09-03T22:00:00Z", ends: "2027-09-11T21:59:59Z", applied_offset_days: 19.71,
	steps: {
		...transcend.steps!, jp_days: 426, factor_days: 282.864, rule: null,
		offsets: [...earlier, offset(91, "Transcend", 5.71, true), offset(92, "Rhein Kraft", -1)], offset_days: 19.71,
	},
})

const cantApply = row({
	id: 93, label: "Stuck", jp_start: "2024-04-01T22:00:00Z", predicted: true, starts: "2027-09-20T22:00:00Z", ends: "2027-09-28T21:59:59Z",
	rule: { resource: "bannertimeline", id: 999, label: "No date", reference_point: "start", own_point: "start", days: 3 },
	steps: { ...transcend.steps!, offsets: earlier, offset_days: 15, rule: null },
})

const ROWS = [helios, duramente, transcend, later, cantApply]
const DATES: LabDatesAnswer = { as_of: 1, factor: 0.664, rows: ROWS }

const words = (line: StepPart[]) => line.map((part) => (typeof part === "string" ? part : part.text)).join("")

describe("a date's working", () => {
	it("is the plan's worked example, step by step", () => {
		const steps = dateSteps(transcend, FORMAT)
		expect(steps.map((step) => step.label)).toEqual([
			"JP start", "Measured from", "JP days since", "Times the prediction factor", "Offsets on the way",
			"Its own rule", "Added to the time worked out", "Starts",
		])
		expect(steps.map((step) => step.value)).toEqual([
			"2024-03-12", "2026-11-04", "417 days", "2027-08-08 19:18", "+15 days", "+5.71 days", "2027-08-29 12:24", "2027-08-29",
		])
		expect(words(steps[1].lines[0])).toBe("Daitaku Helios, the newest confirmed banner: JP 2023-01-20")
		expect(words(steps[2].lines[0])).toBe("2024-03-12 less 2023-01-20")
		expect(words(steps[3].lines[0])).toBe("417 × 0.664 = 276.89 days")
		expect(words(steps[6].lines[0])).toBe("2027-08-08 19:18 and +20.71 days")
		expect(steps[7].result).toBe(true)
		// The reset is a UTC time: the last line says where it falls on the clock the card is written in.
		expect(words(steps[7].lines[0])).toBe("Rounded once, last, to its UTC day's 22:00 reset: 2027-08-29 22:00 UTC")
	})

	it("sums the earliest offsets into one line and names the last three, each a link", () => {
		const offsets = dateSteps(transcend, FORMAT)[4]
		expect(offsets.lines.map(words)).toEqual([
			"9 earlier offsets, +9 in all", "+3 Gold Ship (Project L'Arc)", "+1 Satono Crown", "+2 Duramente + Ikuno Dictus",
		])
		expect(offsets.lines[3][1]).toEqual({ text: "Duramente + Ikuno Dictus", resource: "bannertimeline", id: 90 })
	})

	it("says the rule in the Schedule board's words, and where each end stands", () => {
		const rule = dateSteps(transcend, FORMAT)[5]
		expect(words(rule.lines[0])).toBe("End 0 days after Duramente + Ikuno Dictus's end")
		expect(words(rule.lines[1])).toBe("That end stands at 2027-09-07 12:23, this end at 2027-09-01 19:18")
	})

	it("lists a row's own plain number among the offsets, with no rule step", () => {
		const steps = dateSteps(later, FORMAT)
		expect(steps.map((step) => step.label)).not.toContain("Its own rule")
		const offsets = steps[4]
		expect(offsets.value).toBe("+19.71 days")
		expect(words(offsets.lines[offsets.lines.length - 1])).toBe("-1 its own")
		// Seven steps and the result: 7 is the sum, since there is no rule step.
		expect(steps[5]).toMatchObject({ key: "6", label: "Added to the time worked out" })
	})

	it("says so when a rule can't apply", () => {
		const rule = dateSteps(cantApply, FORMAT)[5]
		expect(rule.value).toBe("–")
		expect(words(rule.lines[1])).toBe("This rule can't apply: that banner has no date, or doesn't start earlier.")
		expect(offsetText(cantApply)).toBe("Can't apply")
	})

	it("has nothing to work out on a confirmed row", () => {
		const steps = dateSteps(helios, FORMAT)
		expect(steps).toHaveLength(1)
		expect(steps[0]).toMatchObject({ label: "Starts", value: "2026-11-04", result: true })
		expect(words(steps[0].lines[0])).toBe("Typed in as the Global start date. Nothing is worked out.")
	})
})

describe("the rows the Dates tool shows", () => {
	const names = (rows: LabDateRow[]) => rows.map((item) => item.label)

	it("filters by predicted, moved and ruled, and by name", () => {
		expect(names(filterDates(ROWS, "predicted", ""))).toEqual(["Duramente + Ikuno Dictus", "Transcend", "Rhein Kraft", "Stuck"])
		expect(names(filterDates(ROWS, "ruled", ""))).toEqual(["Transcend", "Stuck"])
		expect(names(filterDates(ROWS, "moved", "rhein"))).toEqual(["Rhein Kraft"])
		expect(isMoved(helios)).toBe(false)
	})

	it("counts and lists the other rows a row's number or rule moves", () => {
		// Duramente's +2 reaches itself (not counted), Transcend, Rhein Kraft and Stuck.
		expect(reachOf(ROWS, duramente)).toBe(3)
		// Transcend's rule reaches only the row after it.
		expect(reachOf(ROWS, transcend)).toBe(1)
		expect(names(filterDates(ROWS, "all", "", "bannertimeline-91"))).toEqual(["Rhein Kraft"])
		expect(reachOf(ROWS, helios)).toBe(0)
	})

	it("shows a rule's worked-out number, a typed number, or nothing", () => {
		expect(offsetText(transcend)).toBe("+5.71")
		expect(offsetText(later)).toBe("-1")
		expect(offsetText(helios)).toBe("")
	})

	it("downloads the stored dates first, then what the site works out", () => {
		const lines = datesCsv([helios, transcend], FORMAT.day).split("\n")
		expect(lines[0]).toBe("Kind,Name,JP start,JP end,Global start,Global end,Starts,Ends,Status,Offset,Rule,Rule offset,Applied offset")
		expect(lines[1]).toBe("Banner,Daitaku Helios,2023-01-20,2023-01-30,2026-11-04,2026-11-14,2026-11-04,2026-11-14,Confirmed,,,,")
		expect(lines[2]).toBe("Banner,Transcend,2024-03-12,2024-03-21,–,–,2027-08-29,2027-09-07,Predicted,,End 0 days after Duramente + Ikuno Dictus's end,5.71,20.71")
	})
})

describe("the Dates screen", () => {
	const SNAPSHOT: LabSnapshot = { as_of: 1, tables: [], left_out: [] }
	const renderDates = () => render(
		<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false, enabled: false } } })}>
			<MemoryRouter initialEntries={["/app/admin/lab/dates"]}>
				<LabDates dates={DATES} snapshot={SNAPSHOT} />
			</MemoryRouter>
		</QueryClientProvider>,
	)

	it("lists every dated row and shows the picked row's working", () => {
		renderDates()
		const grid = screen.getByRole("table", { name: "Dates" })
		expect(within(grid).getAllByRole("row")).toHaveLength(ROWS.length + 1)
		fireEvent.click(within(grid).getByRole("button", { name: "Transcend" }))
		const card = screen.getByRole("region", { name: "How Transcend is dated" })
		expect(within(card).getByText("Times the prediction factor")).toBeInTheDocument()
		expect(within(card).getByText("417 × 0.664 = 276.89 days")).toBeInTheDocument()
		expect(within(card).getByText(`Ends ${formatDate(transcend.ends)}`)).toBeInTheDocument()
		expect(within(card).getByText("Rule met")).toBeInTheDocument()
		expect(within(card).getByText("Its rule's +5.71 moves 1 later row")).toBeInTheDocument()
	})

	it("walks to a row named in a step, and lists the rows a row moves", () => {
		renderDates()
		const grid = screen.getByRole("table", { name: "Dates" })
		fireEvent.click(within(grid).getByRole("button", { name: "Transcend" }))
		// The rule's reference is a link to that row's own working.
		fireEvent.click(within(screen.getByRole("region", { name: "How Transcend is dated" })).getByRole("button", { name: /End 0 days after/ }))
		const card = screen.getByRole("region", { name: "How Duramente + Ikuno Dictus is dated" })
		fireEvent.click(within(card).getByRole("button", { name: "Show them" }))
		expect(within(grid).getAllByRole("row")).toHaveLength(3 + 1)
		expect(screen.getByText("3 of 5 dated rows")).toBeInTheDocument()
		// Clearing it brings every row back.
		fireEvent.click(screen.getByRole("button", { name: /Moved by Duramente/ }))
		expect(within(grid).getAllByRole("row")).toHaveLength(ROWS.length + 1)
	})
})
