/**
 * Admin view on the Timeline (notes/admin-mode-plan.md, PR 5): the records it
 * marks, the editor card a click opens (and its step from a window into one of
 * its banners), the calculator's catalogue refreshed after a save, the
 * window's tools, and Confirm dates sending every filled row as ONE batch.
 * Records are real API answers (fixtures/siteAdmin/).
 */
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { MemoryRouter } from "react-router-dom"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { AdminBar } from "../components/admin/AdminBar"
import { EditorCard } from "../components/admin/EditorCard"
import { closeAdminEditor, openAdminEditor, openAdminTool } from "../components/admin/adminSelection"
import { useAdminTools } from "../components/admin/adminTools"
import { LegendRaceNote } from "../components/timeline/LegendRaceNote"
import { clearAdminFlags, resetAdminModeStoreForTests, setAdminMode, setAdminView } from "../services/adminModeStore"
import { registerCatalogueRefresh } from "../services/catalogueRefresh"
import BANNER from "./fixtures/siteAdmin/record_bannertimeline.json"
import FAQ from "./fixtures/siteAdmin/record_faqcategory.json"
import LIST_WINDOWS from "./fixtures/siteAdmin/list_bannertimeline.json"
import SCHEMA from "./fixtures/siteAdmin/schema.json"

const fetchMock = vi.fn()
const answer = (status: number, body: unknown) => ({ ok: status < 400, status, json: async () => body }) as unknown as Response
const firstBanner = BANNER.rows.uma_banners[0]

function routeFetch(extra: Record<string, unknown> = {}) {
	fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
		const path = new URL(url, "http://api.test").pathname.replace(/^.*\/site-admin\//, "")
		const key = `${init?.method ?? "GET"} ${path}`
		if (key in extra) return answer(200, extra[key])
		if (path === "schema") return answer(200, SCHEMA)
		if (path === `bannertimeline/${BANNER.id}`) return answer(200, BANNER)
		if (path === `banneruma/${firstBanner.id}`) return answer(200, { ...FAQ, resource: "banneruma", id: firstBanner.id, label: firstBanner.label })
		if (path === "bannertimeline") return answer(200, LIST_WINDOWS)
		return answer(404, { error: "Not found." })
	})
}

function renderWithClient(node: React.ReactNode) {
	const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
	return render(
		<QueryClientProvider client={client}>
			<MemoryRouter>{node}</MemoryRouter>
		</QueryClientProvider>,
	)
}

beforeEach(() => {
	fetchMock.mockReset()
	vi.stubGlobal("fetch", fetchMock)
	localStorage.clear()
	resetAdminModeStoreForTests()
	clearAdminFlags()
})
afterEach(() => {
	act(() => void closeAdminEditor(true))
	vi.unstubAllGlobals()
})

describe("Timeline targets", () => {
	const release = { id: 41, name: "Batch 4", umas: [], start_date: "2026-12-01T00:00:00Z" } as never

	it("mark nothing while Admin view is off", () => {
		renderWithClient(<LegendRaceNote release={release} windowStartDate="2026-12-01T00:00:00Z" now={new Date("2026-11-01")} />)
		expect(screen.getByRole("link")).not.toHaveAttribute("data-admin")
	})

	it("mark the record with Admin view on", () => {
		act(() => {
			setAdminMode(true)
			setAdminView(true)
		})
		renderWithClient(<LegendRaceNote release={release} windowStartDate="2026-12-01T00:00:00Z" now={new Date("2026-11-01")} />)
		expect(screen.getByRole("link")).toHaveAttribute("data-admin", "dailylegendracerelease:41")
	})
})

describe("EditorCard", () => {
	it("opens a window, steps into one of its banners, and comes back", async () => {
		routeFetch()
		renderWithClient(<EditorCard />)
		act(() => openAdminEditor("bannertimeline", String(BANNER.id)))
		expect(await screen.findByText(BANNER.label)).toBeInTheDocument()
		// A window's banners are their own tab of the editor, named by the inline's label.
		expect(screen.getByRole("tab", { name: "Details" })).toHaveAttribute("aria-selected", "true")
		fireEvent.click(screen.getByRole("tab", { name: /^Uma banners/ }))
		fireEvent.click(screen.getByRole("button", { name: `Open ${firstBanner.label}` }))
		expect(await screen.findByRole("button", { name: "Back" })).toBeInTheDocument()
		await waitFor(() => expect(fetchMock.mock.calls.some(([url]) => String(url).endsWith(`/site-admin/banneruma/${firstBanner.id}`))).toBe(true))
		fireEvent.click(screen.getByRole("button", { name: "Back" }))
		expect(await screen.findByText(BANNER.label)).toBeInTheDocument()
	})

	it("refreshes the calculator's catalogue after a save", async () => {
		const refresh = vi.fn(async () => {})
		const unregister = registerCatalogueRefresh(refresh)
		routeFetch({ [`PATCH bannertimeline/${BANNER.id}`]: { ...BANNER, version: "v2" } })
		renderWithClient(<EditorCard />)
		act(() => openAdminEditor("bannertimeline", String(BANNER.id)))
		fireEvent.change(await screen.findByLabelText(/^Name/), { target: { value: "Renamed" } })
		fireEvent.click(screen.getByRole("button", { name: "Save" }))
		await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1))
		unregister()
	})
})

