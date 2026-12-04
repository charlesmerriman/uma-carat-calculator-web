/**
 * Changing data in the Lab (notes/data-lab-plan.md, PR 9): what a typed cell
 * means (`parseCell`, the inverse of the sheet's `cellText`), a paste, fill
 * down and find and replace as plain functions, the staged changes' store,
 * the Sheet taking typing, and Review: checked by the server, then published
 * exactly as checked, through `/site-admin/lab/publish` and no other route.
 */
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { MemoryRouter, Route, Routes } from "react-router-dom"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { parseCell } from "../components/admin/panel/lab/cellParse"
import { LabReview } from "../components/admin/panel/lab/LabReview"
import { LabSheet } from "../components/admin/panel/lab/LabSheet"
import { withStaged } from "../components/admin/panel/lab/reviewModel"
import { fillDown, leftOut, parseBlock, pasteBlock, replaceInColumn, toEdits, type EditContext } from "../components/admin/panel/lab/sheetEdit"
import { cellText, columnsOf, valueOf, type SheetColumn } from "../components/admin/panel/lab/sheetModel"
import { clearAdminFlags } from "../services/adminModeStore"
import { addToTray, bindTray, resetTrayForTests } from "../services/adminTray"
import { lastWrite, clearAdminUndo } from "../services/adminUndo"
import {
	bindLabChanges, countLabRecords, currentLabChanges, recordsOf, resetLabChangesForTests, stageCells, writesOf,
	type LabCellEdit, type LabDryRun,
} from "../services/labChanges"
import type { LabRow, LabSnapshot, LabTable, LabValue } from "../services/labSnapshot"
import { siteAdminKeys } from "../services/siteAdminQueries"
import { formatDate } from "../utils/dateFormat"

const COMPUTED = [
	{ name: "starts", label: "Starts", type: "datetime" as const },
	{ name: "ends", label: "Ends", type: "datetime" as const },
	{ name: "predicted", label: "Predicted", type: "boolean" as const },
]

function banner(id: number, name: string, fields: Record<string, unknown> = {}) {
	return {
		id, label: name, picture: null, name, banner_category: "standard", is_rerun: false, rate: "0.75",
		jp_start_date: "2023-01-20T22:00:00Z", global_end_date: null, schedule_offset_days: 0, offset_relative_to: null,
		game_id: 30000 + id, image: null,
		...fields,
		computed: { starts: "2027-01-01T22:00:00Z", ends: "2027-01-10T21:59:59Z", predicted: true },
	}
}

const BANNERS: LabTable = {
	resource: "bannertimeline",
	label: "banner timeline",
	label_plural: "banner timelines",
	group: "banners",
	count: 4,
	fields: [
		{ name: "name", label: "Name", type: "text", editable: true },
		{ name: "banner_category", label: "Banner category", type: "choice", editable: true, choices: [["standard", "Standard"], ["rerun", "Rerun"]] },
		{ name: "is_rerun", label: "Is rerun", type: "boolean", editable: true },
		{ name: "rate", label: "Rate", type: "number", editable: true },
		{ name: "jp_start_date", label: "JP start date", type: "datetime", editable: true },
		{ name: "global_end_date", label: "Global end date", type: "datetime", editable: true },
		{ name: "schedule_offset_days", label: "Schedule offset (days)", type: "integer", editable: true },
		{ name: "offset_relative_to", label: "Relative to banner", type: "one", editable: true, resource: "bannertimeline" },
		// The admin form does not take it (an import's column), and a picture is never typed.
		{ name: "game_id", label: "Game id", type: "integer", editable: false },
		{ name: "image", label: "Image", type: "image", editable: true },
	],
	computed: COMPUTED,
	rows: [
		banner(70, "Daitaku Helios", { global_end_date: "2026-11-14T21:59:59Z" }),
		banner(73, "Twin Turbo", { schedule_offset_days: 3 }),
		banner(75, "Symboli Kris S", { banner_category: "rerun" }),
		banner(157, "Twin Turbo"),
	] as unknown as LabTable["rows"],
}

const SNAPSHOT: LabSnapshot = { as_of: 12, tables: [BANNERS], left_out: [] }
const SCHEMA = {
	sections: ["content"], pages: ["lab"],
	groups: [{ key: "banners", label: "Banners", resources: ["bannertimeline"] }],
	resources: [{ name: "bannertimeline", label: "banner timeline", label_plural: "banner timelines", section: "content" }],
}

