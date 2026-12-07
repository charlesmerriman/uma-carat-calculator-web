/**
 * The Lab's Sheet and Overview (notes/data-lab-plan.md, PR 3): the sheet's
 * plain functions (columns, cells, search, filter, sort, the text a copy or a
 * download writes, which rows a scroller draws), then the two screens drawn
 * from a snapshot shaped like the API's (backend site_admin/lab.py).
 */
import { fireEvent, render, screen, within } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { MemoryRouter, Route, Routes } from "react-router-dom"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { adminPages } from "../components/admin/adminRoutes"
import { LabOverview } from "../components/admin/panel/lab/LabOverview"
import { LabSheet } from "../components/admin/panel/lab/LabSheet"
import {
	NAME_KEY, cellText, columnsOf, defaultColumns, onDailyReset, toDelimited, viewRows, windowOf, type SheetView,
} from "../components/admin/panel/lab/sheetModel"
import { clearAdminFlags } from "../services/adminModeStore"
import type { LabSnapshot, LabTable } from "../services/labSnapshot"
import { siteAdminKeys } from "../services/siteAdminQueries"
import type { Account } from "../types/account"
import { formatDate, formatSheetsDate } from "../utils/dateFormat"

const COMPUTED = [
	{ name: "starts", label: "Starts", type: "datetime" as const },
	{ name: "ends", label: "Ends", type: "datetime" as const },
	{ name: "predicted", label: "Predicted", type: "boolean" as const },
	{ name: "applied_offset_days", label: "Offset applied (days)", type: "number" as const },
	{ name: "rule_offset_days", label: "Rule works out to (days)", type: "number" as const },
	{ name: "rule_met", label: "Rule met", type: "boolean" as const },
]

function banner(id: number, name: string, fields: Record<string, unknown>, computed: Record<string, unknown>) {
	return {
		id, label: name, picture: null, name, banner_category: "standard", jp_start_date: "2023-01-20T22:00:00Z",
		global_start_date: null, schedule_offset_days: 0, offset_relative_to: null, editor_notes: "", jp_link: "",
		...fields,
		computed: { starts: null, ends: null, predicted: true, applied_offset_days: 0, rule_offset_days: null, rule_met: null, ...computed },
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
		{ name: "jp_start_date", label: "JP start date", type: "datetime", editable: true },
		{ name: "global_start_date", label: "Global start date", type: "datetime", editable: true },
		{ name: "schedule_offset_days", label: "Schedule offset (days)", type: "integer", editable: true },
		{ name: "offset_relative_to", label: "Relative to banner", type: "one", editable: true, resource: "bannertimeline" },
		{ name: "editor_notes", label: "Editor notes", type: "textarea", editable: true },
		{ name: "jp_link", label: "JP link", type: "text", editable: true },
	],
	computed: COMPUTED,
	rows: [
		banner(70, "Daitaku Helios", { global_start_date: "2026-11-04T22:00:00Z" }, { starts: "2026-11-04T22:00:00Z", ends: "2026-11-14T21:59:59Z", predicted: false }),
		banner(73, "Mr. C.B. + Twin Turbo", { schedule_offset_days: 3, jp_start_date: "2023-02-24T22:00:00Z" }, { starts: "2026-12-01T22:00:00Z", ends: "2026-12-25T21:59:59Z", applied_offset_days: 3 }),
		banner(75, "Symboli Kris S", { schedule_offset_days: -5, banner_category: "rerun", jp_start_date: "2023-03-20T22:00:00Z" }, { starts: "2026-12-19T22:00:00Z", ends: "2026-12-28T21:59:59Z", applied_offset_days: 2 }),
		banner(157, "Transcend", { offset_relative_to: 73, jp_start_date: "2024-03-12T22:00:00Z" }, { starts: "2027-08-29T22:00:00Z", ends: "2027-09-07T21:59:59Z", applied_offset_days: 20.71, rule_offset_days: 5.71, rule_met: true }),
	] as unknown as LabTable["rows"],
}

