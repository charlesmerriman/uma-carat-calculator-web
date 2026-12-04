/**
 * Admin view on the Encyclopedia (notes/admin-mode-plan.md, PR 7): every uma
 * and card tile on the site is its record (the hover card's row id), the game
 * files' blocks are marked and open nothing, an uma, card or skill is deleted
 * from the editor card with its preview, a new one's page opens after its
 * add, and a skill row the game lists says it comes back. Records are real
 * API answers (fixtures/siteAdmin/).
 */
import { act, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { MemoryRouter, useLocation } from "react-router-dom"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { AdminLayer } from "../components/admin/AdminLayer"
import { EditorCard } from "../components/admin/EditorCard"
import { closeAdminEditor, openAdminEditor, useAdminSelection } from "../components/admin/adminSelection"
import { RecordForm } from "../components/admin/form/RecordForm"
import { TileLink } from "../components/encyclopedia/pieces"
import { useAdminLocked } from "../hooks/useAdminTarget"
import { clearAdminFlags, resetAdminModeStoreForTests, setAdminMode, setAdminView } from "../services/adminModeStore"
import type { AdminRecord } from "../types/siteAdmin"
import FAQ from "./fixtures/siteAdmin/record_faqcategory.json"
import NEW_UMA from "./fixtures/siteAdmin/new_uma.json"
import RECORD_UMA from "./fixtures/siteAdmin/record_uma.json"
import SCHEMA from "./fixtures/siteAdmin/schema.json"

const fetchMock = vi.fn()
const answer = (status: number, body: unknown) => ({ ok: status < 400, status, json: async () => body }) as unknown as Response

function routes(table: Record<string, unknown>) {
	fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
		const path = new URL(url, "http://api.test").pathname.replace(/^.*\/site-admin\//, "")
		const key = `${init?.method ?? "GET"} ${path}`
		if (key in table) return answer(key.startsWith("POST") ? 201 : 200, table[key])
		if (path === "schema") return answer(200, SCHEMA)
		return answer(404, { error: "Not found." })
	})
}

const Where = () => <output data-testid="where">{useLocation().pathname}</output>

function renderCard() {
	const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
	return render(
		<QueryClientProvider client={client}>
			<MemoryRouter initialEntries={["/app/umas"]}>
				<EditorCard />
				<Where />
			</MemoryRouter>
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

describe("every uma and card on the site", () => {
	function Selected() {
		const selection = useAdminSelection()
		return <output data-testid="selected">{selection?.kind === "record" ? `${selection.resource}:${selection.id}` : "none"}</output>
	}

	it("opens its record from the hover card's row id", () => {
		render(
			<>
				<AdminLayer />
				<a href="#u" data-hover-card="uma:198">Kitasan Black</a>
				<a href="#c" data-hover-card="card:30">Kitasan Black (card)</a>
				<Selected />
			</>,
		)
		fireEvent.click(screen.getByText("Kitasan Black"))
		expect(screen.getByTestId("selected")).toHaveTextContent("uma:198")
		fireEvent.click(screen.getByText("Kitasan Black (card)"))
		expect(screen.getByTestId("selected")).toHaveTextContent("supportcard:30")
	})

	// The Umas and Support cards lists: their tiles carry no hover card, so
	// they are marked through TileLink (they had no mark at all until 2026-12-01).
	it("a list tile is a plain link for a player", () => {
		const { container } = render(
			<MemoryRouter>
				<TileLink resource="uma" recordId={198} to="/app/umas/100101" className="enc-tile">Kitasan Black</TileLink>
			</MemoryRouter>,
		)
		expect(container.innerHTML).toBe('<a class="enc-tile" href="/app/umas/100101" data-discover="true">Kitasan Black</a>')
	})

	it("a list tile opens its record in Admin view", () => {
		act(() => {
			setAdminMode(true)
			setAdminView(true)
		})
		render(
			<MemoryRouter>
				<AdminLayer />
				<TileLink resource="uma" recordId={198} to="/app/umas/100101">Kitasan Black</TileLink>
				<TileLink resource="supportcard" recordId={30} to="/app/cards/30028">Kitasan Black (card)</TileLink>
				<Selected />
			</MemoryRouter>,
		)
		expect(screen.getByText("Kitasan Black")).toHaveAttribute("data-admin", "uma:198")
		fireEvent.click(screen.getByText("Kitasan Black"))
		expect(screen.getByTestId("selected")).toHaveTextContent("uma:198")
		fireEvent.click(screen.getByText("Kitasan Black (card)"))
		expect(screen.getByTestId("selected")).toHaveTextContent("supportcard:30")
	})
})

describe("the game files' blocks", () => {
	it("are marked in Admin view and nothing otherwise", () => {
		expect(renderHook(() => useAdminLocked()).result.current).toEqual({})
		act(() => {
			setAdminMode(true)
			setAdminView(true)
		})
		expect(renderHook(() => useAdminLocked()).result.current).toEqual({ "data-admin-locked": "", title: "From the game files" })
	})
})

describe("the editor card on the Encyclopedia", () => {
	it("deletes a skill after its preview, saying the import brings it back", async () => {
		const skill = { ...FAQ, resource: "skill", id: 5, label: "Corner Recovery", values: { ...FAQ.values, game_id: 200331 } }
		routes({
			"GET skill/5": skill,
			"GET skill/5/delete": { counts: [{ label: "skills", count: 1 }], total: 1, others: 0, players: 0, protected: [], blocked: [] },
			"DELETE skill/5": { deleted: true },
		})
		renderCard()
		act(() => openAdminEditor("skill", "5"))
		// Delete is under More, away from Close.
		fireEvent.click(await screen.findByRole("button", { name: "More" }))
		fireEvent.click(await screen.findByRole("button", { name: "Delete Corner Recovery" }))
		expect(await screen.findByText("The next deploy's import brings this skill back.")).toBeInTheDocument()
		fireEvent.click(screen.getByRole("button", { name: "Delete" }))
		await waitFor(() => {
			const call = fetchMock.mock.calls.find(([, init]) => (init as RequestInit | undefined)?.method === "DELETE")
			expect(JSON.parse((call?.[1] as RequestInit).body as string)).toEqual({ confirm: 1 })
		})
		await waitFor(() => expect(screen.queryByRole("dialog", { name: "Editor" })).toBeNull())
	})

	it("opens a new uma's page after its add", async () => {
		const form = { ...(NEW_UMA as unknown as AdminRecord), values: { ...NEW_UMA.values, name: "", game_id: null } }
		routes({ "GET uma/new": form, "POST uma": { ...form, id: 99, label: "Durandal", values: { ...form.values, name: "Durandal", game_id: 109901 } } })
		renderCard()
		act(() => openAdminEditor("uma"))
		fireEvent.change(await screen.findByLabelText(/^Name/), { target: { value: "Durandal" } })
		expect(screen.getByText("Search engines see its page after the next rebuild.")).toBeInTheDocument()
		fireEvent.click(screen.getByRole("button", { name: "Save" }))
		await waitFor(() => expect(screen.getByTestId("where")).toHaveTextContent("/app/umas/109901"))
	})
})

describe("an uma's skill rows", () => {
	it("say that a row the game lists comes back", () => {
		const client = new QueryClient()
		render(
			<QueryClientProvider client={client}>
				<MemoryRouter>
					<RecordForm record={RECORD_UMA as unknown as AdminRecord} />
				</MemoryRouter>
			</QueryClientProvider>,
		)
		expect(screen.getByText("A skill the game files list comes back at the next deploy if removed.")).toBeInTheDocument()
	})
})
