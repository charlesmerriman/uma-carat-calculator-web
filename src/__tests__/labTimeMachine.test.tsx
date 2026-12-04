/**
 * The Lab's time machine (notes/data-lab-plan.md, PR 15): a past day is read
 * with `?as_of=`, nothing can be staged while one is on (at the store, in
 * the data and in the nav), the day's gaps are said, and Dates lists what
 * moved since.
 */
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { MemoryRouter, Route, Routes } from "react-router-dom"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import LabPage from "../components/admin/panel/lab/LabPage"
import { gapLines, movedSince } from "../components/admin/panel/lab/pastDay"
import { clearAdminFlags } from "../services/adminModeStore"
import { bindTray, resetTrayForTests } from "../services/adminTray"
import { bindLabChanges, currentLabChanges, resetLabChangesForTests, stageCells, type LabCellEdit } from "../services/labChanges"
import { currentLabDay, newestLabDay, setLabDay } from "../services/labDay"
import type { LabDateRow, LabDates, LabReplay, LabSnapshot, LabTable } from "../services/labSnapshot"
import { siteAdminKeys } from "../services/siteAdminQueries"

vi.mock("../services/AuthContext", () => ({ useAccount: () => ({ account: { username: "user_a" } }) }))
// The cage and the editor are not this file's: no team check is saved, and Scripts is only checked to be gone.
vi.mock("../components/admin/panel/lab/ScriptEditor", () => ({ default: () => null }))

function banner(id: number, name: string, offset: number, starts: string) {
	return {
		id, label: name, picture: null, name, schedule_offset_days: offset,
		computed: { starts, ends: "2027-01-10T21:59:59Z", predicted: true },
	}
}

const table = (rows: ReturnType<typeof banner>[]): LabTable => ({
	resource: "bannertimeline", label: "banner timeline", label_plural: "banner timelines", group: "banners", count: rows.length,
	fields: [
		{ name: "name", label: "Name", type: "text", editable: true },
		{ name: "schedule_offset_days", label: "Schedule offset (days)", type: "integer", editable: true },
	],
	computed: [{ name: "starts", label: "Starts", type: "datetime" }, { name: "ends", label: "Ends", type: "datetime" }, { name: "predicted", label: "Predicted", type: "boolean" }],
	rows: rows as unknown as LabTable["rows"],
})

const REPLAY: LabReplay = {
	day: "2026-12-01", until: "2026-12-02T00:00:00Z", undone: 3,
	changed: [{ resource: "bannertimeline", id: 73, label: "Twin Turbo", op: "changed", fields: ["schedule_offset_days"] }],
	changed_total: 1,
	gaps: {
		mismatch: [{ resource: "bannertimeline", id: 73, label: "Twin Turbo", field: "schedule_offset_days" }, { resource: "bannertimeline", id: 80, label: "Gone", field: null }],
		mismatch_total: 2,
		no_values: [{ resource: "bannertimeline", id: 70, label: "Daitaku Helios", action: "confirm_dates", at: "2026-12-02T09:00:00Z" }],
		no_values_total: 1,
		partial: [], partial_total: 0,
		constants: true,
		import_columns: { storyevent: ["name", "jp_start_at"] },
	},
}

const NOW: LabSnapshot = { as_of: 12, tables: [table([banner(70, "Daitaku Helios", 0, "2027-01-01T22:00:00Z"), banner(73, "Twin Turbo", 9, "2027-02-10T22:00:00Z"), banner(90, "Added since", 0, "2027-03-01T22:00:00Z")])], left_out: [] }
// As the API sends a past day: the same columns, still marked editable. The web is what makes them read-only.
const THEN: LabSnapshot = { as_of: 0, tables: [table([banner(70, "Daitaku Helios", 0, "2027-01-01T22:00:00Z"), banner(73, "Twin Turbo", 3, "2027-02-04T22:00:00Z")])], left_out: [], replay: REPLAY }

