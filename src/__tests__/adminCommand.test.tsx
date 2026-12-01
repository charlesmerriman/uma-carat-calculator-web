/**
 * Admin mode PR 12 (notes/admin-mode-plan.md, extras e and h): the command bar
 * (Ctrl+K, which the site search also listens for), editing many rows at once
 * with its preview, the batch's one Undo in History and on Ctrl+Z, and
 * Shift-click picks on a page. Every answer is a real one
 * (fixtures/siteAdmin/, dumped from the engine).
 */
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { AdminLayer } from "../components/admin/AdminLayer"
import { CommandBar } from "../components/admin/CommandBar"
import { clearPicks, useAdminPicks } from "../components/admin/adminPicks"
import { closeAdminEditor, useAdminSelection } from "../components/admin/adminSelection"
import { ChangeList } from "../components/admin/panel/ChangeList"
import { LibraryTable } from "../components/admin/panel/LibraryTable"
import { useSiteSearch } from "../hooks/useSiteSearch"
import { clearAdminFlags, resetAdminModeStoreForTests, setAdminMode, setAdminView } from "../services/adminModeStore"
import { undoLastWrite } from "../services/siteAdminQueries"
import type { ChangeEntry } from "../types/siteAdmin"
import CHANGES_BATCH from "./fixtures/siteAdmin/changes_batch.json"
import LIST_WINDOWS from "./fixtures/siteAdmin/list_bannertimeline.json"
import PREVIEW from "./fixtures/siteAdmin/set_field_preview.json"
import APPLIED from "./fixtures/siteAdmin/set_field_applied.json"
import REVERTED from "./fixtures/siteAdmin/revert_batch.json"
import SCHEMA from "./fixtures/siteAdmin/schema.json"
import SEARCH from "./fixtures/siteAdmin/search_kitasan.json"

const fetchMock = vi.fn()
const answer = (status: number, body: unknown) => ({ ok: status < 400, status, json: async () => body }) as unknown as Response

function routes() {
	fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
		const parsed = new URL(url, "http://api.test")
		const path = parsed.pathname.replace(/^.*\/site-admin\//, "")
		const method = init?.method ?? "GET"
		if (path === "schema") return answer(200, SCHEMA)
		if (path === "search") return answer(200, SEARCH)
		if (path === "bannertimeline" && method === "GET") return answer(200, LIST_WINDOWS)
		if (path === "attention") return answer(200, { checks: [], built_at: "" })
		if (path.endsWith("/actions/set-field")) {
			const body = JSON.parse(init?.body as string)
			return answer(200, body.preview ? PREVIEW : APPLIED)
		}
		if (/^changes\/batch\/.+\/revert$/.test(path)) return answer(200, REVERTED)
		return answer(404, { error: "Not found." })
	})
}

const calls = (method: string, pattern: RegExp) =>
	fetchMock.mock.calls.filter(([url, init]) => ((init as RequestInit | undefined)?.method ?? "GET") === method && pattern.test(String(url)))

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
/** An option by its label and its table, since a window and its banner can share a name. */
const optionName = (label: string, table: string) => new RegExp(`^${escape(label)}\\s*${escape(table)}$`)

const Where = () => <output data-testid="where">{useLocation().pathname}</output>

function Selected() {
	const selection = useAdminSelection()
	return <output data-testid="selected">{selection?.kind === "record" ? `${selection.resource}:${selection.id}` : "none"}</output>
}

function SiteSearchState() {
	const { open } = useSiteSearch()
	return <output data-testid="site-search">{open ? "open" : "closed"}</output>
}

function renderIn(element: React.ReactNode, path = "/app", route = "*") {
	const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
	render(
		<QueryClientProvider client={client}>
			<MemoryRouter initialEntries={[path]}>
				<Routes>
					<Route path={route} element={<>{element}<Where /><Selected /></>} />
				</Routes>
			</MemoryRouter>
		</QueryClientProvider>,
	)
	return client
}

beforeEach(() => {
	fetchMock.mockReset()
	vi.stubGlobal("fetch", fetchMock)
	localStorage.clear()
	resetAdminModeStoreForTests()
	clearAdminFlags()
	clearPicks()
	routes()
})
afterEach(() => {
	act(() => void closeAdminEditor(true))
	vi.unstubAllGlobals()
})