const RANKS: LabTable = {
	resource: "clubrank",
	label: "club rank",
	label_plural: "club ranks",
	group: "income",
	count: 2,
	fields: [
		{ name: "name", label: "Name", type: "text", editable: true },
		{ name: "income_amount", label: "Income amount", type: "integer", editable: true },
	],
	computed: [],
	rows: [
		{ id: 1, label: "SS", picture: null, name: "SS", income_amount: 3000 },
		{ id: 2, label: "A", picture: null, name: "A", income_amount: 900 },
	] as unknown as LabTable["rows"],
}

const SNAPSHOT: LabSnapshot = { as_of: 12, tables: [BANNERS, RANKS], left_out: ["skill"] }

const SCHEMA = {
	sections: ["today", "content", "history"],
	pages: ["today", "schedule", "library", "lab", "history"],
	groups: [
		{ key: "banners", label: "Banners", resources: ["bannertimeline"] },
		{ key: "characters", label: "Characters", resources: ["skill"] },
		{ key: "income", label: "Income", resources: ["clubrank"] },
	],
	resources: [
		{ name: "bannertimeline", label: "banner timeline", label_plural: "banner timelines", section: "content" },
		{ name: "skill", label: "skill", label_plural: "skills", section: "content" },
		{ name: "clubrank", label: "club rank", label_plural: "club ranks", section: "content" },
	],
}

const ALL: SheetView = { search: "", filters: {}, state: "all", sort: null }
const labels = (resource: string, id: number) => SNAPSHOT.tables.find((table) => table.resource === resource)?.rows.find((row) => row.id === id)?.label

describe("the sheet's columns and cells", () => {
	const columns = columnsOf(BANNERS)
	const column = (key: string) => columns.find((item) => item.key === key)!

	it("lists every stored field, then what the site works out, marked", () => {
		expect(columns.map((item) => item.key).slice(-6)).toEqual(["=starts", "=ends", "=predicted", "=applied_offset_days", "=rule_offset_days", "=rule_met"])
		expect(column("=starts").worked).toBe(true)
		expect(column("jp_start_date").worked).toBe(false)
	})

	it("starts without the name, long text and source links, which Columns brings back", () => {
		const shown = defaultColumns(columns)
		expect(shown).not.toContain("name")
		expect(shown).not.toContain("editor_notes")
		expect(shown).not.toContain("jp_link")
		expect(shown).toContain("schedule_offset_days")
		expect(shown).toContain("=starts")
		// A calendar starts on its dates: the category and the rule's columns are in Columns.
		expect(shown).not.toContain("banner_category")
		expect(shown).not.toContain("offset_relative_to")
		expect(defaultColumns(columnsOf(RANKS))).toEqual(["income_amount"])
	})

	it("writes a cell the way a person reads it", () => {
		const [confirmed, slipped, early, ruled] = BANNERS.rows
		// A worked-out date is a day; a stored one keeps its time.
		expect(cellText(confirmed.computed!.starts, column("=starts"))).toBe(formatDate("2026-11-04T22:00:00Z"))
		expect(cellText(confirmed.global_start_date as string, column("global_start_date"))).toContain(formatDate("2026-11-04T22:00:00Z"))
		expect(cellText(confirmed.global_start_date as string, column("global_start_date"))).not.toBe(formatDate("2026-11-04T22:00:00Z"))
		// An offset is signed; a choice is its label; a foreign key is the other row's name.
		expect(cellText(slipped.schedule_offset_days as number, column("schedule_offset_days"))).toBe("+3")
		expect(cellText(early.schedule_offset_days as number, column("schedule_offset_days"))).toBe("-5")
		expect(cellText(0, column("schedule_offset_days"))).toBe("0")
		expect(cellText("rerun", column("banner_category"))).toBe("Rerun")
		expect(cellText(ruled.offset_relative_to as number, column("offset_relative_to"), labels)).toBe("Mr. C.B. + Twin Turbo")
		expect(cellText(999, column("offset_relative_to"), labels)).toBe("#999")
		expect(cellText(null, column("global_start_date"))).toBe("")
	})
})

