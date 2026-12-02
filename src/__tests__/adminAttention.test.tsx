/**
 * What needs attention (notes/admin-mode-plan.md, PR 10): Today's list, each
 * check linking to the Library by its key, the game files' missing cards
 * opening a prefilled add, "Show dismissed" with its Undo, the bot's next
 * posts, a record's own issues with "Mark as fine" (which Ctrl+Z refuses to
 * reach past), the Library's chip, and the bar's "Needs attention". Every
 * answer is a real one (fixtures/siteAdmin/, dumped from the engine).
 */
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { OnThisPage } from "../components/admin/OnThisPage"
import { usePageAttention } from "../components/admin/pageAttention"
import { closeAdminEditor, useAdminSelection } from "../components/admin/adminSelection"
import { RecordAttention } from "../components/admin/form/RecordAttention"
import { LibraryTable } from "../components/admin/panel/LibraryTable"
import { TodayPage } from "../components/admin/panel/TodayPage"
import { clearAdminFlags } from "../services/adminModeStore"
import { undoLastWrite } from "../services/siteAdminQueries"
import type { AttentionAnswer, AttentionMissingCheck, AttentionRecordsCheck } from "../types/siteAdmin"
import { formatDate, formatTime } from "../utils/dateFormat"
import ATTENTION_JSON from "./fixtures/siteAdmin/attention.json"
import BOT from "./fixtures/siteAdmin/bot_preview.json"
import CHANGES from "./fixtures/siteAdmin/changes.json"
import DISMISSED from "./fixtures/siteAdmin/attention_dismissed.json"
import LIST_ATTENTION from "./fixtures/siteAdmin/list_bannertimeline_attention.json"
import SCHEMA from "./fixtures/siteAdmin/schema.json"

const ATTENTION = ATTENTION_JSON as unknown as AttentionAnswer
const windows = ATTENTION.checks.find((check) => check.key === "window-no-picture") as AttentionRecordsCheck
const missing = ATTENTION.checks.find((check) => check.key === "uma-missing") as AttentionMissingCheck

const fetchMock = vi.fn()
const answer = (status: number, body: unknown) => ({ ok: status < 400, status, json: async () => body }) as unknown as Response

function routes(extra: Record<string, unknown> = {}) {
	fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
		const parsed = new URL(url, "http://api.test")
		const path = parsed.pathname.replace(/^.*\/site-admin\//, "")
		const key = `${init?.method ?? "GET"} ${path}${parsed.search}`
		if (key in extra) return answer(200, extra[key])
		if (key === "GET schema") return answer(200, SCHEMA)
		if (key === "GET attention") return answer(200, ATTENTION)
		if (key === "GET attention?dismissed=1") return answer(200, DISMISSED)
		if (key === "GET bot-preview") return answer(200, BOT)
		if (key === "GET changes") return answer(200, CHANGES)
		if (key.startsWith("POST attention/")) return answer(201, { dismissed: true })
		if (key.startsWith("DELETE attention/")) return answer(204, {})
		return answer(404, { error: "Not found." })
	})
}

const calls = (method: string, path: string) =>
	fetchMock.mock.calls.filter(([url, init]) => ((init as RequestInit | undefined)?.method ?? "GET") === method && String(url).includes(path))

const Where = () => {
	const location = useLocation()
	return <output data-testid="where">{location.pathname + location.search}</output>
}

function renderIn(element: React.ReactNode, path = "/app/admin", route = "/app/admin") {
	const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
	render(
		<QueryClientProvider client={client}>
			<MemoryRouter initialEntries={[path]}>
				<Routes>
					<Route path={route} element={<>{element}<Where /></>} />
				</Routes>
			</MemoryRouter>
		</QueryClientProvider>,
	)
	return client
}

beforeEach(() => {
	fetchMock.mockReset()
	vi.stubGlobal("fetch", fetchMock)
	clearAdminFlags()
	routes()
})
afterEach(() => {
	act(() => void closeAdminEditor(true))
	vi.unstubAllGlobals()
})

