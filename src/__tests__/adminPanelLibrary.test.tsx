/**
 * The panel's pages and the Library's list (notes/admin-overhaul-plan.md): the
 * pages an account gets (from the API's list, or worked out from an older
 * API's sections), the tables grouped by job with their counts, the first
 * table opening when none is chosen, and the table's drawing (a picture
 * first, a status as a chip). The lists are real API answers
 * (fixtures/siteAdmin/), with the overhaul's keys added the way its API sends them.
 */
import { fireEvent, render, screen, within } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { adminPages } from "../components/admin/adminRoutes"
import { LibraryLayout } from "../components/admin/panel/LibraryLayout"
import { LibraryTable } from "../components/admin/panel/LibraryTable"
import type { Account } from "../types/account"
import LIST_WINDOWS from "./fixtures/siteAdmin/list_bannertimeline.json"
import SCHEMA from "./fixtures/siteAdmin/schema.json"

const fetchMock = vi.fn()
const answer = (status: number, body: unknown) => ({ ok: status < 400, status, json: async () => body }) as unknown as Response

/** The schema as the overhaul's API sends it: groups, and a count on each table. */
const GROUPED = {
	...SCHEMA,
	groups: [
		{ key: "banners", label: "Banners", resources: ["bannertimeline", "banneruma"] },
		{ key: "characters", label: "Characters", resources: ["uma"] },
		{ key: "site", label: "Site", resources: ["faqcategory"] },
	],
	resources: SCHEMA.resources.map((resource) => ({ ...resource, count: resource.name === "bannertimeline" ? 205 : 7 })),
}

/** The banner list with the overhaul's columns: a picture last, a status the API words. */
const WINDOWS = {
	...LIST_WINDOWS,
	columns: [...LIST_WINDOWS.columns, { name: "image_preview", label: "Preview", sortable: false, order_index: 99 }],
	rows: LIST_WINDOWS.rows.map((row, index) => ({ ...row, cells: [...row.cells, index === 0 ? { image: "https://img.test/a.png" } : null] })),
}