const columns = columnsOf(BANNERS)
const column = (key: string): SheetColumn => columns.find((item) => item.key === key)!
const [helios, turbo, kris, turboTwo] = BANNERS.rows
const labels = (_resource: string, id: number) => BANNERS.rows.find((row) => row.id === id)?.label
const names = (resource: string, text: string) =>
	resource === "bannertimeline" ? BANNERS.rows.filter((row) => row.label.toLowerCase() === text.toLowerCase()).map((row) => row.id) : undefined
const parse = (text: string, key: string, current: LabValue = null) => parseCell(text, column(key), { current, labels, names })
const value = (text: string, key: string, current: LabValue = null) => {
	const parsed = parse(text, key, current)
	if (!parsed.ok) throw new Error(parsed.message)
	return parsed.value
}
const stored: EditContext = { labels, names, valueAt: valueOf }

beforeEach(() => {
	localStorage.clear()
	clearAdminFlags()
	clearAdminUndo()
	resetTrayForTests()
	resetLabChangesForTests()
	bindTray("user_a")
	bindLabChanges("user_a")
})
afterEach(() => {
	resetTrayForTests()
	resetLabChangesForTests()
	vi.unstubAllGlobals()
})

describe("what a typed cell means", () => {
	it("reads every kind of cell back from what the sheet writes for it", () => {
		// The round trip: the text a cell shows, typed into an EMPTY cell of the column, is the stored value.
		for (const row of BANNERS.rows) {
			for (const item of columns.filter((one) => one.editable)) {
				const held = valueOf(row, item)
				if (held === null || item.type === "datetime") continue
				expect(value(cellText(held, item, labels), item.key), `${row.label} ${item.key}`).toEqual(item.name === "offset_relative_to" ? held : held)
			}
		}
	})

	it("changes nothing when the text is what the cell already says, seconds and all", () => {
		const end = "2026-11-14T21:59:59Z"
		// The screen leaves the seconds out; pasting the cell over itself must not lose them.
		expect(value(cellText(end, column("global_end_date")), "global_end_date", end)).toBe(end)
		expect(value("0.750", "rate", "0.75")).toBe("0.75")
	})

	it("keeps the cell's UTC time when only a day is typed, across the viewer's clock change", () => {
		// The reset is a fixed UTC instant. Los Angeles changes its clock between these two days,
		// so keeping the viewer's time of day would land an hour off it.
		const zone = process.env.TZ
		try {
			for (const TZ of ["America/Los_Angeles", "Asia/Tokyo", "UTC"]) {
				process.env.TZ = TZ
				for (const [held, typed] of [["2026-11-14T21:59:59Z", "2027/3/20"], ["2026-11-04T22:00:00Z", "2027/3/20"], ["2027-03-20T22:00:00Z", "2026/12/1"]]) {
					const moved = value(typed, "global_end_date", held) as string
					expect(moved.slice(10), `${TZ} ${held}`).toBe(held.slice(10))
					// And the day the screen shows is the day that was typed.
					expect(formatDate(moved), `${TZ} ${held}`).toBe(typed)
				}
			}
		} finally {
			if (zone === undefined) delete process.env.TZ
			else process.env.TZ = zone
		}
	})

	it("never invents a time: a day alone in an empty date cell is refused", () => {
		expect(parse("2026/11/20", "global_end_date", null)).toEqual({ ok: false, message: "Add a time, like 2027/5/1 15:00." })
		const typed = new Date(value("2026/11/20 3:05 PM", "global_end_date", null) as string)
		expect([typed.getFullYear(), typed.getMonth(), typed.getDate(), typed.getHours(), typed.getMinutes(), typed.getSeconds()]).toEqual([2026, 10, 20, 15, 5, 0])
		expect(new Date(value("2026-11-20 15:05:09", "global_end_date", null) as string).getSeconds()).toBe(9)
		// An ISO instant is taken as it is.
		expect(value("2026-11-20T21:59:59Z", "global_end_date", null)).toBe("2026-11-20T21:59:59Z")
		expect(parse("2026/2/30 10:00", "global_end_date").ok).toBe(false)
		expect(parse("next week", "global_end_date").ok).toBe(false)
	})

	it("takes numbers, yes and no, and a choice by its label or its value", () => {
		expect(value("+3", "schedule_offset_days", 0)).toBe(3)
		expect(value("-5", "schedule_offset_days", 0)).toBe(-5)
		expect(parse("3.5", "schedule_offset_days", 0).ok).toBe(false)
		expect(value("1.5", "rate", "0.75")).toBe("1.5")
		expect(parse("a lot", "rate", "0.75").ok).toBe(false)
		expect(value("yes", "is_rerun", false)).toBe(true)
		expect(value("No", "is_rerun", true)).toBe(false)
		expect(parse("maybe", "is_rerun", true).ok).toBe(false)
		expect(value("Rerun", "banner_category", "standard")).toBe("rerun")
		expect(value("rerun", "banner_category", "standard")).toBe("rerun")
		expect(parse("Legend", "banner_category", "standard")).toEqual({ ok: false, message: "Not one of this column's choices: Standard, Rerun." })
		// An emptied cell is empty, and text keeps the kind of empty it had.
		expect(value("", "schedule_offset_days", 3)).toBeNull()
		expect(value("", "name", "Helios")).toBe("")
	})

	it("finds a linked row by number or by name, and refuses a name that is not exactly one row", () => {
		expect(value("#75", "offset_relative_to")).toBe(75)
		expect(value("symboli kris s", "offset_relative_to")).toBe(75)
		expect(parse("Nobody", "offset_relative_to")).toEqual({ ok: false, message: 'Nothing is called "Nobody".' })
		// Two windows share the name: never a guess, never null.
		expect(parse("Twin Turbo", "offset_relative_to")).toEqual({ ok: false, message: '2 rows are called "Twin Turbo". Write the number, like #73.' })
	})

	it("refuses a column that can't be typed in", () => {
		for (const key of ["=starts", "game_id", "image"]) expect(parse("1", key).ok, key).toBe(false)
	})
})