describe("a stored time", () => {
	it("is on the daily reset at 22:00:00 or 21:59:59 UTC and nowhere else", () => {
		expect(onDailyReset("2026-11-04T22:00:00Z")).toBe(true)
		expect(onDailyReset("2026-11-14T21:59:59Z")).toBe(true)
		// A confirmed start typed at the wrong hour, and a login gift's 15:00.
		expect(onDailyReset("2026-10-24T06:00:00Z")).toBe(false)
		expect(onDailyReset("2026-10-24T15:00:00Z")).toBe(false)
		expect(onDailyReset("not a date")).toBe(false)
	})
})

describe("the rows the sheet shows", () => {
	const columns = columnsOf(BANNERS)
	const shown = columns.filter((column) => defaultColumns(columns).includes(column.key))
	const names = (view: Partial<SheetView>) => viewRows(BANNERS, columns, shown, { ...ALL, ...view }, labels).map((row) => row.label)

	it("searches the name and the cells on screen", () => {
		expect(names({ search: "kris" })).toEqual(["Symboli Kris S"])
		// A cell's text is searched only while its column is on screen.
		expect(names({ search: "rerun" })).toEqual([])
		expect(viewRows(BANNERS, columns, columns, { ...ALL, search: "rerun" }, labels).map((row) => row.label)).toEqual(["Symboli Kris S"])
		// The foreign key's cell reads as the other row's name, so the search finds it there.
		expect(viewRows(BANNERS, columns, columns, { ...ALL, search: "twin turbo" }, labels).map((row) => row.label)).toEqual(["Mr. C.B. + Twin Turbo", "Transcend"])
	})

	it("filters one column, and Predicted or Confirmed", () => {
		expect(names({ filters: { schedule_offset_days: "+3" } })).toEqual(["Mr. C.B. + Twin Turbo"])
		expect(names({ state: "confirmed" })).toEqual(["Daitaku Helios"])
		expect(names({ state: "predicted" })).toHaveLength(3)
	})

	it("sorts on the value, not on its text", () => {
		expect(names({ sort: { key: "schedule_offset_days", descending: false } })[0]).toBe("Symboli Kris S")
		expect(names({ sort: { key: "schedule_offset_days", descending: true } })[0]).toBe("Mr. C.B. + Twin Turbo")
		expect(names({ sort: { key: "=starts", descending: true } })[0]).toBe("Transcend")
		expect(names({ sort: { key: NAME_KEY, descending: false } })[0]).toBe("Daitaku Helios")
	})

	it("keeps empty cells last whichever way a column is sorted", () => {
		for (const descending of [false, true]) {
			const sorted = names({ sort: { key: "global_start_date", descending } })
			expect(sorted[0]).toBe("Daitaku Helios")
		}
	})

	it("writes a copy and a download as the screen reads", () => {
		const offset = columns.filter((column) => column.key === "schedule_offset_days")
		const tabbed = toDelimited(BANNERS.rows, offset, "\t")
		expect(tabbed.split("\n")[0]).toBe("Name\tSchedule offset (days)")
		expect(tabbed.split("\n")[2]).toBe("Mr. C.B. + Twin Turbo\t+3")
		// A comma in a name is quoted in a CSV and left alone in a paste.
		const comma = [{ ...BANNERS.rows[0], label: 'Helios, "the sun"' }]
		expect(toDelimited(comma, [], ",").split("\n")[1]).toBe('"Helios, ""the sun"""')
		expect(toDelimited(comma, [], "\t").split("\n")[1]).toBe('Helios, "the sun"')
	})

	it("writes dates as YYYY-MM-DD for Sheets, and can leave the name out", () => {
		const dates = columns.filter((column) => column.key === "=starts" || column.key === "=ends")
		const [heading, helios] = toDelimited(BANNERS.rows.slice(0, 1), dates, "\t", labels, { withName: false }).split("\n")
		expect(heading).toBe("Starts\tEnds")
		// The same day the grid shows (the viewer's zone), in the form Sheets reads anywhere.
		expect(helios).toBe(`${formatSheetsDate("2026-11-04T22:00:00Z")}\t${formatSheetsDate("2026-11-14T21:59:59Z")}`)
		expect(helios).toMatch(/^\d{4}-\d{2}-\d{2}\t\d{4}-\d{2}-\d{2}$/)
		// A stored instant keeps its time, on a 24-hour clock.
		const stored = columns.filter((column) => column.key === "global_start_date")
		expect(toDelimited(BANNERS.rows.slice(0, 1), stored, "\t").split("\n")[1]).toMatch(/^Daitaku Helios\t\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/)
	})
})

