/**
 * The Admin panel's Library (components/admin/panel/): a table read from the
 * Django admin's own list, a cell edited in place, the change trail with
 * Undo, and Today's quick adds. Every answer is a real one
 * (fixtures/siteAdmin/, dumped from the engine).
 */
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { ChangeList } from "../components/admin/panel/ChangeList"
import { LibraryTable } from "../components/admin/panel/LibraryTable"
import { RecordPage } from "../components/admin/panel/RecordPage"
import { TodayPage } from "../components/admin/panel/TodayPage"
import type { ChangePage } from "../types/siteAdmin"
import BANNER from "./fixtures/siteAdmin/record_bannertimeline.json"
import CHANGES from "./fixtures/siteAdmin/changes.json"
import LIST_RANKS from "./fixtures/siteAdmin/list_clubrank.json"
import LIST_WINDOWS from "./fixtures/siteAdmin/list_bannertimeline.json"
import NEW_UMA from "./fixtures/siteAdmin/new_uma.json"
import SCHEMA from "./fixtures/siteAdmin/schema.json"

const fetchMock = vi.fn()
const answer = (status: number, body: unknown) => ({ ok: status < 400, status, json: async () => body }) as unknown as Response

/** Answers by path, like the API: the schema, the lists, the add form. */
function routeFetch(overrides: Record<string, unknown> = {}) {
	fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
		const path = new URL(url, "http://api.test").pathname.replace(/^.*\/site-admin\//, "")
		const method = init?.method ?? "GET"
		const key = `${method} ${path}`
		if (key in overrides) return answer(200, overrides[key])
		if (path === "schema") return answer(200, SCHEMA)
		if (path === "clubrank") return answer(200, LIST_RANKS)
		if (path === "bannertimeline") return answer(200, LIST_WINDOWS)
		if (path.endsWith("/new")) return answer(200, NEW_UMA)
		if (path === "changes") return answer(200, CHANGES)
		return answer(404, { error: "Not found." })
	})
}

beforeEach(() => {
	fetchMock.mockReset()
	vi.stubGlobal("fetch", fetchMock)
})
afterEach(() => {
	vi.unstubAllGlobals()
})

const Where = () => <output data-testid="where">{useLocation().search}</output>

function renderAt(path: string, element: React.ReactNode, route = "/app/admin/content/:resource") {
	const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
	return render(
		<QueryClientProvider client={client}>
			<MemoryRouter initialEntries={[path]}>
				<Routes>
					<Route path={route} element={<>{element}<Where /></>} />
				</Routes>
			</MemoryRouter>
		</QueryClientProvider>,
	)
}