describe("a paste, fill down and find and replace", () => {
	const shown = ["schedule_offset_days", "banner_category", "game_id", "=starts"].map(column)

	it("reads a block copied from a spreadsheet, quotes and all", () => {
		expect(parseBlock("1\tStandard\n2\tRerun\n")).toEqual([["1", "Standard"], ["2", "Rerun"]])
		expect(parseBlock('"two\nlines"\t"say ""hi"""\r\nx\t')).toEqual([["two\nlines", 'say "hi"'], ["x", ""]])
		expect(parseBlock("")).toEqual([])
	})

	it("lays a block over the grid from the picked cell and says what it left out", () => {
		const block = [["7", "Rerun", "9"], ["x", "Standard", "9"], ["1", "Rerun", "9"], ["1", "Rerun", "9"]]
		const result = pasteBlock(block, BANNERS.rows.slice(1), shown, { row: 0, column: 0 }, stored)
		// Three rows under the picked one: the fourth line fell off the table.
		expect(result.cells.map((cell) => [cell.row.id, cell.column.name, cell.value])).toEqual([
			[73, "schedule_offset_days", 7], [73, "banner_category", "rerun"],
			[75, "banner_category", "standard"],
			[157, "schedule_offset_days", 1], [157, "banner_category", "rerun"],
		])
		expect(result.readOnly).toBe(3)
		expect(result.overflow).toBe(3)
		expect(result.refused).toEqual([{ row: "Symboli Kris S", column: "Schedule offset (days)", message: "Not a whole number." }])
		expect(leftOut(result)).toBe(
			"Symboli Kris S, Schedule offset (days): Not a whole number. 3 cells are in a column that can't be typed in. 3 cells fell past the edge of the table.",
		)
	})

	it("fills a picked run of rows from one copied cell", () => {
		const result = pasteBlock([["4"]], BANNERS.rows, shown, { row: 1, column: 0, lastRow: 3 }, stored)
		expect(result.cells.map((cell) => [cell.row.id, cell.value])).toEqual([[73, 4], [75, 4], [157, 4]])
	})

	it("fills down with the top cell's value, staged or stored", () => {
		const context: EditContext = { ...stored, valueAt: (row, item) => (row.id === 73 && item.name === "schedule_offset_days" ? 9 : valueOf(row, item)) }
		const result = fillDown(BANNERS.rows, column("schedule_offset_days"), 1, 3, context)
		expect(result.cells.map((cell) => [cell.row.id, cell.value])).toEqual([[75, 9], [157, 9]])
		expect(fillDown(BANNERS.rows, column("game_id"), 0, 3, stored).cells).toEqual([])
	})

	it("replaces text in one column, in the rows that hold it", () => {
		const result = replaceInColumn(BANNERS.rows, column("name"), "turbo", "Turbo $1", stored)
		expect(result.cells.map((cell) => [cell.row.id, cell.value])).toEqual([[73, "Twin Turbo $1"], [157, "Twin Turbo $1"]])
		expect(replaceInColumn(BANNERS.rows, column("name"), "", "x", stored).cells).toEqual([])
		// A replacement the column can't hold is refused per cell.
		expect(replaceInColumn(BANNERS.rows, column("schedule_offset_days"), "3", "three", stored).refused).toHaveLength(1)
	})
})

