/**
 * X-ray (notes/data-lab-plan.md, PR 7): a switch in the admin bar, off by
 * default and remembered. On, a click in Admin view opens what the record is
 * made of (why its date, its stored fields, its history), read-only, where it
 * would otherwise open the editor.
 *
 * The switch is read once, when the selection is made: flipping it never
 * swaps a window that is already open.
 */
import { act, fireEvent, render, screen, within } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { MemoryRouter } from "react-router-dom"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { AdminBar } from "../components/admin/AdminBar"
import { EditorCard } from "../components/admin/EditorCard"
import { closeAdminEditor, currentAdminSelection, selectAdminTarget, useAdminSelectionSerial } from "../components/admin/adminSelection"
import { resetAdminXrayForTests, setAdminXray } from "../components/admin/adminXray"
import { useXrayTarget } from "../hooks/useAdminTarget"
import { clearAdminFlags, resetAdminModeStoreForTests, setAdminMode, setAdminView } from "../services/adminModeStore"
import { resetTrayForTests } from "../services/adminTray"
import { labKeys, type LabDateRow, type LabDates } from "../services/labSnapshot"
import { publish } from "../services/siteAdminQueries"
import RECORD from "./fixtures/siteAdmin/record_bannertimeline.json"
import SCHEMA from "./fixtures/siteAdmin/schema.json"

const fetchMock = vi.fn()
const answer = (status: number, body: unknown) => ({ ok: status < 400, status, json: async () => body }) as unknown as Response

const row = (overrides: Partial<LabDateRow>): LabDateRow => ({
	resource: "bannertimeline", id: 1, label: "Row", jp_start: null, jp_end: null, global_start: null, global_end: null,
	offset: 0, rule: null, starts: null, ends: null, predicted: false, applied_offset_days: 0,
	rule_offset_days: null, rule_met: null, steps: null, ...overrides,
})

/** The newest confirmed window, which the fixture's record (#205) is measured from. */
const ANCHOR = row({
	id: 70, label: "Daitaku Helios", jp_start: "2023-01-20T22:00:00Z", jp_end: "2023-01-30T21:59:59Z",
	global_start: "2026-11-04T22:00:00Z", global_end: "2026-11-14T21:59:59Z",
	starts: "2026-11-04T22:00:00Z", ends: "2026-11-14T21:59:59Z",
})
const PREDICTED = row({
	id: RECORD.id, label: RECORD.label, jp_start: "2026-09-30T22:00:00Z", jp_end: "2026-10-13T21:59:59Z", predicted: true,
	starts: "2029-04-18T22:00:00Z", ends: "2029-05-01T21:59:59Z",
	steps: {
		anchor: { resource: "bannertimeline", id: 70, label: "Daitaku Helios", jp_start: ANCHOR.jp_start, global_start: ANCHOR.global_start },
		jp_days: 1349, factor: 0.664, factor_days: 895.74, raw_start: "2029-04-18T15:45:00Z", raw_end: "2029-05-01T15:44:59Z",
		base_start: "2029-04-18T22:00:00Z", base_end: "2029-05-01T21:59:59Z",
		offsets: [], offset_days: 0, shifted_start: "2029-04-18T15:45:00Z", shifted_end: "2029-05-01T15:44:59Z", rule: null,
	},
})
const DATES: LabDates = { as_of: 1, factor: 0.664, rows: [ANCHOR, PREDICTED] }

let dates: () => Response = () => answer(200, DATES)

function routes() {
	fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
		const path = new URL(url, "http://api.test").pathname.replace(/^.*\/site-admin\//, "")
		const method = init?.method ?? "GET"
		if (path === "schema") return answer(200, SCHEMA)
		if (path === "lab/dates") return dates()
		if (path === `bannertimeline/${RECORD.id}` && method === "PATCH") return answer(200, { ...RECORD, saved_change: null })
		if (/^bannertimeline\/\d+$/.test(path)) return answer(200, { ...RECORD, id: Number(path.split("/")[1]) })
		return answer(404, { error: "Not found." })
	})
}

const gets = (pattern: RegExp) => fetchMock.mock.calls.filter(([url]) => pattern.test(String(url)))

/** What AdminChrome does: the card is keyed by the selection, so each one starts fresh. */
const Card = () => <EditorCard key={useAdminSelectionSerial()} />

