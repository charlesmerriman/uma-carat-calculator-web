/**
 * Drafts from the game's files (notes/admin-mode-plan.md, PR 15): the tool
 * lists the support gachas the site has no banner for, drafts a new window
 * with the JP dates and a support banner row for the editor to name and save,
 * a CM's course and conditions fill once its number is in, and the game
 * files' Global dates start a window's draft with a note. Nothing is saved
 * until the editor presses Save. Every answer is a real one
 * (fixtures/siteAdmin/, dumped from the engine).
 */
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { MemoryRouter } from "react-router-dom"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { EditorCard } from "../components/admin/EditorCard"
import { closeAdminEditor, openAdminTool } from "../components/admin/adminSelection"
import { RecordForm } from "../components/admin/form/RecordForm"
import { clearAdminFlags } from "../services/adminModeStore"
import type { AdminRecord } from "../types/siteAdmin"
import BANNER from "./fixtures/siteAdmin/record_bannertimeline.json"
import GACHAS from "./fixtures/siteAdmin/game_files_gachas.json"
import NEW_CM from "./fixtures/siteAdmin/new_championsmeeting.json"
import RACE from "./fixtures/siteAdmin/game_files_race_cm50.json"
import SCHEMA from "./fixtures/siteAdmin/schema.json"

const fetchMock = vi.fn()
const answer = (status: number, body: unknown) => ({ ok: status < 400, status, json: async () => body }) as unknown as Response
const banner = BANNER as unknown as AdminRecord
const newWindow = { ...banner, id: null, label: "", version: undefined, changes: undefined, rows: { ...banner.rows, uma_banners: [], support_banners: [] } } as unknown as AdminRecord

function routes() {
	fetchMock.mockImplementation(async (url: string) => {
		const path = new URL(url, "http://api.test").pathname.replace(/^.*\/site-admin\//, "")
		if (path === "schema") return answer(200, SCHEMA)
		if (path === "game-files/gachas") return answer(200, GACHAS)
		if (path === "bannertimeline/new") return answer(200, newWindow)
		if (path === "game-files/race/championsmeeting/50" || path === "game-files/race/championsmeeting/52") return answer(200, RACE)
		if (path === "game-files/race/championsmeeting/5") return answer(200, { values: { season: "Spring", weather: "Snowy" } })
		return answer(404, { error: "Not found." })
	})
}

function renderIn(element: React.ReactNode) {
	const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
	return render(
		<QueryClientProvider client={client}>
			<MemoryRouter>{element}</MemoryRouter>
		</QueryClientProvider>,
	)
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

describe("Add a banner from the game files", () => {
	it("drafts a new window with the JP dates and a support banner row, saving nothing", async () => {
		renderIn(<EditorCard />)
		act(() => openAdminTool("game-files"))
		const drafts = await screen.findAllByRole("button", { name: "Draft a window" })
		// A select banner's placeholders are named as such and never offered as cards to add.
		expect(screen.getAllByText("A select banner's placeholder").length).toBeGreaterThan(0)
		fireEvent.click(drafts[0])
		const [first] = GACHAS.gachas
		expect(await screen.findByText(/From the support gacha in the game files/)).toBeInTheDocument()
		expect(screen.getByLabelText("Jp start date")).toHaveValue((first.jp_start as string).replace(/Z$/, "").slice(0, 16))
		expect(screen.getByText("Unsaved changes")).toBeInTheDocument()
		expect(fetchMock.mock.calls.some(([, init]) => ["POST", "PATCH"].includes((init as RequestInit | undefined)?.method ?? ""))).toBe(false)
	})
})

describe("Adding a Champions Meeting", () => {
	it("fills its course and conditions from the game files once its number is in", async () => {
		renderIn(<RecordForm record={NEW_CM as unknown as AdminRecord} />)
		fireEvent.change(screen.getByLabelText(/^Meeting number/), { target: { value: "50" } })
		expect(await screen.findByText(/^From the game files:/)).toBeInTheDocument()
		const values = RACE.values as Record<string, string>
		expect(screen.getByLabelText(/^Season/)).toHaveValue(values.season)
		expect(screen.getByLabelText(/^Weather/)).toHaveValue(values.weather)
	})
})

describe("the fill keeps an editor's work", () => {
	const asked = (number: number) =>
		fetchMock.mock.calls.filter(([url]) => String(url).endsWith(`/game-files/race/championsmeeting/${number}`)).length

	it("asks only for the settled number, and keeps what was typed while it waited", async () => {
		renderIn(<RecordForm record={NEW_CM as unknown as AdminRecord} />)
		fireEvent.change(screen.getByLabelText(/^Meeting number/), { target: { value: "5" } })
		fireEvent.change(screen.getByLabelText(/^Meeting number/), { target: { value: "52" } })
		fireEvent.change(screen.getByLabelText(/^Name/), { target: { value: "Taurus Cup" } })
		expect(await screen.findByText(/^From the game files:/)).toBeInTheDocument()
		expect(asked(5)).toBe(0)
		expect(asked(52)).toBe(1)
		expect(screen.getByLabelText(/^Name/)).toHaveValue("Taurus Cup")
	})

	it("takes the last fill back out for a number the file doesn't have", async () => {
		renderIn(<RecordForm record={NEW_CM as unknown as AdminRecord} />)
		fireEvent.change(screen.getByLabelText(/^Meeting number/), { target: { value: "50" } })
		const values = RACE.values as Record<string, string>
		await waitFor(() => expect(screen.getByLabelText(/^Season/)).toHaveValue(values.season))
		fireEvent.change(screen.getByLabelText(/^Meeting number/), { target: { value: "53" } })
		await waitFor(() => expect(screen.getByLabelText(/^Season/)).toHaveValue(""), { timeout: 2000 })
	})
})

describe("Global dates from the game files", () => {
	it("start the window's draft, with where they came from", () => {
		renderIn(
			<RecordForm
				record={banner}
				seed={{ fields: { global_start_date: "2026-12-09T22:00:00Z", global_end_date: "2026-12-19T21:59:59Z" }, note: "From the support gacha in the game files." }}
			/>,
		)
		expect(screen.getByText("From the support gacha in the game files.")).toBeInTheDocument()
		expect(screen.getByLabelText("Global start date")).toHaveValue("2026-12-09T22:00")
		expect(screen.getByText("Unsaved changes")).toBeInTheDocument()
	})
})
