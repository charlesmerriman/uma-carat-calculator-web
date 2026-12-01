/**
 * Admin view on the PvP page (notes/admin-mode-plan.md, PR 6): the course map
 * is its course record, and a Champions Meeting is added from the page with
 * its number prefilled, which the save sends even when the editor leaves it
 * alone. (The picker's "+" is tested with the page, in PvpGuidePage.test.tsx.)
 */
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { MemoryRouter } from "react-router-dom"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import CourseFold from "../components/course/CourseFold"
import { EditorCard } from "../components/admin/EditorCard"
import { closeAdminEditor, openAdminEditor } from "../components/admin/adminSelection"
import { EMPTY_DRAFT, toSaveBody } from "../components/admin/form/draft"
import { clearAdminFlags, resetAdminModeStoreForTests, setAdminMode, setAdminView } from "../services/adminModeStore"
import { TestQueryProvider } from "../test/TestQueryProvider"
import type { RaceEvent } from "../types"
import type { AdminRecord } from "../types/siteAdmin"
import { CHUKYO_1200 } from "./courseFixtures"
import NEW_UMA from "./fixtures/siteAdmin/new_uma.json"
import SCHEMA from "./fixtures/siteAdmin/schema.json"

const EVENT = { id: 21, name: "Champions Meeting 21", event_type: "champions_meeting", course: CHUKYO_1200 } as unknown as RaceEvent
const fetchMock = vi.fn()
const answer = (status: number, body: unknown) => ({ ok: status < 400, status, json: async () => body }) as unknown as Response

/** An add form for a CM, built on a real add answer's shape. */
const NEW_CM: AdminRecord = {
	...(NEW_UMA as unknown as AdminRecord),
	resource: "championsmeeting",
	layout: [{ title: "", description: "", fields: ["name", "cm_number"] }],
	fields: {
		name: { name: "name", type: "text", label: "Name", help: "", required: true, locked: false },
		cm_number: { name: "cm_number", type: "integer", label: "Meeting number", help: "", required: true, locked: false },
	},
	values: { name: "", cm_number: 22 },
	inlines: [],
	rows: {},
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

describe("the course map", () => {
	it("is its course record in Admin view, and nothing for a player", () => {
		const { unmount } = render(<CourseFold course={CHUKYO_1200} event={EVENT} guide={null} place="tools" />, { wrapper: TestQueryProvider })
		expect(document.querySelector("[data-admin]")).toBeNull()
		unmount()
		act(() => {
			setAdminMode(true)
			setAdminView(true)
		})
		render(<CourseFold course={CHUKYO_1200} event={EVENT} guide={null} place="tools" />, { wrapper: TestQueryProvider })
		expect(document.querySelector(`[data-admin="racecourse:${CHUKYO_1200.id}"]`)).not.toBeNull()
	})
})

describe("adding a Champions Meeting from the page", () => {
	it("asks for the add form with the next number, and saves it untouched", async () => {
		fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
			const path = new URL(url, "http://api.test").pathname.replace(/^.*\/site-admin\//, "")
			if (path === "schema") return answer(200, SCHEMA)
			if (path === "championsmeeting/new") return answer(200, NEW_CM)
			if (path === "championsmeeting" && init?.method === "POST") return answer(201, { ...NEW_CM, id: 99, label: "Taurus Cup" })
			return answer(404, { error: "Not found." })
		})
		const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
		render(
			<QueryClientProvider client={client}>
				<MemoryRouter>
					<EditorCard />
				</MemoryRouter>
			</QueryClientProvider>,
		)
		act(() => openAdminEditor("championsmeeting", null, { cm_number: "22" }))
		fireEvent.change(await screen.findByLabelText(/^Name/), { target: { value: "Taurus Cup" } })
		expect(fetchMock.mock.calls.some(([url]) => String(url).endsWith("/site-admin/championsmeeting/new?cm_number=22"))).toBe(true)
		fireEvent.click(screen.getByRole("button", { name: "Save" }))
		await waitFor(() => {
			const post = fetchMock.mock.calls.find(([, init]) => (init as RequestInit | undefined)?.method === "POST")
			expect(JSON.parse((post?.[1] as RequestInit).body as string)).toEqual({ fields: { name: "Taurus Cup", cm_number: 22 } })
		})
	})

	it("an add's body carries every value its form shows; a change's only what changed", () => {
		expect(toSaveBody(NEW_CM, EMPTY_DRAFT).fields).toEqual({ cm_number: 22 })
		const saved = { ...NEW_CM, id: 5, version: "v1" }
		expect(toSaveBody(saved, EMPTY_DRAFT)).toEqual({ version: "v1", fields: {} })
	})
})