const dateRow = (id: number, label: string, starts: string): LabDateRow => ({
	resource: "bannertimeline", id, label, jp_start: "2024-01-01T22:00:00Z", jp_end: "2024-01-10T21:59:59Z", global_start: null, global_end: null,
	offset: 0, rule: null, starts, ends: "2027-01-10T21:59:59Z", predicted: true, applied_offset_days: 0, rule_offset_days: null, rule_met: null, steps: null,
})
const DATES_NOW: LabDates = { as_of: 12, factor: 1, rows: [dateRow(70, "Daitaku Helios", "2027-01-01T22:00:00Z"), dateRow(73, "Twin Turbo, renamed", "2027-02-10T22:00:00Z"), dateRow(90, "Added since", "2027-03-01T22:00:00Z")] }
const DATES_THEN: LabDates = { as_of: 0, factor: 1, replay: REPLAY, rows: [dateRow(70, "Daitaku Helios", "2027-01-01T22:00:00Z"), dateRow(73, "Twin Turbo", "2027-02-04T22:00:00Z"), dateRow(81, "Removed since", "2027-02-20T22:00:00Z")] }

const CELL: LabCellEdit = { resource: "bannertimeline", id: 73, field: "schedule_offset_days", fieldLabel: "Schedule offset (days)", label: "Twin Turbo", value: 5, was: 9, asOf: 12 } as LabCellEdit

beforeEach(() => {
	localStorage.clear()
	clearAdminFlags()
	resetTrayForTests()
	resetLabChangesForTests()
	bindTray("user_a")
	bindLabChanges("user_a")
	setLabDay(null)
})
afterEach(() => {
	setLabDay(null)
	resetTrayForTests()
	resetLabChangesForTests()
	vi.unstubAllGlobals()
	vi.useRealTimers()
})

describe("a past day", () => {
	it("stages nothing, whatever asks", () => {
		setLabDay("2026-12-01")
		expect(stageCells([CELL])).toEqual({ staged: 0, restored: 0, inTray: 0 })
		expect(currentLabChanges()).toEqual([])
		// And nothing was lost: back on now, the same cell stages.
		setLabDay(null)
		expect(stageCells([CELL]).staged).toBe(1)
	})

	it("is yesterday in UTC at the newest", () => {
		expect(newestLabDay(new Date("2026-12-03T00:30:00Z"))).toBe("2026-12-02")
		expect(newestLabDay(new Date("2026-03-01T23:59:00Z"))).toBe("2026-02-28")
	})

	it("lists what moved between the day and now: moved, added since, removed since", () => {
		expect(movedSince(DATES_THEN.rows, DATES_NOW.rows)).toEqual([
			{ resource: "bannertimeline", id: 73, label: "Twin Turbo, renamed", kind: "moved", then: { starts: "2027-02-04T22:00:00Z", ends: "2027-01-10T21:59:59Z" }, now: { starts: "2027-02-10T22:00:00Z", ends: "2027-01-10T21:59:59Z" } },
			{ resource: "bannertimeline", id: 81, label: "Removed since", kind: "removed", then: { starts: "2027-02-20T22:00:00Z", ends: "2027-01-10T21:59:59Z" }, now: null },
			{ resource: "bannertimeline", id: 90, label: "Added since", kind: "added", then: null, now: { starts: "2027-03-01T22:00:00Z", ends: "2027-01-10T21:59:59Z" } },
		])
		expect(movedSince(DATES_NOW.rows, DATES_NOW.rows)).toEqual([])
	})

	it("says what it cannot vouch for, and nothing when the history covers it", () => {
		const lines = gapLines(REPLAY, (resource) => (resource === "storyevent" ? "Free card events" : resource))
		expect(lines.map((line) => [line.key, line.text])).toEqual([
			["mismatch", "2 values were changed with no record of it, so what is shown for that day may be wrong"],
			["no-values", "1 bulk action since that day did not record what changed"],
			["constants", "The constants changed since that day. These dates use today's prediction factor"],
			["import", "Columns filled from the game files are as the last deploy left them, whatever the day"],
		])
		expect(lines[0].names).toEqual(["Twin Turbo: schedule_offset_days", "Gone (removed with no record)"])
		expect(lines[1].names).toEqual(["Daitaku Helios: confirm dates"])
		expect(lines[3].names).toEqual(["Free card events: name, jp_start_at"])
		const clean = { ...REPLAY.gaps, mismatch: [], mismatch_total: 0, no_values: [], no_values_total: 0, constants: false, import_columns: {} }
		expect(gapLines({ ...REPLAY, gaps: clean }, String)).toEqual([])
	})
})