describe("the command bar", () => {
	it("takes Ctrl+K from the site search while Admin mode is on, and opens a record's editor", async () => {
		act(() => {
			setAdminMode(true)
			setAdminView(true)
		})
		renderIn(<><CommandBar /><SiteSearchState /></>)
		fireEvent.keyDown(document.body, { key: "k", ctrlKey: true })
		expect(screen.getByTestId("site-search")).toHaveTextContent("closed")
		const box = screen.getByRole("combobox", { name: "Find a record or a tool" })
		fireEvent.change(box, { target: { value: "kitasan" } })
		const [first] = SEARCH.groups[0].results
		expect(await screen.findByRole("option", { name: optionName(first.label, SEARCH.groups[0].label) })).toBeInTheDocument()
		fireEvent.keyDown(box, { key: "Enter" })
		expect(screen.getByTestId("selected")).toHaveTextContent(`${SEARCH.groups[0].resource}:${first.id}`)
		expect(screen.queryByRole("dialog", { name: "Command bar" })).toBeNull()
	})

	it("opens the record's panel page when Admin view is off", async () => {
		act(() => setAdminMode(true))
		renderIn(<CommandBar />)
		fireEvent.keyDown(document.body, { key: "k", metaKey: true })
		fireEvent.change(screen.getByRole("combobox"), { target: { value: "kitasan" } })
		const second = SEARCH.groups[0].results[1]
		fireEvent.click(await screen.findByRole("option", { name: optionName(second.label, SEARCH.groups[0].label) }))
		expect(screen.getByTestId("where")).toHaveTextContent(`/app/admin/${SEARCH.groups[0].section}/${SEARCH.groups[0].resource}/${second.id}`)
	})
})

describe("editing many rows in the Library", () => {
	it("ticks rows, previews the change, applies it as one batch, and Ctrl+Z undoes it as one", async () => {
		const client = renderIn(<LibraryTable section="content" />, "/app/admin/content/bannertimeline", "/app/admin/content/:resource")
		const [first, second] = LIST_WINDOWS.rows
		fireEvent.click(await screen.findByRole("checkbox", { name: `Tick ${first.label}` }))
		fireEvent.click(screen.getByRole("checkbox", { name: `Tick ${second.label}` }))
		const bar = screen.getByRole("region", { name: "Edit many" })
		expect(within(bar).getByText("2 selected")).toBeInTheDocument()
		fireEvent.change(within(bar).getByRole("combobox", { name: "Value" }), { target: { value: "rerun" } })
		fireEvent.click(within(bar).getByRole("button", { name: "Preview" }))
		expect(await within(bar).findByText(`Changes ${PREVIEW.changing} of ${PREVIEW.rows}`)).toBeInTheDocument()
		const [, previewInit] = calls("POST", /actions\/set-field$/)[0] as [string, RequestInit]
		expect(JSON.parse(previewInit.body as string)).toEqual({ ids: [first.id, second.id], field: "banner_category", value: "rerun", preview: true })
		fireEvent.click(within(bar).getByRole("button", { name: "Apply" }))
		await waitFor(() => expect(calls("POST", /actions\/set-field$/)).toHaveLength(2))
		// The ticks are cleared once it is done.
		await waitFor(() => expect(screen.queryByRole("region", { name: "Edit many" })).toBeNull())
		expect(await undoLastWrite(client)).toMatchObject({ ok: true })
		expect(calls("POST", new RegExp(`changes/batch/${APPLIED.batch}/revert$`))).toHaveLength(1)
	})
})

describe("History", () => {
	it("shows a batch as one entry with one Undo", async () => {
		renderIn(<ChangeList changes={CHANGES_BATCH.results as unknown as ChangeEntry[]} />)
		const header = screen.getByText("3 changes made together").parentElement as HTMLElement
		const group = header.closest("li") as HTMLElement
		// Its rows offer no Undo of their own: the batch goes back as one or not at all.
		expect(within(group).getAllByRole("button", { name: /Undo/ })).toHaveLength(1)
		fireEvent.click(within(header).getByRole("button", { name: "Undo all" }))
		await waitFor(() => expect(calls("POST", new RegExp(`changes/batch/${CHANGES_BATCH.results[0].batch}/revert$`))).toHaveLength(1))
		expect(await within(header).findByText("Undone")).toBeInTheDocument()
	})
})

describe("Shift-click picks on a page", () => {
	function Picks() {
		const picks = useAdminPicks()
		return <output data-testid="picks">{`${picks.resource}:${picks.ids.join(",")}`}</output>
	}

	it("picks and unpicks tiles of one kind, marks them, and starts again on another kind", () => {
		render(
			<>
				<AdminLayer />
				<a href="#a" data-hover-card="uma:198">Kitasan Black</a>
				<a href="#b" data-hover-card="uma:30">Satono Diamond</a>
				<div data-admin="bannertimeline:7">A window</div>
				<Picks />
				<Selected />
			</>,
		)
		fireEvent.click(screen.getByText("Kitasan Black"), { shiftKey: true })
		fireEvent.click(screen.getByText("Satono Diamond"), { shiftKey: true })
		expect(screen.getByTestId("picks")).toHaveTextContent("uma:198,30")
		expect(screen.getByText("Kitasan Black")).toHaveAttribute("data-admin-picked")
		// A pick never opens the editor.
		expect(screen.getByTestId("selected")).toHaveTextContent("none")
		fireEvent.click(screen.getByText("Kitasan Black"), { shiftKey: true })
		expect(screen.getByTestId("picks")).toHaveTextContent("uma:30")
		expect(screen.getByText("Kitasan Black")).not.toHaveAttribute("data-admin-picked")
		fireEvent.click(screen.getByText("A window"), { shiftKey: true })
		expect(screen.getByTestId("picks")).toHaveTextContent("bannertimeline:7")
		expect(screen.getByText("Satono Diamond")).not.toHaveAttribute("data-admin-picked")
	})
})
