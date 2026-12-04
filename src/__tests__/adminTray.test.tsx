/**
 * The changes tray (notes/admin-mode-plan.md, PR 14): edits set aside with
 * "Add to changes", kept on the device per account, reopened where they were
 * left, published as ONE batch that Ctrl+Z undoes as one, and refused whole
 * (the moved record marked) when a record changed since. Only content waits
 * there. Records are real API answers (fixtures/siteAdmin/).
 */
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { MemoryRouter } from "react-router-dom"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { ChangesTray } from "../components/admin/ChangesTray"
import { RecordForm } from "../components/admin/form/RecordForm"
import { EMPTY_DRAFT, setField } from "../components/admin/form/draft"
import { clearAdminFlags } from "../services/adminModeStore"
import { addToTray, bindTray, currentTray, resetTrayForTests } from "../services/adminTray"
import { resetPreviewsForTests } from "../services/adminPreviewStore"
import { undoLastWrite } from "../services/siteAdminQueries"
import type { AdminRecord } from "../types/siteAdmin"
import BANNER from "./fixtures/siteAdmin/record_bannertimeline.json"
import SCHEMA from "./fixtures/siteAdmin/schema.json"

const banner = BANNER as unknown as AdminRecord
const fetchMock = vi.fn()
const answer = (status: number, body: unknown) => ({ ok: status < 400, status, json: async () => body }) as unknown as Response

function routes(extra: Record<string, () => Response> = {}, schema: unknown = SCHEMA) {
	fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
		const path = new URL(url, "http://api.test").pathname.replace(/^.*\/site-admin\//, "")
		const key = `${init?.method ?? "GET"} ${path}`
		if (key in extra) return extra[key]()
		if (path === "schema") return answer(200, schema)
		if (path.endsWith("/impact")) return answer(200, { dates: [], bot: [], removes: null, notes: [] })
		return answer(404, { error: "Not found." })
	})
}

const calls = (method: string, suffix: string) =>
	fetchMock.mock.calls.filter(([url, init]) => ((init as RequestInit | undefined)?.method ?? "GET") === method && String(url).endsWith(suffix))

function renderIn(element: React.ReactNode, schema: unknown = SCHEMA) {
	const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
	// The schema the panel and the window load first; the form reads it from here.
	client.setQueryData(["site-admin", "schema"], schema)
	const view = render(
		<QueryClientProvider client={client}>
			<MemoryRouter>{element}</MemoryRouter>
		</QueryClientProvider>,
	)
	return { client, ...view }
}

/** One set-aside edit of the window fixture, renamed. */
function trayed(name: string, id = banner.id as number) {
	const draft = setField(banner, EMPTY_DRAFT, "name", name)
	return { resource: "bannertimeline", id, label: banner.label, body: { version: banner.version, fields: { name } }, draft, pictures: {}, previews: [] }
}

beforeEach(() => {
	fetchMock.mockReset()
	vi.stubGlobal("fetch", fetchMock)
	localStorage.clear()
	clearAdminFlags()
	resetTrayForTests()
	resetPreviewsForTests()
	bindTray("user_a")
	routes()
})
afterEach(() => {
	resetTrayForTests()
	vi.unstubAllGlobals()
})

describe("Add to changes", () => {
	it("sets the edit aside with its version, reads In changes, and reopening starts from it", async () => {
		const { unmount } = renderIn(<RecordForm record={banner} />)
		fireEvent.change(screen.getByLabelText(/^Name/), { target: { value: "Set aside" } })
		fireEvent.click(await screen.findByRole("button", { name: "Add to changes" }))
		expect(screen.getByText("In changes")).toBeInTheDocument()
		expect(currentTray()).toHaveLength(1)
		expect(currentTray()[0].body).toEqual({ version: banner.version, fields: { name: "Set aside" } })
		// The tray lists the field by its own name, never its key.
		expect(currentTray()[0].fieldLabels).toEqual([banner.fields.name.label])
		unmount()
		renderIn(<RecordForm record={banner} />)
		expect(screen.getByLabelText(/^Name/)).toHaveValue("Set aside")
		expect(screen.getByText("In changes")).toBeInTheDocument()
	})

	it("is never offered on a table behind the code", async () => {
		const schema = { ...SCHEMA, resources: SCHEMA.resources.map((item) => (item.name === "bannertimeline" ? { ...item, tier: "B" } : item)) }
		renderIn(<RecordForm record={banner} />, schema)
		fireEvent.change(screen.getByLabelText(/^Name/), { target: { value: "Changed" } })
		expect(screen.getByText("Unsaved changes")).toBeInTheDocument()
		expect(screen.queryByRole("button", { name: "Add to changes" })).toBeNull()
	})
})

