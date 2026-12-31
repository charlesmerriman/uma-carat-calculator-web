/**
 * The editor window (notes/admin-overhaul-plan.md, "The editor's side"): which
 * side it opens on, its tabs (read from the record's own layout), the Edited
 * mark, and a refused save opening the tab that holds its message. The record
 * is a real API answer (fixtures/siteAdmin/), with the Sources fieldset marked
 * as a tab the way the overhaul's API marks it.
 */
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { MemoryRouter } from "react-router-dom"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { EditorCard } from "../components/admin/EditorCard"
import { closeAdminEditor, openAdminEditor, selectAdminTarget, useAdminSelectionSerial } from "../components/admin/adminSelection"
import { clearAdminFlags, resetAdminModeStoreForTests } from "../services/adminModeStore"
import BANNER from "./fixtures/siteAdmin/record_bannertimeline.json"
import SCHEMA from "./fixtures/siteAdmin/schema.json"

/** The window as the overhaul's API sends it: its last fieldset is a tab. */
const WINDOW = {
	...BANNER,
	layout: BANNER.layout.map((section) => (section.title === "Sources and notes" ? { ...section, tab: true } : section)),
}

const fetchMock = vi.fn()
const answer = (status: number, body: unknown) => ({ ok: status < 400, status, json: async () => body }) as unknown as Response

function routeFetch(extra: Record<string, () => Response> = {}) {
	fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
		const path = new URL(url, "http://api.test").pathname.replace(/^.*\/site-admin\//, "")
		const key = `${init?.method ?? "GET"} ${path}`
		if (key in extra) return extra[key]()
		if (path === "schema") return answer(200, SCHEMA)
		if (path === `bannertimeline/${BANNER.id}`) return answer(200, WINDOW)
		return answer(404, { error: "Not found." })
	})
}

/** The editor as AdminChrome mounts it: a fresh one for each record opened. */
function Editor() {
	return <EditorCard key={useAdminSelectionSerial()} />
}

function renderEditor() {
	const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
	render(
		<QueryClientProvider client={client}>
			<MemoryRouter><Editor /></MemoryRouter>
		</QueryClientProvider>,
	)
	return client
}

const box = (left: number) => ({ top: 200, left, width: 160, height: 200 })
const editor = () => screen.getByRole("dialog", { name: "Editor" })

beforeEach(() => {
	fetchMock.mockReset()
	vi.stubGlobal("fetch", fetchMock)
	localStorage.clear()
	resetAdminModeStoreForTests()
	clearAdminFlags()
	routeFetch()
})
afterEach(() => {
	act(() => void closeAdminEditor(true))
	vi.unstubAllGlobals()
})

describe("which side the editor opens on", () => {
	it("opens away from what was clicked", () => {
		renderEditor()
		// jsdom's window is 1024 wide: a record at 100 is on the left half.
		act(() => void selectAdminTarget({ resource: "bannertimeline", id: String(BANNER.id), rect: box(100) }, true))
		expect(editor()).toHaveAttribute("data-side", "right")
		act(() => void selectAdminTarget({ resource: "bannertimeline", id: String(BANNER.id), rect: box(800) }, true))
		expect(editor()).toHaveAttribute("data-side", "left")
	})

	it("opens on the right for an add, which has no click to avoid", () => {
		renderEditor()
		act(() => openAdminEditor("bannertimeline", String(BANNER.id)))
		expect(editor()).toHaveAttribute("data-side", "right")
	})

	it("stays where it was last moved to, whatever is clicked next", () => {
		renderEditor()
		act(() => void selectAdminTarget({ resource: "bannertimeline", id: String(BANNER.id), rect: box(100) }, true))
		fireEvent.click(screen.getByRole("button", { name: "Move the editor to the left" }))
		expect(editor()).toHaveAttribute("data-side", "left")
		// The next record is on the left half too, where "away" is the right:
		// the side the editor was moved to wins.
		act(() => void selectAdminTarget({ resource: "bannertimeline", id: String(BANNER.id), rect: box(120) }, true))
		expect(editor()).toHaveAttribute("data-side", "left")
		expect(screen.getByRole("button", { name: "Move the editor to the right" })).toBeInTheDocument()
	})
})