describe("the Lab on a past day", () => {
	const fetchMock = vi.fn()
	const answer = (status: number, body: unknown) => ({ ok: status < 400, status, json: async () => body }) as unknown as Response
	const asked = () => fetchMock.mock.calls.map(([url]) => String(url).split("/site-admin/")[1])

	function open(path: string) {
		vi.useFakeTimers({ toFake: ["Date"] })
		vi.setSystemTime(new Date("2026-12-03T12:00:00Z"))
		fetchMock.mockReset()
		fetchMock.mockImplementation(async (url: string) => {
			const route = String(url).split("/site-admin/")[1]
			if (route === "lab/as-of") return answer(200, { as_of: 12, earliest_day: "2026-11-30" })
			if (route === "lab/snapshot") return answer(200, NOW)
			if (route === "lab/snapshot?as_of=2026-12-01") return answer(200, THEN)
			if (route === "lab/snapshot?as_of=2026-11-30") return answer(400, { error: "Too much has changed since that day to rebuild it. Pick a later day." })
			if (route === "lab/dates") return answer(200, DATES_NOW)
			if (route === "lab/dates?as_of=2026-12-01") return answer(200, DATES_THEN)
			if (route === "lab/scripts") return answer(200, { scripts: [], cap: 200 })
			return answer(404, { error: "Not found." })
		})
		vi.stubGlobal("fetch", fetchMock)
		const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
		client.setQueryData(siteAdminKeys.schema, {
			sections: ["content"], pages: ["lab"], groups: [{ key: "banners", label: "Banners", resources: ["bannertimeline"] }],
			resources: [{ name: "bannertimeline", label: "banner timeline", label_plural: "banner timelines", section: "content" }],
		})
		return render(
			<QueryClientProvider client={client}>
				<MemoryRouter initialEntries={[path]}>
					<Routes><Route path="/app/admin/lab/*" element={<LabPage />} /></Routes>
				</MemoryRouter>
			</QueryClientProvider>,
		)
	}
	const pick = (day: string) => fireEvent.change(screen.getByLabelText("Show a past day"), { target: { value: day } })
	const cellOf = (rowName: string, heading: string) => {
		const grid = screen.getByRole("table", { name: "Banner timelines" })
		const index = within(grid).getAllByRole("columnheader").findIndex((header) => header.textContent === heading)
		const row = within(grid).getAllByRole("row").find((item) => item.getAttribute("aria-rowindex") && within(item).queryAllByRole("button")[0]?.textContent === rowName)!
		return within(row).getAllByRole("cell")[index]
	}

	it("reads that day, shows it read-only with its gaps, and comes back to now", async () => {
		stageCells([CELL])
		open("/app/admin/lab/sheet/bannertimeline")
		await screen.findByRole("table", { name: "Banner timelines" })
		const nav = screen.getByRole("navigation", { name: "Lab tools" })
		// Now: the staged 5 is laid over the stored 9, and every tool is offered.
		expect(cellOf("Twin Turbo", "Schedule offset")).toHaveTextContent("+5")
		for (const name of ["Ledger", "Scripts", /^Review/]) expect(within(nav).getByRole("link", { name })).toBeInTheDocument()
		const input = screen.getByLabelText("Show a past day")
		expect(input).toHaveAttribute("min", "2026-11-30")
		expect(input).toHaveAttribute("max", "2026-12-02")

		pick("2026-12-01")
		expect(await within(nav).findByText("The end of 2026/12/1, UTC")).toBeInTheDocument()
		await waitFor(() => expect(asked()).toContain("lab/snapshot?as_of=2026-12-01"))
		// That day's rows: the 3 it held then, not the 9 stored now and not the 5 waiting; the record added since is not there.
		await waitFor(() => expect(cellOf("Twin Turbo", "Schedule offset")).toHaveTextContent("+3"))
		expect(screen.queryByText("Added since")).not.toBeInTheDocument()
		// Nothing to type in, and nothing that changes data in the nav.
		fireEvent.doubleClick(cellOf("Twin Turbo", "Schedule offset"))
		expect(screen.queryByRole("textbox", { name: "Schedule offset (days), Twin Turbo" })).not.toBeInTheDocument()
		for (const name of ["Ledger", "Scripts", /^Review/]) expect(within(nav).queryByRole("link", { name })).not.toBeInTheDocument()
		expect(within(nav).queryByText(/Data as of/)).not.toBeInTheDocument()

		const about = screen.getByRole("region", { name: "About this day" })
		expect(about).toHaveTextContent("Read only. Rebuilt from the edit history")
		expect(about).toHaveTextContent("3 recorded edits undone")
		expect(about).toHaveTextContent("2 values were changed with no record of it")
		fireEvent.click(within(about).getByRole("button", { name: /^Show: 2 values were changed/ }))
		expect(about).toHaveTextContent("Twin Turbo: schedule_offset_days")

		fireEvent.click(within(nav).getByRole("button", { name: "Back to now" }))
		await waitFor(() => expect(cellOf("Twin Turbo", "Schedule offset")).toHaveTextContent("+5"))
		expect(currentLabDay()).toBeNull()
		expect(within(nav).getByRole("link", { name: "Scripts" })).toBeInTheDocument()
		expect(screen.queryByRole("region", { name: "About this day" })).not.toBeInTheDocument()
		// What was waiting is still waiting.
		expect(currentLabChanges()).toHaveLength(1)
	})

	it("sends a tool that changes data back to the Overview, and lists on Dates what moved since", async () => {
		setLabDay("2026-12-01")
		const view = open("/app/admin/lab/scripts")
		await screen.findByRole("region", { name: "About this day" })
		expect(screen.queryByRole("textbox", { name: "Script" })).not.toBeInTheDocument()
		expect(screen.queryByRole("button", { name: "Run" })).not.toBeInTheDocument()
		view.unmount()
		// The page takes the day with it: nothing outside the Lab is on a past day.
		expect(currentLabDay()).toBeNull()

		setLabDay("2026-12-01")
		open("/app/admin/lab/dates")
		const moved = await screen.findByRole("region", { name: "Moved since" })
		expect(asked()).toEqual(expect.arrayContaining(["lab/dates?as_of=2026-12-01", "lab/dates"]))
		expect(within(moved).getByText("Twin Turbo, renamed")).toBeInTheDocument()
		expect(within(moved).getByText(/^Removed since\. Then /)).toBeInTheDocument()
		expect(within(moved).getByText(/^Added since\. Now /)).toBeInTheDocument()
		expect(within(moved).queryByRole("button", { name: "Open Removed since" })).not.toBeInTheDocument()
		expect(within(moved).getByRole("button", { name: "Open Added since" })).toBeInTheDocument()
	})

	it("says the server's refusal for a day it cannot rebuild, with the way back still there", async () => {
		open("/app/admin/lab/sheet/bannertimeline")
		await screen.findByRole("table", { name: "Banner timelines" })
		pick("2026-11-30")
		expect(await screen.findByRole("alert")).toHaveTextContent("Too much has changed since that day to rebuild it. Pick a later day.")
		// A day outside what can be shown is not taken.
		fireEvent.click(screen.getByRole("button", { name: "Back to now" }))
		pick("2026-12-03")
		expect(currentLabDay()).toBeNull()
		pick("2026-11-01")
		expect(currentLabDay()).toBeNull()
	})
})