describe("the staged changes", () => {
	const edit = (row: LabRow, field: string, next: LabValue, asOf = 12): LabCellEdit =>
		toEdits([{ row, column: column(field), value: next }], "bannertimeline", asOf)[0]

	it("holds one edit per cell, over the stored value, and lets go of a cell put back", () => {
		expect(stageCells([edit(turbo, "schedule_offset_days", 5), edit(turbo, "name", "Turbo")])).toEqual({ staged: 2, restored: 0, inTray: 0 })
		stageCells([edit(turbo, "schedule_offset_days", 8, 30)])
		const held = currentLabChanges().find((item) => item.field === "schedule_offset_days")
		// `was` is what is stored, and the edit is as old as its first typing.
		expect(held).toMatchObject({ value: 8, was: 3, asOf: 12, fieldLabel: "Schedule offset (days)" })
		expect(stageCells([edit(turbo, "schedule_offset_days", 3)])).toEqual({ staged: 0, restored: 1, inTray: 0 })
		expect(currentLabChanges().map((item) => item.field)).toEqual(["name"])
		// A cell set to what is stored never waits.
		expect(stageCells([edit(kris, "banner_category", "rerun")]).staged).toBe(0)
	})

	it("is kept on the device for the account, and is another account's nothing", () => {
		stageCells([edit(turbo, "schedule_offset_days", 5)])
		resetLabChangesForTests()
		bindLabChanges("user_b")
		expect(currentLabChanges()).toEqual([])
		bindLabChanges("user_a")
		expect(currentLabChanges()).toHaveLength(1)
	})

	it("refuses a record that already waits in the changes tray", () => {
		addToTray({ resource: "bannertimeline", id: 73, label: "Twin Turbo", body: { version: "v", fields: { name: "T" } }, draft: {} as never, pictures: {}, previews: [] })
		expect(stageCells([edit(turbo, "schedule_offset_days", 5), edit(kris, "schedule_offset_days", 5)])).toEqual({ staged: 1, restored: 0, inTray: 1 })
		expect(currentLabChanges().map((item) => item.id)).toEqual([75])
	})

	it("becomes one write per record, updates only", () => {
		stageCells([edit(turbo, "schedule_offset_days", 5), edit(kris, "name", "Kris"), edit(turbo, "name", "Turbo")])
		const records = recordsOf(currentLabChanges())
		expect(countLabRecords(currentLabChanges())).toBe(2)
		expect(writesOf(records)).toEqual([
			{ op: "update", resource: "bannertimeline", id: 73, body: { fields: { schedule_offset_days: 5, name: "Turbo" } } },
			{ op: "update", resource: "bannertimeline", id: 75, body: { fields: { name: "Kris" } } },
		])
	})

	it("is laid over the snapshot's stored columns only", () => {
		stageCells([edit(turbo, "schedule_offset_days", 5)])
		const after = withStaged(SNAPSHOT, currentLabChanges())
		const row = after.tables[0].rows.find((item) => item.id === 73)!
		expect(row.schedule_offset_days).toBe(5)
		// What the site works out is the server's to say (the dry run's `dates.rows`).
		expect(row.computed).toBe(turbo.computed)
		expect(after.tables[0].rows[0]).toBe(helios)
		expect(turboTwo.schedule_offset_days).toBe(0)
	})
})