describe("which rows a scroller draws", () => {
	it("draws the rows in view and a few either side, and accounts for the rest as height", () => {
		const visible = windowOf(36 * 100, 720, 36, 2255, 8)
		expect(visible.first).toBe(92)
		expect(visible.last).toBe(128)
		expect(visible.before).toBe(92 * 36)
		expect(visible.before + (visible.last - visible.first) * 36 + visible.after).toBe(2255 * 36)
	})

	it("draws a short table whole", () => {
		expect(windowOf(0, 720, 36, 5)).toMatchObject({ first: 0, last: 5, before: 0, after: 0 })
	})
})

describe("a page this build has no tab for", () => {
	it("is left out, so an API a release ahead never draws a nameless tab", () => {
		const account = { site_admin: { on: true, sections: ["today"], pages: ["today", "lab", "someday", "history"], unlock: "none" } } as unknown as Account
		expect(adminPages(account)).toEqual(["today", "lab", "history"])
	})
})

function renderLab(element: React.ReactNode, path: string) {
	const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
	client.setQueryData(siteAdminKeys.schema, SCHEMA)
	return render(
		<QueryClientProvider client={client}>
			<MemoryRouter initialEntries={[path]}>
				<Routes>
					<Route path="/app/admin/lab" element={element} />
					<Route path="/app/admin/lab/sheet" element={element} />
					<Route path="/app/admin/lab/sheet/:resource" element={element} />
					<Route path="/app/admin/content/:resource/:id" element={<p>The record's page</p>} />
				</Routes>
			</MemoryRouter>
		</QueryClientProvider>,
	)
}

describe("the Sheet", () => {
	const fetchMock = vi.fn()
	beforeEach(() => {
		clearAdminFlags()
		fetchMock.mockReset()
		vi.stubGlobal("fetch", fetchMock)
	})
	afterEach(() => vi.unstubAllGlobals())

	it("opens the first table in calendar order, with the worked-out columns marked", () => {
		renderLab(<LabSheet snapshot={SNAPSHOT} />, "/app/admin/lab/sheet")
		const grid = screen.getByRole("table", { name: "Banner timelines" })
		const rows = within(grid).getAllByRole("row").filter((row) => row.getAttribute("aria-rowindex"))
		expect(rows.map((row) => within(row).getAllByRole("button")[0].textContent)).toEqual([
			"Daitaku Helios", "Mr. C.B. + Twin Turbo", "Symboli Kris S", "Transcend",
		])
		expect(within(rows[0]).getByText("Confirmed")).toBeInTheDocument()
		expect(within(rows[1]).getByText("Predicted")).toBeInTheDocument()
		expect(within(grid).getByRole("columnheader", { name: "Starts" })).toHaveClass("is-worked")
		expect(screen.getByText("4 rows")).toBeInTheDocument()
	})

	it("narrows as the search is typed and says how many are left", () => {
		renderLab(<LabSheet snapshot={SNAPSHOT} />, "/app/admin/lab/sheet/bannertimeline")
		fireEvent.change(screen.getByPlaceholderText("Search this table"), { target: { value: "transcend" } })
		expect(screen.getByText("1 of 4 rows")).toBeInTheDocument()
		expect(screen.queryByText("Daitaku Helios")).not.toBeInTheDocument()
	})

	it("sorts when a heading is pressed, and turns round on the second press", () => {
		renderLab(<LabSheet snapshot={SNAPSHOT} />, "/app/admin/lab/sheet/bannertimeline")
		const grid = screen.getByRole("table", { name: "Banner timelines" })
		const first = () => within(within(grid).getAllByRole("row").find((row) => row.getAttribute("aria-rowindex") === "1")!).getAllByRole("button")[0].textContent
		const heading = within(grid).getByRole("columnheader", { name: "Schedule offset" })
		fireEvent.click(within(heading).getByRole("button"))
		expect(first()).toBe("Symboli Kris S")
		expect(heading).toHaveAttribute("aria-sort", "ascending")
		fireEvent.click(within(heading).getByRole("button"))
		expect(first()).toBe("Mr. C.B. + Twin Turbo")
	})

	it("brings a hidden column back from Columns", () => {
		renderLab(<LabSheet snapshot={SNAPSHOT} />, "/app/admin/lab/sheet/bannertimeline")
		expect(screen.queryByRole("columnheader", { name: /Editor notes/ })).not.toBeInTheDocument()
		fireEvent.click(screen.getByRole("button", { name: "Columns" }))
		fireEvent.click(screen.getByRole("checkbox", { name: "Editor notes" }))
		expect(screen.getByRole("columnheader", { name: /Editor notes/ })).toBeInTheDocument()
	})

	it("opens a record's own page from its name while Admin view is off", () => {
		renderLab(<LabSheet snapshot={SNAPSHOT} />, "/app/admin/lab/sheet/clubrank")
		fireEvent.click(screen.getByRole("button", { name: "SS" }))
		expect(screen.getByText("The record's page")).toBeInTheDocument()
	})

	it("reads a big table only when it is opened", async () => {
		fetchMock.mockResolvedValue({
			ok: true, status: 200,
			json: async () => ({ as_of: 12, left_out: [], tables: [{ ...RANKS, resource: "skill", label_plural: "skills", count: 2 }] }),
		})
		renderLab(<LabSheet snapshot={SNAPSHOT} />, "/app/admin/lab/sheet/skill")
		expect(await screen.findByRole("table", { name: "Skills" })).toBeInTheDocument()
		expect(fetchMock).toHaveBeenCalledTimes(1)
		expect(String(fetchMock.mock.calls[0][0])).toContain("site-admin/lab/snapshot?tables=skill")
	})
})

describe("the Overview", () => {
	it("names the banner predictions are measured from and counts what is predicted", () => {
		renderLab(<LabOverview snapshot={SNAPSHOT} />, "/app/admin/lab")
		expect(screen.getByText("Daitaku Helios, the newest confirmed banner")).toBeInTheDocument()
		expect(screen.getByText(formatDate("2026-11-04T22:00:00Z"))).toBeInTheDocument()
		expect(screen.getByText("3 banners, 0 CMs, 0 LoH")).toBeInTheDocument()
	})

	it("lists every predicted row that carries a number or a rule, in calendar order", () => {
		renderLab(<LabOverview snapshot={SNAPSHOT} />, "/app/admin/lab")
		const offsets = screen.getByRole("region", { name: "Offsets in force" })
		expect(within(offsets).getByText("+3d")).toBeInTheDocument()
		expect(within(offsets).getByText("-5d")).toBeInTheDocument()
		// A rule shows the number it works out to, not a number anyone typed.
		expect(within(offsets).getByText("+5.71d")).toBeInTheDocument()
		expect(within(offsets).queryByText("Daitaku Helios")).not.toBeInTheDocument()
	})
})
