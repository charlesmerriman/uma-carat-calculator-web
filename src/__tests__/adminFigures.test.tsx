/**
 * The Admin overhaul's PR 7 (notes/admin-overhaul-plan.md): figures on the
 * page, and the bar's own Publish.
 *
 * Figures are a switch in the admin bar, off by default and remembered. Off,
 * nothing is asked for. On, a pill says how many accounts planned each banner
 * the page draws (the Django admin list's own Planned by column, asked for
 * those ids), and a dot marks each record a needs-attention check names.
 * Both are the admin's own elements on <body>, never markup in the page.
 */
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { MemoryRouter } from "react-router-dom"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { AdminBar } from "../components/admin/AdminBar"
import { FiguresLayer } from "../components/admin/FiguresLayer"
import { resetAdminFiguresForTests, useAdminFigures } from "../components/admin/adminFigures"
import { closeAdminEditor, useAdminSelection } from "../components/admin/adminSelection"
import { EMPTY_DRAFT } from "../components/admin/form/draft"
import { clearAdminFlags, resetAdminModeStoreForTests, setAdminMode, setAdminView } from "../services/adminModeStore"
import { addToTray, bindTray, currentTray, resetTrayForTests } from "../services/adminTray"
import SCHEMA from "./fixtures/siteAdmin/schema.json"

const fetchMock = vi.fn()
const answer = (status: number, body: unknown) => ({ ok: status < 400, status, json: async () => body }) as unknown as Response

/** The Django admin's uma banner list, cut to two columns: the route answers every row it holds, whatever was asked. */
const UMA_BANNERS = {
	resource: "banneruma",
	columns: [{ name: "name", label: "Name", sortable: true, order_index: 0 }, { name: "planned_by", label: "Planned by", sortable: false, order_index: 4 }],
	rows: [{ id: 7, label: "Daiichi Ruby", cells: ["Daiichi Ruby", "214 users"] }, { id: 8, label: "Not on the page", cells: ["Not on the page", "3 users"] }],
	count: 2, total: 2, page: 1, pages: 1, search: true, query: "", filters: [], editable: [],
}
const ATTENTION = {
	built_at: "",
	checks: [{
		key: "window-no-picture", kind: "records", resource: "bannertimeline", title: "Banner windows with no picture", issue: "No picture",
		count: 1, can_dismiss: true, items: [{ id: 5, label: "Daiichi Ruby" }],
	}],
}

let batch: () => Response = () => answer(200, { batch: "abc", results: [] })

function routes() {
	fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
		const path = new URL(url, "http://api.test").pathname.replace(/^.*\/site-admin\//, "")
		const method = init?.method ?? "GET"
		if (path === "schema") return answer(200, SCHEMA)
		if (path === "attention") return answer(200, ATTENTION)
		if (path === "banneruma" && method === "GET") return answer(200, UMA_BANNERS)
		if (path === "batch" && method === "POST") return batch()
		return answer(404, { error: "Not found." })
	})
}

const gets = (pattern: RegExp) => fetchMock.mock.calls.filter(([url, init]) => ((init as RequestInit | undefined)?.method ?? "GET") === "GET" && pattern.test(String(url)))

/** What AdminChrome does: the layer is mounted only while the switch is on. */
const Chrome = () => (useAdminFigures() ? <FiguresLayer /> : null)

function Selected() {
	const selection = useAdminSelection()
	return <output data-testid="selected">{selection?.kind === "record" ? `${selection.resource}:${selection.id}` : "none"}</output>
}

/** A page with one banner window and its uma banner, marked as useAdminTarget marks them. */
const Page = () => (
	<main>
		<article data-admin="bannertimeline:5">
			<section data-admin="banneruma:7">Featured</section>
		</article>
	</main>
)

function renderPage() {
	const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
	return render(
		<QueryClientProvider client={client}>
			<MemoryRouter initialEntries={["/app/timeline"]}>
				<Page />
				<AdminBar />
				<Chrome />
				<Selected />
			</MemoryRouter>
		</QueryClientProvider>,
	)
}

beforeEach(() => {
	fetchMock.mockReset()
	vi.stubGlobal("fetch", fetchMock)
	// jsdom lays nothing out: every element gets one box on screen, and the screen is a computer's.
	vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({ top: 200, left: 100, right: 500, bottom: 400, width: 400, height: 200, x: 100, y: 200, toJSON: () => ({}) })
	vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener: () => {}, removeEventListener: () => {} }))
	localStorage.clear()
	resetAdminModeStoreForTests()
	resetAdminFiguresForTests()
	resetTrayForTests()
	clearAdminFlags()
	batch = () => answer(200, { batch: "abc", results: [] })
	routes()
	act(() => {
		setAdminMode(true)
		setAdminView(true)
	})
})
afterEach(() => {
	act(() => void closeAdminEditor(true))
	vi.restoreAllMocks()
	vi.unstubAllGlobals()
})

