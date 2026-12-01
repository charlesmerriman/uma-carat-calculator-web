/**
 * Admin mode's keys and the rules around them (notes/admin-mode-plan.md,
 * PR 9): E opens the target under the pointer, J and K step through the
 * page's records of one kind, Escape closes the editor, Ctrl+Z undoes this
 * tab's last write and never one before it, and unsaved edits ask before any
 * of them throws the edits away. Records are real API answers
 * (fixtures/siteAdmin/).
 */
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { MemoryRouter } from "react-router-dom"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { AdminLayer } from "../components/admin/AdminLayer"
import { AdminUndoKey } from "../components/admin/AdminUndoKey"
import { EditorCard } from "../components/admin/EditorCard"
import { closeAdminEditor, openAdminEditor, useAdminSelection } from "../components/admin/adminSelection"
import { setFormUnsaved } from "../services/adminUndo"
import { clearAdminFlags } from "../services/adminModeStore"
import { deleteRecord, publish, runBatch, undoLastWrite } from "../services/siteAdminQueries"
import type { AdminRecord } from "../types/siteAdmin"
import RECORD_UMA from "./fixtures/siteAdmin/record_uma.json"
import SCHEMA from "./fixtures/siteAdmin/schema.json"

const fetchMock = vi.fn()
const answer = (status: number, body: unknown) => ({ ok: status < 400, status, json: async () => body }) as unknown as Response
const uma = RECORD_UMA as unknown as AdminRecord

function routes(table: Record<string, unknown> = {}) {
	fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
		const path = new URL(url, "http://api.test").pathname.replace(/^.*\/site-admin\//, "")
		const key = `${init?.method ?? "GET"} ${path}`
		if (key in table) return answer(200, table[key])
		if (path === "schema") return answer(200, SCHEMA)
		if (path.startsWith("uma/") && key.startsWith("GET")) return answer(200, uma)
		return answer(404, { error: "Not found." })
	})
}

const calls = (method: string, suffix: string) =>
	fetchMock.mock.calls.filter(([url, init]) => (init as RequestInit | undefined)?.method === method && String(url).endsWith(suffix))

function Selected() {
	const selection = useAdminSelection()
	return <output data-testid="selected">{selection?.kind === "record" ? `${selection.resource}:${selection.id}` : "none"}</output>
}

function renderWithCard(page: React.ReactNode) {
	const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
	return render(
		<QueryClientProvider client={client}>
			<MemoryRouter>
				<AdminLayer />
				{page}
				<EditorCard />
				<Selected />
			</MemoryRouter>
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
	vi.restoreAllMocks()
	vi.unstubAllGlobals()
})

describe("E", () => {
	it("opens the target under the pointer, and is only a letter in a text box", () => {
		render(
			<>
				<AdminLayer />
				<a href="#u" data-hover-card="uma:198">Kitasan Black</a>
				<input aria-label="Notes" />
				<Selected />
			</>,
		)
		fireEvent.mouseOver(screen.getByText("Kitasan Black"))
		fireEvent.keyDown(screen.getByLabelText("Notes"), { key: "e" })
		expect(screen.getByTestId("selected")).toHaveTextContent("none")
		fireEvent.keyDown(document.body, { key: "e" })
		expect(screen.getByTestId("selected")).toHaveTextContent("uma:198")
	})
})

describe("J and K", () => {
	it("step through the page's records of the open kind, one stop per record", () => {
		render(
			<>
				<AdminLayer />
				<div data-admin="bannertimeline:1">One</div>
				<a href="#u" data-hover-card="uma:5">An uma between them</a>
				<div data-admin="bannertimeline:2">Two</div>
				<div data-admin="bannertimeline:2">Two, drawn again</div>
				<div data-admin="bannertimeline:3">Three</div>
				<Selected />
			</>,
		)
		fireEvent.click(screen.getByText("One"))
		const press = (key: string) => fireEvent.keyDown(document.body, { key })
		press("j")
		expect(screen.getByTestId("selected")).toHaveTextContent("bannertimeline:2")
		press("j")
		expect(screen.getByTestId("selected")).toHaveTextContent("bannertimeline:3")
		press("j")
		expect(screen.getByTestId("selected")).toHaveTextContent("bannertimeline:3")
		press("k")
		expect(screen.getByTestId("selected")).toHaveTextContent("bannertimeline:2")
	})
})