describe("Confirm dates", () => {
	it("sends every filled row as one batch, with each row's version", async () => {
		const first = LIST_WINDOWS.rows[0]
		routeFetch({
			[`GET bannertimeline/${first.id}`]: { ...BANNER, id: first.id, version: "vfirst" },
			"POST batch": { batch: "b1", results: [{}] },
		})
		renderWithClient(<EditorCard />)
		act(() => openAdminTool("confirm-dates"))
		const starts = await screen.findAllByLabelText("Global start (UTC)")
		fireEvent.change(starts[0], { target: { value: "2026-12-10T22:00" } })
		fireEvent.click(screen.getByRole("button", { name: /^Save/ }))
		expect(await screen.findByText("Confirmed 1 window.")).toBeInTheDocument()
		const batch = fetchMock.mock.calls.find(([url, init]) => String(url).endsWith("/site-admin/batch") && (init as RequestInit).method === "POST")
		expect(JSON.parse((batch?.[1] as RequestInit).body as string)).toEqual({
			writes: [{
				op: "update", resource: "bannertimeline", id: first.id,
				body: { version: "vfirst", fields: { global_start_date: "2026-12-10T22:00:00Z" } },
			}],
		})
	})
})

describe("the admin bar's tools", () => {
	const ToolOwner = () => {
		useAdminTools("test", TOOLS)
		return null
	}
	const TOOLS = [
		{ id: "a", label: "Add a banner window", adds: "bannertimeline", run: () => {} },
		{ id: "b", label: "Add a user", adds: "customuser", run: () => {} },
		{ id: "c", label: "Confirm global dates", run: () => {} },
	]

	it("sorts a page's tools into Add and Tools, hiding an add this account may not make", async () => {
		act(() => {
			setAdminMode(true)
			setAdminView(true)
		})
		routeFetch()
		renderWithClient(<><ToolOwner /><AdminBar /></>)
		// A tool that names the table it adds to is an add; the rest are tools.
		fireEvent.click(await screen.findByRole("button", { name: "Add" }))
		const add = screen.getByRole("button", { name: "Add a banner window" })
		// Under the Add heading it reads without the verb; its name keeps it.
		expect(add).toHaveTextContent("Banner window")
		expect(screen.queryByRole("button", { name: "Add a user" })).toBeNull()
		expect(screen.queryByRole("button", { name: "Confirm global dates" })).toBeNull()
		// One list at a time: opening Tools closes Add.
		fireEvent.click(screen.getByRole("button", { name: "Tools" }))
		expect(screen.getByRole("button", { name: "Confirm global dates" })).toBeInTheDocument()
		expect(screen.queryByRole("button", { name: "Add a banner window" })).toBeNull()
	})

	it("runs a tool and closes its list", async () => {
		act(() => {
			setAdminMode(true)
			setAdminView(true)
		})
		routeFetch()
		const ran = vi.fn()
		const Owner = () => {
			useAdminTools("run", RUN_TOOLS)
			return null
		}
		const RUN_TOOLS = [{ id: "c", label: "Confirm global dates", run: ran }]
		renderWithClient(<><Owner /><AdminBar /></>)
		fireEvent.click(await screen.findByRole("button", { name: "Tools" }))
		fireEvent.click(screen.getByRole("button", { name: "Confirm global dates" }))
		expect(ran).toHaveBeenCalledTimes(1)
		expect(screen.queryByRole("button", { name: "Confirm global dates" })).toBeNull()
	})

	it("closes an open list on Escape, and keeps that Escape from the editor", async () => {
		act(() => {
			setAdminMode(true)
			setAdminView(true)
		})
		routeFetch()
		const onDocument = vi.fn()
		document.addEventListener("keydown", onDocument)
		renderWithClient(<><ToolOwner /><AdminBar /></>)
		fireEvent.click(await screen.findByRole("button", { name: "Tools" }))
		fireEvent.keyDown(document.body, { key: "Escape" })
		expect(screen.queryByRole("button", { name: "Confirm global dates" })).toBeNull()
		expect(onDocument).not.toHaveBeenCalled()
		document.removeEventListener("keydown", onDocument)
	})
})