describe("LibraryTable", () => {
	it("draws the Django admin list's columns, rows and filters", async () => {
		routeFetch()
		renderAt("/app/admin/content/bannertimeline", <LibraryTable section="content" />)
		expect(await screen.findByRole("columnheader", { name: /Jp start date/ })).toBeInTheDocument()
		const first = LIST_WINDOWS.rows[0]
		expect(screen.getByRole("link", { name: first.label })).toHaveAttribute("href", `/app/admin/content/bannertimeline/${first.id}`)
		expect(screen.getByRole("combobox", { name: "banner category" })).toBeInTheDocument()
		expect(screen.getByText(`${LIST_WINDOWS.count} of ${LIST_WINDOWS.total}`)).toBeInTheDocument()
	})

	it("opens a row's JP and Global source from its own cell", async () => {
		const [row, ...rest] = LIST_WINDOWS.rows
		const at = (name: string) => LIST_WINDOWS.columns.findIndex((column) => column.name === name)
		const cells: unknown[] = [...row.cells]
		cells[at("jp_source")] = "JP"
		cells[at("global_source")] = "Global"
		const sources = [
			{ label: "JP source", url: "https://example.com/index.php?page" },
			{ label: "Global source", url: "https://example.com/global" },
		]
		const bare = { ...rest[0], sources: [], cells: rest[0].cells.map((cell, index) => (index === at("jp_source") || index === at("global_source") ? "\u2013" : cell)) }
		routeFetch({ "GET bannertimeline": { ...LIST_WINDOWS, rows: [{ ...row, cells, sources }, bare] } })
		renderAt("/app/admin/content/bannertimeline", <LibraryTable section="content" />)
		const jp = await screen.findByRole("link", { name: "JP source" })
		expect(jp).toHaveTextContent("JP")
		expect(jp).toHaveAttribute("href", "https://example.com/index.php?page")
		expect(jp).toHaveAttribute("target", "_blank")
		// One each: the row with no sources has dashes.
		expect(screen.getByRole("link", { name: "Global source" })).toHaveAttribute("href", "https://example.com/global")
	})

	it("lists every source of the rows in view in one dialog", async () => {
		routeFetch()
		renderAt("/app/admin/content/bannertimeline", <LibraryTable section="content" />)
		fireEvent.click(await screen.findByRole("button", { name: "Open all sources" }))
		const dialog = screen.getByRole("dialog", { name: "Sources on This Page" })
		const withLinks = LIST_WINDOWS.rows.filter((row) => row.sources.length > 0)
		expect(withLinks.length).toBeGreaterThan(0)
		for (const row of withLinks) expect(within(dialog).getByRole("heading", { name: row.label })).toBeInTheDocument()
		const links = within(dialog).getAllByRole("link")
		expect(links).toHaveLength(withLinks.reduce((sum, row) => sum + row.sources.length, 0))
		for (const link of links) expect(link).toHaveAttribute("target", "_blank")
	})

	it("hands the record page the rows it showed, to step through with J and K", async () => {
		routeFetch(Object.fromEntries(LIST_WINDOWS.rows.map((row) => [`GET bannertimeline/${row.id}`, { ...BANNER, id: row.id, label: row.label }])))
		const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
		render(
			<QueryClientProvider client={client}>
				<MemoryRouter initialEntries={["/app/admin/content/bannertimeline"]}>
					<Routes>
						<Route path="/app/admin/content/:resource" element={<LibraryTable section="content" />} />
						<Route path="/app/admin/content/:resource/:id" element={<RecordPage section="content" />} />
					</Routes>
				</MemoryRouter>
			</QueryClientProvider>,
		)
		const [first, second] = LIST_WINDOWS.rows
		fireEvent.click(await screen.findByRole("link", { name: first.label }))
		expect(await screen.findByRole("heading", { level: 2, name: first.label })).toBeInTheDocument()
		expect(screen.getByRole("link", { name: "Next" })).toHaveAttribute("href", `/app/admin/content/bannertimeline/${second.id}`)
		fireEvent.keyDown(document.body, { key: "j" })
		expect(await screen.findByRole("heading", { level: 2, name: second.label })).toBeInTheDocument()
		expect(screen.getByRole("link", { name: "Previous" })).toHaveAttribute("href", `/app/admin/content/bannertimeline/${first.id}`)
	})

	it("sorts by a column through the admin's own o parameter", async () => {
		routeFetch()
		renderAt("/app/admin/content/bannertimeline", <LibraryTable section="content" />)
		fireEvent.click(await screen.findByRole("button", { name: /Global start date/ }))
		const column = LIST_WINDOWS.columns.find((item) => item.name === "global_start_date")
		await waitFor(() => expect(screen.getByTestId("where")).toHaveTextContent(`?o=${column?.order_index}`))
	})

	it("saves an in-place cell with the record's version", async () => {
		const row = LIST_RANKS.rows[0]
		const record = { resource: "clubrank", id: row.id, version: "v1", fields: { income_amount: { type: "integer" } } }
		routeFetch({ [`GET clubrank/${row.id}`]: record, [`PATCH clubrank/${row.id}`]: { ...record, version: "v2" } })
		renderAt("/app/admin/content/clubrank", <LibraryTable section="content" />)
		const cell = await screen.findByRole("textbox", { name: `income_amount for row ${row.id}` })
		fireEvent.change(cell, { target: { value: "999" } })
		fireEvent.blur(cell)
		await waitFor(() => {
			const patch = fetchMock.mock.calls.find((call) => (call[1] as RequestInit | undefined)?.method === "PATCH")
			expect(patch).toBeTruthy()
			expect(JSON.parse((patch?.[1] as RequestInit).body as string)).toEqual({ version: "v1", fields: { income_amount: 999 } })
		})
	})
})

describe("ChangeList", () => {
	const changes = (CHANGES as unknown as ChangePage).results

	function renderList() {
		const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
		return render(
			<QueryClientProvider client={client}>
				<MemoryRouter>
					<ChangeList changes={changes} />
				</MemoryRouter>
			</QueryClientProvider>,
		)
	}

	it("says who changed what, from what to what", async () => {
		routeFetch()
		renderList()
		const entry = within(screen.getAllByRole("listitem")[0])
		expect(entry.getByText("Changed")).toBeInTheDocument()
		expect(entry.getByText("you", { exact: false })).toBeInTheDocument()
		// The field, its old value struck through, and its new one.
		expect(entry.getByText("Income amount")).toBeInTheDocument()
		expect(entry.getByText(String(changes[0].before.income_amount))).toHaveClass("admin-diff__value--was")
		expect(entry.getByText(String(changes[0].after.income_amount))).toBeInTheDocument()
		// Linked into its table's panel page once the schema says which.
		expect(await entry.findByRole("link", { name: changes[0].label })).toHaveAttribute(
			"href", `/app/admin/content/clubrank/${changes[0].object_id}`,
		)
	})

	it("Undo reverts the change", async () => {
		routeFetch({ [`POST changes/${changes[0].id}/revert`]: { record: {}, skipped: [] } })
		renderList()
		fireEvent.click(screen.getByRole("button", { name: "Undo" }))
		expect(await screen.findByText("Undone")).toBeInTheDocument()
	})

	it("says why a change can't be undone", () => {
		routeFetch()
		const blocked = { ...changes[0], id: 99, action: "delete", undo_blocked: "A delete cannot be undone." }
		const client = new QueryClient()
		render(
			<QueryClientProvider client={client}>
				<MemoryRouter>
					<ChangeList changes={[blocked]} />
				</MemoryRouter>
			</QueryClientProvider>,
		)
		expect(screen.queryByRole("button", { name: "Undo" })).toBeNull()
		expect(screen.getByText("A delete cannot be undone.")).toBeInTheDocument()
	})
})

describe("TodayPage", () => {
	it("offers the adds this account may make, and the latest changes", async () => {
		routeFetch()
		renderAt("/app/admin", <TodayPage />, "/app/admin")
		// The adds are one New menu.
		fireEvent.click(await screen.findByRole("button", { name: "New" }))
		expect(await screen.findByRole("link", { name: /Banner timeline/i })).toHaveAttribute("href", "/app/admin/content/bannertimeline/new")
		expect(await screen.findByText("Latest Changes")).toBeInTheDocument()
	})
})