describe("an edit set aside before someone else saved", () => {
	it("is never applied quietly: the form says so, and the editor chooses", async () => {
		act(() => addToTray({ ...trayed("Mine"), body: { version: "older", fields: { name: "Mine" } } }))
		renderIn(<RecordForm record={banner} />)
		expect(screen.getByRole("alert")).toHaveTextContent("This changed since you set your edit aside.")
		expect(screen.getByLabelText(/^Name/)).toHaveValue(banner.values.name as string)
		fireEvent.click(screen.getByRole("button", { name: "Use my edit" }))
		expect(screen.getByLabelText(/^Name/)).toHaveValue("Mine")
		expect(screen.getByText("Unsaved changes")).toBeInTheDocument()
		// Setting it aside again takes the current version.
		fireEvent.click(await screen.findByRole("button", { name: "Add to changes" }))
		expect(currentTray()[0].body.version).toBe(banner.version)
	})
})

describe("the tray on the device", () => {
	it("is each account's own, and survives a reload", () => {
		act(() => addToTray(trayed("Kept")))
		resetTrayForTests()
		act(() => bindTray("user_a"))
		expect(currentTray().map((edit) => edit.body.fields?.name)).toEqual(["Kept"])
		act(() => bindTray("user_b"))
		expect(currentTray()).toEqual([])
	})
})

describe("Drop all", () => {
	it("asks once in its own words, then empties the tray", () => {
		act(() => {
			addToTray(trayed("First"))
			addToTray(trayed("Second", 999))
		})
		renderIn(<ChangesTray />)
		fireEvent.click(screen.getByRole("button", { name: "Drop all" }))
		// One press drops nothing.
		expect(currentTray()).toHaveLength(2)
		fireEvent.click(screen.getByRole("button", { name: "Drop all 2?" }))
		expect(currentTray()).toEqual([])
	})
})

describe("Undo beside Saved", () => {
	it("undoes the save the form just made, through the tab's own undo", async () => {
		const saved = { ...banner, version: "v2", values: { ...banner.values, name: "Renamed" }, saved_change: 41 }
		routes({
			[`PATCH ${banner.resource}/${banner.id}`]: () => answer(200, saved),
			"POST changes/41/revert": () => answer(200, { id: 42 }),
		})
		renderIn(<RecordForm record={banner} />)
		// Nothing to undo before a save.
		expect(screen.queryByRole("button", { name: "Undo" })).toBeNull()
		fireEvent.change(screen.getByLabelText(/^Name/), { target: { value: "Renamed" } })
		fireEvent.click(screen.getByRole("button", { name: "Save" }))
		// Enabled once the save has settled: the button can be drawn a moment before, and a press then does nothing.
		await waitFor(() => expect(screen.getByRole("button", { name: "Undo" })).toBeEnabled())
		fireEvent.click(screen.getByRole("button", { name: "Undo" }))
		await waitFor(() => expect(calls("POST", "/changes/41/revert")).toHaveLength(1))
		await waitFor(() => expect(screen.queryByRole("button", { name: "Undo" })).toBeNull())
	})
})

describe("Publish all", () => {
	it("sends every edit as one batch, empties the tray, and Ctrl+Z undoes it as one", async () => {
		routes({
			"POST batch": () => answer(200, { batch: "abc", results: [] }),
			"POST changes/batch/abc/revert": () => answer(200, { batch: "u", undone: 2 }),
		})
		act(() => {
			addToTray(trayed("First"))
			addToTray(trayed("Second", 999))
		})
		const { client } = renderIn(<ChangesTray />)
		fireEvent.click(screen.getByRole("button", { name: "Publish all" }))
		await waitFor(() => expect(currentTray()).toEqual([]))
		const [, init] = calls("POST", "/site-admin/batch")[0] as [string, RequestInit]
		expect(JSON.parse(init.body as string).writes).toEqual([
			{ op: "update", resource: "bannertimeline", id: banner.id, body: { version: banner.version, fields: { name: "First" } } },
			{ op: "update", resource: "bannertimeline", id: 999, body: { version: banner.version, fields: { name: "Second" } } },
		])
		expect(await undoLastWrite(client)).toMatchObject({ ok: true })
		expect(calls("POST", "/changes/batch/abc/revert")).toHaveLength(1)
	})

	it("writes nothing when a record moved on, and marks that one", async () => {
		routes({ "POST batch": () => answer(409, { error: "Someone changed this since you opened it.", index: 1 }) })
		act(() => {
			addToTray(trayed("First"))
			addToTray(trayed("Second", 999))
		})
		renderIn(<ChangesTray />)
		fireEvent.click(screen.getByRole("button", { name: "Publish all" }))
		expect(await screen.findByText("Nothing was published: one record changed since you set its edit aside.")).toBeInTheDocument()
		expect(currentTray().map((edit) => Boolean(edit.moved))).toEqual([false, true])
		const items = screen.getAllByRole("listitem")
		expect(within(items[1]).getByText("Changed since you opened it")).toBeInTheDocument()
	})
})