function routeFetch(schema: unknown) {
	fetchMock.mockImplementation(async (url: string) => {
		const path = new URL(url, "http://api.test").pathname.replace(/^.*\/site-admin\//, "")
		if (path === "schema") return answer(200, schema)
		if (path === "bannertimeline") return answer(200, WINDOWS)
		if (path === "attention") return answer(200, { checks: [] })
		return answer(404, { error: "Not found." })
	})
}

const Where = () => <output data-testid="where">{useLocation().pathname}</output>

function renderLibrary(path: string) {
	const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
	return render(
		<QueryClientProvider client={client}>
			<MemoryRouter initialEntries={[path]}>
				<Routes>
					<Route path="/app/admin/content" element={<LibraryLayout section="content" />}>
						<Route path=":resource" element={<LibraryTable section="content" />} />
					</Route>
				</Routes>
				<Where />
			</MemoryRouter>
		</QueryClientProvider>,
	)
}

const account = (site_admin: Account["site_admin"]) => ({ site_admin }) as Account

beforeEach(() => {
	fetchMock.mockReset()
	vi.stubGlobal("fetch", fetchMock)
	localStorage.clear()
})
afterEach(() => vi.unstubAllGlobals())

describe("the panel's pages", () => {
	it("are the API's own list when it sends one", () => {
		expect(adminPages(account({ on: true, sections: ["today", "content", "history"], pages: ["today", "library", "history"], unlock: "none" })))
			.toEqual(["today", "library", "history"])
	})

	it("are worked out from an older API's sections", () => {
		const pages = (sections: string[]) => adminPages(account({ on: true, sections, unlock: "none" } as Account["site_admin"]))
		expect(pages(["today", "content", "site", "history"])).toEqual(["today", "schedule", "library", "history"])
		// The site tables alone: a Library, and no schedule (the board draws content tables).
		expect(pages(["today", "site", "history"])).toEqual(["today", "library", "history"])
		expect(pages(["today", "history"])).toEqual(["today", "history"])
	})

	it("are none with Admin mode off", () => {
		expect(adminPages(account({ on: false, sections: [], unlock: "none" }))).toEqual([])
		expect(adminPages(null)).toEqual([])
	})
})

describe("the Library's list", () => {
	it("groups the tables by job, in the API's order, each with its row count", async () => {
		routeFetch(GROUPED)
		renderLibrary("/app/admin/content/bannertimeline")
		const rail = await screen.findByRole("navigation", { name: "Tables" })
		expect(within(rail).getAllByRole("heading").map((heading) => heading.textContent)).toEqual(["Banners", "Characters", "Site"])
		const windows = within(rail).getByRole("link", { name: /Banner timelines/ })
		expect(windows).toHaveAttribute("aria-current", "page")
		expect(windows).toHaveTextContent("205")
		// A site table sits in the same list, at its own section's address.
		expect(within(rail).getByRole("link", { name: /FAQ categories/ })).toHaveAttribute("href", "/app/admin/site/faqcategory")
	})

	it("falls back to one group per section for an API with no groups", async () => {
		routeFetch(SCHEMA)
		renderLibrary("/app/admin/content/bannertimeline")
		const rail = await screen.findByRole("navigation", { name: "Tables" })
		expect(within(rail).getAllByRole("heading").map((heading) => heading.textContent)).toEqual(["Content", "Site"])
	})

	it("opens the first table when none is chosen, so the page is never a list alone", async () => {
		routeFetch(GROUPED)
		renderLibrary("/app/admin/content")
		expect(await screen.findByRole("heading", { level: 2, name: "Banner timelines" })).toBeInTheDocument()
		expect(screen.getByTestId("where")).toHaveTextContent("/app/admin/content/bannertimeline")
	})

	it("finds a table by name", async () => {
		routeFetch(GROUPED)
		renderLibrary("/app/admin/content/bannertimeline")
		const rail = await screen.findByRole("navigation", { name: "Tables" })
		fireEvent.change(within(rail).getByRole("searchbox"), { target: { value: "faq" } })
		expect(within(rail).getAllByRole("link").map((link) => link.textContent)).toEqual(["FAQ categories7"])
		fireEvent.change(within(rail).getByRole("searchbox"), { target: { value: "zzz" } })
		expect(within(rail).getByText("No table by that name")).toBeInTheDocument()
	})
})

describe("the table's drawing", () => {
	it("draws a picture column first and leaves the sort by its own index", async () => {
		routeFetch(GROUPED)
		renderLibrary("/app/admin/content/bannertimeline")
		const headers = (await screen.findAllByRole("columnheader")).map((header) => header.textContent)
		// The tick column, then the picture, then the API's order.
		expect(headers.slice(0, 3)).toEqual(["", "Preview", LIST_WINDOWS.columns[0].label])
		const first = LIST_WINDOWS.rows[0]
		// The row's link is still its name, in the first column that is not a picture.
		expect(screen.getByRole("link", { name: first.label })).toHaveAttribute("href", `/app/admin/content/bannertimeline/${first.id}`)
	})

	it("hides the columns an editor unticks, remembers them, and never offers to hide the name", async () => {
		routeFetch(GROUPED)
		const first = renderLibrary("/app/admin/content/bannertimeline")
		const second = LIST_WINDOWS.columns[1].label
		expect(await screen.findByRole("columnheader", { name: second })).toBeInTheDocument()
		fireEvent.click(screen.getByRole("button", { name: "Columns" }))
		const list = screen.getByRole("group", { name: "Columns shown" })
		// The name is the row's link: it is not on the list.
		expect(within(list).queryByRole("checkbox", { name: LIST_WINDOWS.columns[0].label })).toBeNull()
		fireEvent.click(within(list).getByRole("checkbox", { name: second }))
		expect(screen.queryByRole("columnheader", { name: second })).toBeNull()
		expect(screen.getByRole("link", { name: LIST_WINDOWS.rows[0].label })).toBeInTheDocument()
		// The same table, opened again on this device.
		first.unmount()
		renderLibrary("/app/admin/content/bannertimeline")
		await screen.findByRole("link", { name: LIST_WINDOWS.rows[0].label })
		expect(screen.queryByRole("columnheader", { name: second })).toBeNull()
	})

	it("offers no grid for a table that is not pictures", async () => {
		routeFetch(GROUPED)
		renderLibrary("/app/admin/content/bannertimeline")
		await screen.findAllByRole("columnheader")
		expect(screen.queryByRole("group", { name: "View" })).toBeNull()
	})
})