describe("the editor's tabs", () => {
	it("come from the record's layout: Details, each inline, each marked fieldset", async () => {
		renderEditor()
		act(() => openAdminEditor("bannertimeline", String(BANNER.id)))
		await screen.findByText(BANNER.label)
		const names = screen.getAllByRole("tab").map((tab) => tab.textContent)
		// An inline's tab carries its row count. No History: this record has no changes yet.
		expect(names).toEqual([
			"Details",
			`Uma banners${BANNER.rows.uma_banners.length}`,
			`Support card banners${BANNER.rows.support_banners.length}`,
			"Sources and notes",
		])
		// Details holds the unmarked fieldsets, and not the marked one.
		expect(screen.getByLabelText(/^Name/)).toBeInTheDocument()
		expect(screen.queryByLabelText(/^Editor notes/)).toBeNull()
		fireEvent.click(screen.getByRole("tab", { name: "Sources and notes" }))
		expect(screen.getByLabelText(/^Editor notes/)).toBeInTheDocument()
		expect(screen.queryByLabelText(/^Name/)).toBeNull()
	})

	it("keep an edit made on one tab while another is open, and mark the field Edited", async () => {
		renderEditor()
		act(() => openAdminEditor("bannertimeline", String(BANNER.id)))
		fireEvent.change(await screen.findByLabelText(/^Name/), { target: { value: "Renamed" } })
		expect(screen.getByText("Edited")).toBeInTheDocument()
		expect(screen.getByLabelText("1 edited")).toBeInTheDocument()
		fireEvent.click(screen.getByRole("tab", { name: "Sources and notes" }))
		fireEvent.click(screen.getByRole("tab", { name: "Details" }))
		expect(screen.getByLabelText(/^Name/)).toHaveValue("Renamed")
	})

	it("open the tab that holds a refused save's message, and mark it", async () => {
		routeFetch({
			[`PATCH bannertimeline/${BANNER.id}`]: () =>
				answer(400, { error: "Some fields need another look.", errors: [{ path: "fields.jp_link", message: "Enter a valid URL." }] }),
		})
		renderEditor()
		act(() => openAdminEditor("bannertimeline", String(BANNER.id)))
		fireEvent.change(await screen.findByLabelText(/^Name/), { target: { value: "Renamed" } })
		fireEvent.click(screen.getByRole("button", { name: "Save" }))
		// The message is about a field on another tab: that tab opens.
		expect(await screen.findByText("Enter a valid URL.")).toBeInTheDocument()
		const sources = screen.getByRole("tab", { name: /^Sources and notes/ })
		expect(sources).toHaveAttribute("aria-selected", "true")
		await waitFor(() => expect(sources).toHaveTextContent("!"))
	})
})

describe("a re-read in the background that fails", () => {
	it("leaves the form and what was typed in it", async () => {
		const client = renderEditor()
		act(() => openAdminEditor("bannertimeline", String(BANNER.id)))
		fireEvent.change(await screen.findByLabelText(/^Name/), { target: { value: "Renamed" } })
		const failed = vi.fn(() => answer(500, { error: "Something broke." }))
		routeFetch({ [`GET bannertimeline/${BANNER.id}`]: failed })
		await act(async () => {
			await client.refetchQueries()
			// TanStack Query tells the components a tick later.
			await new Promise((resolve) => setTimeout(resolve, 20))
		})
		expect(failed).toHaveBeenCalled()
		expect(screen.getByLabelText(/^Name/)).toHaveValue("Renamed")
	})

	it("still shows the message when the record never loaded", async () => {
		routeFetch({ [`GET bannertimeline/${BANNER.id}`]: () => answer(500, { error: "Something broke." }) })
		renderEditor()
		act(() => openAdminEditor("bannertimeline", String(BANNER.id)))
		expect(await screen.findByRole("alert")).toBeInTheDocument()
	})
})

describe("the editor's header", () => {
	it("keeps the rare things under More", async () => {
		renderEditor()
		act(() => openAdminEditor("bannertimeline", String(BANNER.id)))
		await screen.findByText(BANNER.label)
		expect(screen.queryByRole("link", { name: "Open in the Django admin" })).toBeNull()
		fireEvent.click(screen.getByRole("button", { name: "More" }))
		expect(screen.getByRole("link", { name: "Open in the Django admin" })).toHaveAttribute("target", "_blank")
		expect(screen.getByRole("link", { name: "Open in the Admin Panel" })).toHaveAttribute("href", `/app/admin/content/bannertimeline/${BANNER.id}`)
		expect(screen.getByRole("button", { name: `Delete ${BANNER.label}` })).toBeInTheDocument()
	})
})