describe("figures on the page", () => {
	it("asks for nothing until the switch is on, then counts the banners the page draws", async () => {
		renderPage()
		const figures = await screen.findByRole("button", { name: "Figures" })
		expect(figures).toHaveAttribute("aria-pressed", "false")
		expect(gets(/site-admin\/banneruma/)).toHaveLength(0)
		fireEvent.click(figures)
		expect(figures).toHaveAttribute("aria-pressed", "true")
		expect(await screen.findByText("Planned by 214")).toBeInTheDocument()
		// Only the banner on the page was asked for, and only it is labelled.
		expect(String(gets(/site-admin\/banneruma/)[0][0])).toMatch(/banneruma\?id__in=7$/)
		expect(screen.queryByText("Planned by 3")).toBeNull()
		// The figures are the admin's own: nothing was added inside the page.
		expect(screen.getByRole("main").querySelector(".admin-figure-pill, .admin-figure-dot")).toBeNull()
	})

	it("marks a record a check names, and the dot opens it", async () => {
		renderPage()
		fireEvent.click(await screen.findByRole("button", { name: "Figures" }))
		const dot = await screen.findByRole("button", { name: "Needs attention: Banner windows with no picture" })
		fireEvent.click(dot)
		expect(screen.getByTestId("selected")).toHaveTextContent("bannertimeline:5")
	})

	it("remembers the switch on the device", async () => {
		const first = renderPage()
		fireEvent.click(await screen.findByRole("button", { name: "Figures" }))
		first.unmount()
		resetAdminFiguresForTests()
		renderPage()
		expect(await screen.findByRole("button", { name: "Figures" })).toHaveAttribute("aria-pressed", "true")
	})
})

describe("the bar's On this page", () => {
	it("counts each kind of record the page draws, and a row opens the first of its kind", async () => {
		renderPage()
		// One banner window and one uma banner are on the page.
		const item = await screen.findByRole("button", { name: /^On this page\s*2/ })
		fireEvent.click(item)
		const list = screen.getByRole("group", { name: "On this page" })
		const rows = [...list.querySelectorAll("button")].map((row) => row.textContent)
		expect(rows).toEqual(["Banner timeline1", "Uma banner1"])
		fireEvent.click(screen.getByRole("button", { name: /^Uma banner/ }))
		expect(screen.getByTestId("selected")).toHaveTextContent("banneruma:7")
		// The list closes behind the pick.
		expect(screen.queryByRole("group", { name: "On this page" })).toBeNull()
	})
})

describe("the bar's Publish", () => {
	const edit = (id: number, name: string) => ({ resource: "bannertimeline", id, label: name, body: { version: "v", fields: { name } }, draft: EMPTY_DRAFT, pictures: {}, previews: [] })

	it("shows while edits wait and sends them as one batch", async () => {
		act(() => {
			bindTray("fixture_admin")
			addToTray(edit(1, "First"))
			addToTray(edit(2, "Second"))
		})
		renderPage()
		fireEvent.click(await screen.findByRole("button", { name: "Publish" }))
		await waitFor(() => expect(currentTray()).toEqual([]))
		const [, init] = fetchMock.mock.calls.find(([url, call]) => (call as RequestInit | undefined)?.method === "POST" && String(url).endsWith("/site-admin/batch")) as [string, RequestInit]
		expect(JSON.parse(init.body as string).writes).toHaveLength(2)
		// Nothing waits, so the button is gone.
		expect(screen.queryByRole("button", { name: "Publish" })).toBeNull()
	})

	it("opens the Changes list with the reason when nothing was published", async () => {
		batch = () => answer(409, { error: "Someone changed this since you opened it.", index: 0 })
		act(() => {
			bindTray("fixture_admin")
			addToTray(edit(1, "First"))
		})
		renderPage()
		fireEvent.click(await screen.findByRole("button", { name: "Publish" }))
		expect(await screen.findByText("Nothing was published: one record changed since you set its edit aside.")).toBeInTheDocument()
		expect(screen.getByText("Changed since you opened it")).toBeInTheDocument()
		expect(currentTray()).toHaveLength(1)
	})
})