describe("Today's needs-attention list", () => {
	it("links each check to the Library by its key, and hides the empty ones", async () => {
		renderIn(<TodayPage />)
		const list = await screen.findByRole("region", { name: "Needs attention" })
		const link = within(list).getByRole("link", { name: windows.title })
		expect(link).toHaveAttribute("href", `/app/admin/content/bannertimeline?attention=window-no-picture`)
		expect(within(list).queryByText("Support cards in the game files but not on the site")).toBeNull()
	})

	it("offers each missing card a prefilled Add, and the unlinked row as a hint", async () => {
		renderIn(<TodayPage />)
		const list = await screen.findByRole("region", { name: "Needs attention" })
		const [first] = missing.items
		const row = within(list).getByText(first.name).closest("li") as HTMLElement
		const add = within(row).getByRole("link", { name: "Add" })
		const query = new URLSearchParams(add.getAttribute("href")?.split("?")[1])
		expect(add.getAttribute("href")).toMatch(/^\/app\/admin\/content\/uma\/new\?/)
		expect(Object.fromEntries(query)).toEqual({ game_id: String(first.game_id), name: first.name })
		expect(within(row).getByRole("link", { name: `or give ${first.existing?.label} this game id` }))
			.toHaveAttribute("href", `/app/admin/content/uma/${first.existing?.id}`)
	})

	it("shows the rows marked fine, who marked them, and takes one back", async () => {
		renderIn(<TodayPage />)
		fireEvent.click(await screen.findByRole("button", { name: "Show dismissed" }))
		const [row] = DISMISSED.dismissed
		const marked = (await screen.findByText(row.label)).closest("li") as HTMLElement
		expect(within(marked).getByText(`${row.by}, ${formatDate(row.at)}`)).toBeInTheDocument()
		fireEvent.click(within(marked).getByRole("button", { name: "Undo" }))
		await waitFor(() => expect(calls("DELETE", `/attention/${row.check}/${row.object_id}`)).toHaveLength(1))
	})

	it("lists the bot's next posts", async () => {
		renderIn(<TodayPage />)
		const [moment] = BOT.moments
		const section = await screen.findByRole("region", { name: "The Discord bot, next 14 days" })
		expect(await within(section).findByText(`${formatDate(moment.at)} ${formatTime(moment.at)}`)).toBeInTheDocument()
		expect(within(section).getByText(`"tomorrow" for ${moment.name}`)).toBeInTheDocument()
	})
})

describe("a record's own issues", () => {
	it("say what is wrong, and Mark as fine is a write Ctrl+Z won't reach past", async () => {
		const [item] = windows.items
		const client = renderIn(<RecordAttention resource="bannertimeline" id={item.id} />)
		const strip = await screen.findByRole("region", { name: "Needs attention" })
		expect(within(strip).getByText(windows.issue)).toBeInTheDocument()
		fireEvent.click(within(strip).getByRole("button", { name: "Mark as fine" }))
		await waitFor(() => expect(calls("POST", `/attention/window-no-picture/${item.id}`)).toHaveLength(1))
		expect((await undoLastWrite(client))?.message).toMatch(/doesn't undo Mark as fine/)
	})
})

describe("the Library's check chip", () => {
	it("names the check and goes back to every row", async () => {
		routes({ "GET bannertimeline?attention=window-no-picture": LIST_ATTENTION })
		renderIn(<LibraryTable section="content" />, "/app/admin/content/bannertimeline?attention=window-no-picture", "/app/admin/content/:resource")
		expect(await screen.findByText(windows.title)).toBeInTheDocument()
		expect(screen.getAllByRole("row")).toHaveLength(LIST_ATTENTION.rows.length + 1)
		fireEvent.click(screen.getByRole("button", { name: "Show every row" }))
		expect(screen.getByTestId("where")).toHaveTextContent(/^\/app\/admin\/content\/bannertimeline$/)
	})
})

describe("the bar's Needs attention", () => {
	function Selected() {
		const selection = useAdminSelection()
		return <output data-testid="selected">{selection?.kind === "record" ? `${selection.resource}:${selection.id}` : "none"}</output>
	}

	// What the bar does with the two halves: the count beside the word, the list under it.
	function PageAttention() {
		const attention = usePageAttention()
		return (
			<>
				<output data-testid="total">{attention.total}</output>
				<OnThisPage groups={attention.groups} />
			</>
		)
	}

	it("counts and lists only the records drawn on the page, and opens one", async () => {
		const [shown, notShown] = windows.items
		renderIn(
			<>
				<div data-admin={`bannertimeline:${shown.id}`}>A window on the page</div>
				<div data-admin="bannertimeline:999999">A window with nothing wrong</div>
				<PageAttention />
				<Selected />
			</>,
		)
		// The count the bar shows, then the list it opens.
		await waitFor(() => expect(screen.getByTestId("total")).toHaveTextContent("1"))
		expect(screen.queryByText(notShown.label)).toBeNull()
		expect(screen.getByText(windows.issue)).toBeInTheDocument()
		fireEvent.click(screen.getByText(shown.label))
		expect(screen.getByTestId("selected")).toHaveTextContent(`bannertimeline:${shown.id}`)
	})
})