const fetchMock = vi.fn()
const answer = (status: number, body: unknown) => ({ ok: status < 400, status, json: async () => body }) as unknown as Response
const sent = (suffix: string) => fetchMock.mock.calls
	.filter(([url]) => String(url).endsWith(suffix))
	.map(([, init]) => JSON.parse(String((init as RequestInit).body)) as { writes: Array<{ id: number; body: { fields: Record<string, unknown>; version?: string } }>; as_of?: number; note?: string })

function renderLab(element: React.ReactNode, path: string) {
	const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
	client.setQueryData(siteAdminKeys.schema, SCHEMA)
	return render(
		<QueryClientProvider client={client}>
			<MemoryRouter initialEntries={[path]}>
				<Routes>
					<Route path="/app/admin/lab/sheet/:resource" element={element} />
					<Route path="/app/admin/lab/review" element={element} />
					<Route path="/app/admin/lab/sheet" element={<p>The sheet</p>} />
				</Routes>
			</MemoryRouter>
		</QueryClientProvider>,
	)
}

describe("typing in the Sheet", () => {
	const cellOf = (rowName: string, heading: string) => {
		const grid = screen.getByRole("table", { name: "Banner timelines" })
		const index = within(grid).getAllByRole("columnheader").findIndex((header) => header.textContent === heading)
		const row = within(grid).getAllByRole("row").find((item) => item.getAttribute("aria-rowindex") && within(item).queryAllByRole("button")[0]?.textContent === rowName)!
		return within(row).getAllByRole("cell")[index]
	}

	it("opens a cell on a double click, takes Enter, and marks the cell not saved", () => {
		renderLab(<LabSheet snapshot={SNAPSHOT} />, "/app/admin/lab/sheet/bannertimeline")
		fireEvent.doubleClick(cellOf("Symboli Kris S", "Schedule offset"))
		const input = screen.getByRole("textbox", { name: "Schedule offset (days), Symboli Kris S" })
		expect(input).toHaveValue("0")
		fireEvent.change(input, { target: { value: "6" } })
		fireEvent.keyDown(input, { key: "Enter" })
		expect(currentLabChanges()).toMatchObject([{ resource: "bannertimeline", id: 75, field: "schedule_offset_days", value: 6, was: 0, asOf: 12 }])
		const cell = cellOf("Symboli Kris S", "Schedule offset")
		expect(cell).toHaveTextContent("+6")
		expect(cell).toHaveClass("is-edited")
		expect(cell).toHaveAttribute("title", "Not saved. Stored: 0")
		expect(screen.getByText("1 cell not saved")).toBeInTheDocument()
		expect(screen.getByRole("link", { name: /Review/ })).toHaveAttribute("href", "/app/admin/lab/review")
	})

	it("keeps the cell open on a value it can't hold, and never opens a column that can't be typed in", () => {
		renderLab(<LabSheet snapshot={SNAPSHOT} />, "/app/admin/lab/sheet/bannertimeline")
		fireEvent.doubleClick(cellOf("Symboli Kris S", "Schedule offset"))
		const input = screen.getByRole("textbox", { name: "Schedule offset (days), Symboli Kris S" })
		fireEvent.change(input, { target: { value: "soon" } })
		fireEvent.keyDown(input, { key: "Enter" })
		expect(currentLabChanges()).toEqual([])
		expect(screen.getByRole("textbox", { name: "Schedule offset (days), Symboli Kris S" })).toBeInTheDocument()
		fireEvent.keyDown(input, { key: "Escape" })
		fireEvent.doubleClick(cellOf("Symboli Kris S", "ƒStarts"))
		expect(screen.queryByRole("textbox", { name: /Symboli Kris S/ })).not.toBeInTheDocument()
	})

	it("pastes a block from the picked cell and fills down a picked run", () => {
		renderLab(<LabSheet snapshot={SNAPSHOT} />, "/app/admin/lab/sheet/bannertimeline")
		const scroller = screen.getByLabelText("Banner timelines, cells")
		fireEvent.click(cellOf("Daitaku Helios", "Schedule offset"))
		fireEvent.paste(scroller, { clipboardData: { getData: () => "1\n2\n" } })
		expect(currentLabChanges().map((item) => [item.id, item.value])).toEqual([[70, 1], [73, 2]])
		fireEvent.click(cellOf("Symboli Kris S", "Schedule offset"), { shiftKey: true })
		fireEvent.click(screen.getByRole("button", { name: "Fill down" }))
		expect(currentLabChanges().map((item) => [item.id, item.value])).toEqual([[70, 1], [73, 1], [75, 1]])
		// Put back drops the picked cells' edits.
		fireEvent.click(screen.getByRole("button", { name: "Put back" }))
		expect(currentLabChanges()).toEqual([])
	})

	it("finds and replaces in one column of the rows on screen", () => {
		renderLab(<LabSheet snapshot={SNAPSHOT} />, "/app/admin/lab/sheet/bannertimeline")
		fireEvent.click(screen.getByRole("button", { name: "Find and replace" }))
		fireEvent.change(screen.getByRole("combobox", { name: "Column" }), { target: { value: "schedule_offset_days" } })
		fireEvent.change(screen.getByRole("textbox", { name: "Find" }), { target: { value: "3" } })
		fireEvent.change(screen.getByRole("textbox", { name: "Replace with" }), { target: { value: "4" } })
		fireEvent.click(screen.getByRole("button", { name: "Replace in 1 row" }))
		expect(currentLabChanges()).toMatchObject([{ id: 73, field: "schedule_offset_days", value: 4, was: 3 }])
	})
})