describe("unsaved edits", () => {
	it("ask before another click throws them away", async () => {
		const confirm = vi.spyOn(window, "confirm").mockReturnValue(false)
		renderWithCard(
			<>
				<a href="#a" data-hover-card="uma:198">Kitasan Black</a>
				<a href="#b" data-hover-card="uma:30">Satono Diamond</a>
			</>,
		)
		fireEvent.click(screen.getByText("Kitasan Black"))
		fireEvent.change(await screen.findByLabelText(/^Name/), { target: { value: "Renamed" } })
		fireEvent.click(screen.getByText("Satono Diamond"))
		expect(confirm).toHaveBeenCalledTimes(1)
		expect(screen.getByTestId("selected")).toHaveTextContent("uma:198")
		expect(screen.getByLabelText(/^Name/)).toHaveValue("Renamed")
		confirm.mockReturnValue(true)
		fireEvent.click(screen.getByText("Satono Diamond"))
		expect(screen.getByTestId("selected")).toHaveTextContent("uma:30")
	})
})

describe("Escape", () => {
	it("closes the editor, but not from inside a text box", async () => {
		renderWithCard(null)
		act(() => void openAdminEditor("uma", "198"))
		const name = await screen.findByLabelText(/^Name/)
		fireEvent.keyDown(name, { key: "Escape" })
		expect(screen.getByRole("dialog", { name: "Editor" })).toBeInTheDocument()
		fireEvent.keyDown(document.body, { key: "Escape" })
		expect(screen.queryByRole("dialog", { name: "Editor" })).toBeNull()
	})
})

describe("Ctrl+Z", () => {
	function renderKey() {
		const client = new QueryClient()
		render(
			<QueryClientProvider client={client}>
				<AdminUndoKey />
				<input aria-label="Notes" />
			</QueryClientProvider>,
		)
		return client
	}

	it("undoes this tab's last save, exactly the row it wrote, and only once", async () => {
		routes({ "PATCH uma/281": { ...uma, saved_change: 77 }, "POST changes/77/revert": { id: 78 } })
		const client = renderKey()
		await publish(client, { resource: "uma", id: 281, body: { version: uma.version, fields: { name: "Renamed" } } })
		// In a text box, Ctrl+Z is the browser's own undo of the typing.
		fireEvent.keyDown(screen.getByLabelText("Notes"), { key: "z", ctrlKey: true })
		expect(calls("POST", "/changes/77/revert")).toHaveLength(0)
		fireEvent.keyDown(document.body, { key: "z", ctrlKey: true })
		await waitFor(() => expect(calls("POST", "/changes/77/revert")).toHaveLength(1))
		fireEvent.keyDown(document.body, { key: "z", metaKey: true })
		await act(async () => {})
		expect(fetchMock.mock.calls.filter(([url]) => String(url).includes("/revert"))).toHaveLength(1)
	})

	it("never reaches past a write it can't undo, and undoes a batch as one", async () => {
		routes({
			"PATCH uma/281": { ...uma, saved_change: 77 },
			"DELETE uma/5": { deleted: true },
			"POST batch": { batch: "b", results: [] },
			"POST changes/batch/b/revert": { batch: "u", undone: 1 },
		})
		const client = new QueryClient()
		await publish(client, { resource: "uma", id: 281, body: { version: uma.version, fields: { name: "Renamed" } } })
		await deleteRecord(client, "uma", 5, 1)
		expect(await undoLastWrite(client)).toEqual({ ok: false, message: "A delete can't be undone." })
		// A batch (PR 12) goes back as one: the whole batch, never the save before it.
		await runBatch(client, [{ op: "update", resource: "uma", id: 281, body: { fields: {} } }])
		expect(await undoLastWrite(client)).toMatchObject({ ok: true })
		expect(calls("POST", "/changes/batch/b/revert")).toHaveLength(1)
		expect(calls("POST", "/changes/77/revert")).toHaveLength(0)
	})

	it("waits while a form holds unsaved edits", async () => {
		routes({ "PATCH uma/281": { ...uma, saved_change: 77 } })
		const client = new QueryClient()
		await publish(client, { resource: "uma", id: 281, body: { version: uma.version, fields: { name: "Renamed" } } })
		const form = Symbol("form")
		setFormUnsaved(form, true)
		expect(await undoLastWrite(client)).toEqual({ ok: false, message: "Save or discard your edits first." })
		setFormUnsaved(form, false)
	})

	it("does nothing at all when this tab has written nothing", async () => {
		expect(await undoLastWrite(new QueryClient())).toBeNull()
	})
})