function renderPage(client = new QueryClient({ defaultOptions: { queries: { retry: false } } })) {
	return render(
		<QueryClientProvider client={client}>
			<MemoryRouter initialEntries={["/app/timeline"]}>
				<AdminBar />
				<Card />
			</MemoryRouter>
		</QueryClientProvider>,
	)
}

const RECT = { top: 200, left: 100, width: 400, height: 200 }
/** The layer's click on a marked record (AdminLayer, through adminTargets.selectElement). */
const click = (id = RECORD.id) => act(() => void selectAdminTarget({ resource: "bannertimeline", id: String(id), rect: RECT }))

beforeEach(() => {
	fetchMock.mockReset()
	vi.stubGlobal("fetch", fetchMock)
	vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener: () => {}, removeEventListener: () => {} }))
	localStorage.clear()
	resetAdminModeStoreForTests()
	resetAdminXrayForTests()
	resetTrayForTests()
	clearAdminFlags()
	dates = () => answer(200, DATES)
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

describe("X-ray", () => {
	it("is off until switched on, and a click then opens the editor as before", async () => {
		renderPage()
		expect(await screen.findByRole("button", { name: "X-ray" })).toHaveAttribute("aria-pressed", "false")
		click()
		// The record's form, with its Save: the editor.
		expect(await screen.findByRole("tablist", { name: "Parts of this record" })).toBeInTheDocument()
		expect(screen.queryByRole("tablist", { name: "What this record is made of" })).not.toBeInTheDocument()
		expect(gets(/lab\/dates/)).toHaveLength(0)
	})

	it("is remembered on the device", async () => {
		const first = renderPage()
		fireEvent.click(await screen.findByRole("button", { name: "X-ray" }))
		first.unmount()
		resetAdminXrayForTests()
		renderPage()
		expect(await screen.findByRole("button", { name: "X-ray" })).toHaveAttribute("aria-pressed", "true")
	})

	it("opens the working behind a dated record's date, from the Lab's own answer", async () => {
		renderPage()
		fireEvent.click(await screen.findByRole("button", { name: "X-ray" }))
		click()
		const panel = await screen.findByRole("tabpanel")
		expect(screen.getByRole("tab", { name: "Why this date" })).toHaveAttribute("aria-selected", "true")
		expect(await within(panel).findByText("Measured from")).toBeInTheDocument()
		expect(within(panel).getByText("1349 × 0.664 = 895.74 days")).toBeInTheDocument()
		expect(within(panel).getByText("Predicted")).toBeInTheDocument()
		expect(within(panel).getByRole("link", { name: "Open in the Lab" })).toHaveAttribute("href", `/app/admin/lab/dates?row=bannertimeline-${RECORD.id}`)
		// Nothing here is a form: no Save, no field to type in.
		expect(screen.queryByRole("button", { name: /^Save/ })).not.toBeInTheDocument()
	})

	it("lists the stored fields, what is worked out and what hangs off the record", async () => {
		renderPage()
		act(() => setAdminXray(true))
		click()
		fireEvent.click(await screen.findByRole("tab", { name: "Record" }))
		const stored = await screen.findByRole("region", { name: "Stored" })
		expect(within(stored).getByText("Name")).toBeInTheDocument()
		expect(within(stored).getByText(RECORD.label)).toBeInTheDocument()
		// A stored instant reads on the viewer's clock, the stored text under the pointer.
		expect(within(stored).getAllByTitle("2026-09-30T22:00:00Z")).toHaveLength(1)
		// An empty list is an empty cell, not "[]".
		expect(within(stored).queryByText("[]")).not.toBeInTheDocument()
		const hanging = screen.getByRole("region", { name: "Hangs off it" })
		expect(within(hanging).getByText("Uma banners")).toBeInTheDocument()
		fireEvent.click(screen.getByRole("tab", { name: "History" }))
		expect(await screen.findByText("No changes on record")).toBeInTheDocument()
	})

	it("copies the record as JSON without UmaTL's text", async () => {
		const writeText = vi.fn(async (text: string) => void text)
		vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText } })
		fetchMock.mockImplementation(async (url: string) => {
			const path = new URL(url, "http://api.test").pathname.replace(/^.*\/site-admin\//, "")
			if (path === "schema") return answer(200, SCHEMA)
			return answer(200, { ...RECORD, values: { ...RECORD.values, translated_name: "From UmaTL" } })
		})
		renderPage()
		act(() => setAdminXray(true))
		click()
		fireEvent.click(await screen.findByRole("tab", { name: "Record" }))
		fireEvent.click(await screen.findByRole("button", { name: "Copy as JSON" }))
		expect(await screen.findByRole("button", { name: "Copied" })).toBeInTheDocument()
		const copied = JSON.parse(writeText.mock.calls[0][0] as string)
		expect(copied.values.name).toBe(RECORD.label)
		expect(copied.values).not.toHaveProperty("translated_name")
	})

	it("reads the date working again each time it opens", async () => {
		renderPage()
		act(() => setAdminXray(true))
		click()
		await screen.findByText("Measured from")
		click(70)
		await screen.findByText("Typed in as the Global start date. Nothing is worked out.")
		expect(gets(/lab\/dates/).length).toBeGreaterThanOrEqual(2)
	})

	it("keeps the window that is open when the switch is flipped", async () => {
		renderPage()
		act(() => setAdminXray(true))
		click()
		expect(await screen.findByRole("tablist", { name: "What this record is made of" })).toBeInTheDocument()
		act(() => setAdminXray(false))
		expect(screen.getByRole("tablist", { name: "What this record is made of" })).toBeInTheDocument()
		// The next click is an editor.
		click()
		expect(await screen.findByRole("tablist", { name: "Parts of this record" })).toBeInTheDocument()
	})

	it("Edit swaps the window for the record's editor", async () => {
		renderPage()
		act(() => setAdminXray(true))
		click()
		fireEvent.click(await screen.findByRole("button", { name: "Edit" }))
		expect(await screen.findByRole("tablist", { name: "Parts of this record" })).toBeInTheDocument()
		const selection = currentAdminSelection()
		expect(selection?.kind === "record" && selection.xray).toBeFalsy()
	})

	it("a name inside a step X-rays that record", async () => {
		renderPage()
		act(() => setAdminXray(true))
		click()
		fireEvent.click(await screen.findByRole("button", { name: "Daitaku Helios" }))
		const selection = currentAdminSelection()
		expect(selection).toMatchObject({ kind: "record", resource: "bannertimeline", id: "70", xray: true, rect: null })
		// A confirmed row has one step: it was typed in.
		expect(await screen.findByText("Typed in as the Global start date. Nothing is worked out.")).toBeInTheDocument()
	})

	it("says so when the account can't open the Lab, and the other tabs still work", async () => {
		dates = () => answer(404, { error: "Not found." })
		renderPage()
		act(() => setAdminXray(true))
		click()
		expect(await screen.findByRole("alert")).toHaveTextContent("The date working is part of the Lab, which this account can't open.")
		fireEvent.click(screen.getByRole("tab", { name: "Record" }))
		expect(await screen.findByRole("region", { name: "Stored" })).toBeInTheDocument()
	})

	it("marks a figure only while Admin view and X-ray are both on", () => {
		const Tiles = () => <div data-testid="tiles" {...useXrayTarget("trace", "monthly")} />
		render(<Tiles />)
		const tiles = screen.getByTestId("tiles")
		// Admin view on, X-ray off: the tiles are not a record, so nothing marks them.
		expect(tiles).not.toHaveAttribute("data-admin")
		expect(tiles).not.toHaveAttribute("tabindex")
		act(() => setAdminXray(true))
		expect(tiles).toHaveAttribute("data-admin", "trace:monthly")
		// X-ray left on from last time, Admin view off: a player's markup, byte for byte.
		act(() => setAdminView(false))
		expect(tiles).not.toHaveAttribute("data-admin")
		expect(tiles).not.toHaveAttribute("tabindex")
	})

	it("a save marks the date working stale, so an open X-ray reads it again", async () => {
		const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
		client.setQueryData(labKeys.dates, DATES)
		await publish(client, { resource: "bannertimeline", id: RECORD.id, body: { fields: { schedule_offset_days: 2 } } as never })
		expect(client.getQueryState(labKeys.dates)?.isInvalidated).toBe(true)
	})
})