describe("Review", () => {
	const DRY: LabDryRun = {
		as_of: 14,
		cap: 100,
		ok: true,
		writes: [
			{ index: 0, op: "update", resource: "bannertimeline", id: 73, label: "Twin Turbo", ok: true, deferred: false, version: "v73", stale: true, errors: [], changes: [], import_owned: ["name"] },
			{ index: 1, op: "update", resource: "bannertimeline", id: 75, label: "Symboli Kris S", ok: true, deferred: false, version: "v75", stale: false, errors: [], changes: [], import_owned: [] },
		],
		dates: {
			moved: [{ resource: "bannertimeline", id: 73, label: "Twin Turbo", before: { start: "2027-01-01T22:00:00Z", end: null, predicted: true }, after: { start: "2027-01-06T22:00:00Z", end: null, predicted: true } }],
			rows: null,
		},
		bot: [],
		warnings: [],
	}
	const stageTwo = () => stageCells(toEdits([
		{ row: turbo, column: column("schedule_offset_days"), value: 8 },
		{ row: turbo, column: column("name"), value: "Turbo" },
		{ row: kris, column: column("offset_relative_to"), value: 73 },
	], "bannertimeline", 12))
	const review = () => renderLab(<LabReview snapshot={SNAPSHOT} dates={[]} checks={[]} format={{ day: String, instant: String, zone: () => "" }} />, "/app/admin/lab/review")

	beforeEach(() => {
		fetchMock.mockReset()
		vi.stubGlobal("fetch", fetchMock)
	})

	it("says so when nothing waits, and asks the server nothing", () => {
		review()
		expect(screen.getByText("No changes waiting")).toBeInTheDocument()
		expect(fetchMock).not.toHaveBeenCalled()
	})

	it("shows each change with the server's verdict, then publishes exactly what was checked", async () => {
		stageTwo()
		fetchMock.mockImplementation(async (url: string) => (String(url).endsWith("lab/dry-run") ? answer(200, DRY) : answer(200, { batch: "b1", results: [] })))
		review()
		expect(await screen.findByText("Every change passes")).toBeInTheDocument()
		expect(sent("lab/dry-run")).toEqual([{ as_of: 12, writes: [
			{ op: "update", resource: "bannertimeline", id: 73, body: { fields: { schedule_offset_days: 8, name: "Turbo" } } },
			{ op: "update", resource: "bannertimeline", id: 75, body: { fields: { offset_relative_to: 73 } } },
		] }])
		const changes = screen.getByRole("region", { name: "Changes" })
		// Before and after, written as the Sheet writes a cell; a linked row by its name.
		expect(within(changes).getByText("+3")).toBeInTheDocument()
		expect(within(changes).getByText("+8")).toBeInTheDocument()
		expect(within(changes).getAllByText("Twin Turbo").length).toBeGreaterThan(1)
		expect(within(changes).getByText("Changed since the Lab read it")).toBeInTheDocument()
		expect(within(changes).getByText("The next deploy sets this again")).toBeInTheDocument()
		const moves = screen.getByRole("region", { name: "Dates that move" })
		expect(within(moves).getByText(formatDate("2027-01-06T22:00:00Z"))).toBeInTheDocument()

		fireEvent.change(screen.getByPlaceholderText("A note for History"), { target: { value: "Anniversary slip" } })
		fireEvent.click(screen.getByRole("button", { name: "Publish 2 records" }))
		await waitFor(() => expect(currentLabChanges()).toEqual([]))
		const [published] = sent("lab/publish")
		expect(published.note).toBe("Anniversary slip")
		// The same writes, each with the version its check answered.
		expect(published.writes.map((write) => [write.id, write.body.version, write.body.fields])).toEqual([
			[73, "v73", { schedule_offset_days: 8, name: "Turbo" }],
			[75, "v75", { offset_relative_to: 73 }],
		])
		// One batch, so Ctrl+Z undoes it as one. Nothing went to the tray's route.
		expect(lastWrite()).toMatchObject({ kind: "batch", batch: "b1" })
		expect(fetchMock.mock.calls.some(([url]) => String(url).endsWith("site-admin/batch"))).toBe(false)
		expect(await screen.findByText("No changes waiting")).toBeInTheDocument()
	})

	it("offers no publish while a form refuses a change, and names the field", async () => {
		stageTwo()
		const failing: LabDryRun = { ...DRY, ok: false, writes: [{ ...DRY.writes[0], ok: false, errors: [{ path: "fields.schedule_offset_days", message: "Set a rule or a number, never both." }] }, DRY.writes[1]] }
		fetchMock.mockImplementation(async () => answer(200, failing))
		review()
		expect(await screen.findByText("1 can't be saved")).toBeInTheDocument()
		expect(screen.getByText("Schedule offset (days): Set a rule or a number, never both.")).toBeInTheDocument()
		expect(screen.getByRole("button", { name: "Publish 2 records" })).toBeDisabled()
		// Dropping the record checks what is left.
		fireEvent.click(screen.getByRole("button", { name: "Drop the changes to Twin Turbo" }))
		await waitFor(() => expect(sent("lab/dry-run")).toHaveLength(2))
		expect(sent("lab/dry-run")[1].writes.map((write) => write.id)).toEqual([75])
	})

	it("refuses to publish a record that also waits in the changes tray", async () => {
		stageTwo()
		fetchMock.mockImplementation(async () => answer(200, DRY))
		review()
		await screen.findByText("Every change passes")
		act(() => addToTray({ resource: "bannertimeline", id: 75, label: "Symboli Kris S", body: { version: "v", fields: { name: "K" } }, draft: {} as never, pictures: {}, previews: [] }))
		expect(screen.getByRole("alert")).toHaveTextContent("Symboli Kris S also has an edit in the changes tray. Publish or drop one of the two first.")
		expect(screen.getByRole("button", { name: "Publish 2 records" })).toBeDisabled()
	})

	it("sends a set over the server's cap in parts", async () => {
		stageTwo()
		fetchMock.mockImplementation(async (_url: string, init?: RequestInit) => {
			const body = JSON.parse(String(init?.body)) as { writes: unknown[] }
			return body.writes.length > 1
				? answer(400, { error: "A change set holds 1 records at most.", code: "cap", cap: 1 })
				: answer(200, { ...DRY, cap: 1, writes: [DRY.writes[0]] })
		})
		review()
		expect(await screen.findByText("A set holds 1 records at most. This is the first 1 of 2; the rest are next.")).toBeInTheDocument()
		await waitFor(() => expect(screen.getByRole("button", { name: "Publish 1 record" })).toBeEnabled())
	})

	it("saves nothing and checks again when a record changed after the check", async () => {
		stageTwo()
		fetchMock.mockImplementation(async (url: string) => (String(url).endsWith("lab/dry-run") ? answer(200, DRY) : answer(409, { error: "Changed.", index: 0 })))
		review()
		await screen.findByText("Every change passes")
		fireEvent.click(screen.getByRole("button", { name: "Publish 2 records" }))
		expect(await screen.findByText("Nothing was published: a record changed after this check. It has been checked again.")).toBeInTheDocument()
		await waitFor(() => expect(sent("lab/dry-run")).toHaveLength(2))
		expect(currentLabChanges()).toHaveLength(3)
	})
})
