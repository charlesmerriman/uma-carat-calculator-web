/**
 * Admin mode's editor (components/admin/form/): the draft that holds an
 * editor's changes, and the form drawn from a record's schema. The records
 * are real API answers (fixtures/siteAdmin/, dumped from the engine), so a
 * renamed key or a changed shape fails here.
 *
 * What matters: a draft holds only what differs and saves only that, with the
 * version it was read at; the API's refusals land under the field or row they
 * name; and a 409 offers "Reload theirs" or "Keep mine", the latter saving
 * the same edit over the newer version.
 */
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { MemoryRouter } from "react-router-dom"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { RecordForm } from "../components/admin/form/RecordForm"
import {
	EMPTY_DRAFT,
	addRow,
	errorsByKey,
	isDirty,
	rebase,
	setField,
	setNewRowField,
	setRowField,
	toSaveBody,
	toggleRemove,
} from "../components/admin/form/draft"
import type { AdminRecord } from "../types/siteAdmin"
import BANNER from "./fixtures/siteAdmin/record_bannertimeline.json"
import FAQ from "./fixtures/siteAdmin/record_faqcategory.json"
import IMPACT from "./fixtures/siteAdmin/impact_bannertimeline.json"
import INVALID from "./fixtures/siteAdmin/invalid_clubrank.json"
import { formatDate, formatTime } from "../utils/dateFormat"

const banner = BANNER as unknown as AdminRecord
const faq = FAQ as unknown as AdminRecord
const firstBanner = banner.rows.uma_banners[0]

describe("the draft", () => {
	it("holds only what differs, and nothing once set back", () => {
		let draft = setField(banner, EMPTY_DRAFT, "name", "Renamed")
		expect(draft.fields).toEqual({ name: "Renamed" })
		draft = setField(banner, draft, "name", banner.values.name)
		expect(isDirty(draft)).toBe(false)
	})

	it("becomes a save body with the version, the fields and the rows", () => {
		let draft = setField(banner, EMPTY_DRAFT, "global_start_date", "2026-12-01T22:00:00Z")
		draft = setRowField(banner, draft, "uma_banners", firstBanner.id, "is_recommended", true)
		draft = addRow(draft, "support_banners")
		const key = draft.rows.support_banners.add[0].key
		draft = setNewRowField(draft, "support_banners", key, "name", "A new banner")
		const body = toSaveBody(banner, draft)
		expect(body).toEqual({
			version: banner.version,
			fields: { global_start_date: "2026-12-01T22:00:00Z" },
			inlines: {
				uma_banners: { change: [{ id: firstBanner.id, fields: { is_recommended: true } }] },
				support_banners: { add: [{ fields: { name: "A new banner" } }] },
			},
		})
	})

	it("removing a row drops its edits, and removing again keeps it", () => {
		let draft = setRowField(banner, EMPTY_DRAFT, "uma_banners", firstBanner.id, "free_pulls", 10)
		draft = toggleRemove(draft, "uma_banners", firstBanner.id)
		expect(toSaveBody(banner, draft).inlines).toEqual({ uma_banners: { delete: [firstBanner.id] } })
		draft = toggleRemove(draft, "uma_banners", firstBanner.id)
		expect(isDirty(draft)).toBe(false)
	})

	it("carries onto a newer copy, dropping rows that are gone", () => {
		let draft = setField(banner, EMPTY_DRAFT, "name", "Mine")
		draft = toggleRemove(draft, "uma_banners", firstBanner.id)
		const theirs: AdminRecord = { ...banner, version: "newer", rows: { ...banner.rows, uma_banners: [] } }
		const mine = rebase(draft, theirs)
		expect(toSaveBody(theirs, mine)).toEqual({ version: "newer", fields: { name: "Mine" } })
	})

	it("puts each refusal under what it names", () => {
		let draft = addRow(EMPTY_DRAFT, "items")
		const key = draft.rows.items.add[0].key
		draft = setNewRowField(draft, "items", key, "slug", "x")
		const errors = errorsByKey(
			[
				{ path: "fields.name", message: "Required." },
				{ path: "inlines.items.12.question", message: "Too long." },
				{ path: "inlines.items.new.0.slug", message: "Taken." },
				{ path: "", message: "Refused." },
			],
			draft,
		)
		expect(errors.get("name")).toEqual(["Required."])
		expect(errors.get("items.12.question")).toEqual(["Too long."])
		expect(errors.get(`items.${key}.slug`)).toEqual(["Taken."])
		expect(errors.get("")).toEqual(["Refused."])
	})
})

describe("RecordForm", () => {
	const fetchMock = vi.fn()
	// "What this save changes" is asked half a second after an edit. On a busy
	// machine that lands in the middle of a save test, so it has its own mock and
	// can never take the answer meant for the save.
	const impactMock = vi.fn()

	beforeEach(() => {
		fetchMock.mockReset()
		impactMock.mockReset().mockImplementation(async () => answer(404, {}))
		vi.stubGlobal("fetch", (url: string, init?: RequestInit) =>
			String(url).endsWith("/impact") ? impactMock(url, init) : fetchMock(url, init))
	})
	afterEach(() => {
		vi.unstubAllGlobals()
	})

	const answer = (status: number, body: unknown) =>
		({ ok: status < 400, status, json: async () => body }) as unknown as Response

	function renderForm(record: AdminRecord) {
		const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
		return render(
			<QueryClientProvider client={client}>
				<MemoryRouter>
					<RecordForm record={record} />
				</MemoryRouter>
			</QueryClientProvider>,
		)
	}

	it("draws the Django admin page's sections and fields", () => {
		renderForm(banner)
		expect(screen.getByRole("heading", { name: "JP server dates (always known)" })).toBeInTheDocument()
		// A date and time is edited in UTC and says so.
		expect(screen.getByLabelText("Jp start date")).toHaveValue("2026-09-30T22:00")
		expect(screen.getAllByText("UTC").length).toBeGreaterThan(0)
		// The inline rows, by their own label.
		expect(screen.getByRole("heading", { name: "Uma banners" })).toBeInTheDocument()
		expect(screen.getByRole("button", { name: "Save" })).toBeDisabled()
	})

	it("saves only the edited field, with the version", async () => {
		fetchMock.mockResolvedValueOnce(answer(200, { ...banner, values: { ...banner.values, name: "Renamed" }, version: "v2" }))
		renderForm(banner)
		fireEvent.change(screen.getByLabelText(/^Name/), { target: { value: "Renamed" } })
		fireEvent.click(screen.getByRole("button", { name: "Save" }))
		await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1))
		const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit]
		expect(url).toMatch(new RegExp(`/site-admin/bannertimeline/${banner.id}$`))
		expect(init.method).toBe("PATCH")
		expect(JSON.parse(init.body as string)).toEqual({ version: banner.version, fields: { name: "Renamed" } })
		expect(await screen.findByText("Saved")).toBeInTheDocument()
	})

	it("shows a refusal under its field", async () => {
		fetchMock.mockResolvedValueOnce(answer(INVALID.status, { ...INVALID.body, errors: [{ path: "fields.name", message: "Enter a name." }] }))
		renderForm(banner)
		fireEvent.change(screen.getByLabelText(/^Name/), { target: { value: "" } })
		fireEvent.click(screen.getByRole("button", { name: "Save" }))
		expect(await screen.findByRole("alert")).toHaveTextContent("Enter a name.")
	})

	it("on a conflict, Keep mine saves the edit over the newer version", async () => {
		const theirs = { ...banner, version: "theirs", changes: [{ ...(banner.changes?.[0] ?? {}), by: "user_b2", id: 9 }] }
		fetchMock
			.mockResolvedValueOnce(answer(409, { error: "Someone changed this since you opened it.", errors: [], current: theirs }))
			.mockResolvedValueOnce(answer(200, { ...theirs, version: "v3" }))
		renderForm(banner)
		fireEvent.change(screen.getByLabelText(/^Name/), { target: { value: "Mine" } })
		fireEvent.click(screen.getByRole("button", { name: "Save" }))
		expect(await screen.findByText("user_b2 changed this while you were editing.")).toBeInTheDocument()
		// findBy: on a slow CI runner the button can land a render after the message.
		fireEvent.click(await screen.findByRole("button", { name: "Keep mine" }))
		await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2))
		const second = JSON.parse((fetchMock.mock.calls[1] as [string, RequestInit])[1].body as string)
		expect(second).toEqual({ version: "theirs", fields: { name: "Mine" } })
	})

	it("asks before removing rows that take other records with them", async () => {
		const preview = { counts: [{ label: "user planned banners", count: 3 }], total: 4, others: 3, players: 2, protected: [], blocked: [] }
		fetchMock
			.mockResolvedValueOnce(answer(409, { error: "Removing those rows removes other records too.", errors: [], code: "confirm_removals", preview }))
			.mockResolvedValueOnce(answer(200, banner))
		renderForm(banner)
		fireEvent.click(screen.getByRole("button", { name: `Remove ${firstBanner.label}` }))
		fireEvent.click(screen.getByRole("button", { name: "Save" }))
		expect(await screen.findByText("Planned by 2 players.")).toBeInTheDocument()
		fireEvent.click(await screen.findByRole("button", { name: "Remove them" }))
		await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2))
		const second = JSON.parse((fetchMock.mock.calls[1] as [string, RequestInit])[1].body as string)
		expect(second.confirm_removals).toBe(3)
		expect(second.inlines).toEqual({ uma_banners: { delete: [firstBanner.id] } })
	})

	it("shows a window's sources as links, and edits its other links as rows", async () => {
		fetchMock.mockResolvedValueOnce(answer(200, banner))
		renderForm(banner)
		const jp = within(screen.getByRole("list", { name: "Sources" })).getByRole("link", { name: "JP source" })
		expect(jp).toHaveAttribute("href", "https://umamusume.jp/news/detail.php?id=1234")
		expect(jp).toHaveAttribute("target", "_blank")
		const rows = screen.getByRole("group", { name: "Other sources" })
		expect(within(rows).getByLabelText("Link 1 label")).toHaveValue("Global X post")
		// A blank row is on screen while it is filled, and never sent.
		fireEvent.click(screen.getByRole("button", { name: "Add a link" }))
		expect(within(rows).getByLabelText("Link 2 address")).toHaveValue("")
		fireEvent.change(within(rows).getByLabelText("Link 1 label"), { target: { value: "Global post" } })
		expect(within(rows).getByLabelText("Link 2 address")).toBeInTheDocument()
		fireEvent.click(screen.getByRole("button", { name: "Save" }))
		await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1))
		const body = JSON.parse((fetchMock.mock.calls[0] as [string, RequestInit])[1].body as string)
		expect(body.fields).toEqual({ extra_links: [{ label: "Global post", url: "https://x.com/umamusume_eng/status/1" }] })
	})

	it("fills an empty Global source in from the JP article, to be looked at before saving", async () => {
		fetchMock.mockResolvedValueOnce(answer(200, banner))
		const from = (jp: string, global = "") => ({ ...banner, values: { ...banner.values, jp_link: jp, global_link: global } })
		const { unmount } = renderForm(from("https://example.com/news/936"))
		expect(screen.queryByRole("button", { name: "Fill in the Global link" })).toBeNull()
		unmount()
		const written = renderForm(from("https://umapyoi.net/news/936", "https://umamusume.com/news/1"))
		expect(screen.queryByRole("button", { name: "Fill in the Global link" })).toBeNull()
		written.unmount()

		renderForm(from("https://umapyoi.net/news/936?lang=en"))
		fireEvent.click(screen.getByRole("button", { name: "Fill in the Global link" }))
		expect(screen.getByLabelText("Global source")).toHaveValue("https://umapyoi.net/en/news/936")
		expect(screen.getByRole("link", { name: "Open the Global link" })).toHaveAttribute("href", "https://umapyoi.net/en/news/936")
		expect(fetchMock).not.toHaveBeenCalled()
		fireEvent.click(screen.getByRole("button", { name: "Save" }))
		await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1))
		const body = JSON.parse((fetchMock.mock.calls[0] as [string, RequestInit])[1].body as string)
		expect(body.fields).toEqual({ global_link: "https://umapyoi.net/en/news/936" })
	})

	it("draws no source that isn't a web address", () => {
		renderForm({ ...banner, sources: [{ label: "Bad", url: "javascript:alert(1)" }, { label: "Good", url: "https://example.com/" }] })
		expect(screen.queryByRole("link", { name: "Bad" })).toBeNull()
		expect(screen.getByRole("link", { name: "Good" })).toBeInTheDocument()
	})

	it("says what the save would change once the edits settle", async () => {
		impactMock.mockImplementation(async () => answer(200, IMPACT.answer))
		renderForm(banner)
		fireEvent.change(screen.getByLabelText("Schedule offset (days)"), { target: { value: "3" } })
		const region = await screen.findByRole("region", { name: "What this save changes" }, { timeout: 2000 })
		const [url, init] = impactMock.mock.calls[0] as [string, RequestInit]
		expect(url).toMatch(new RegExp(`/site-admin/bannertimeline/${banner.id}/impact$`))
		expect(JSON.parse(init.body as string)).toEqual({ fields: { schedule_offset_days: 3 }, inlines: {} })
		// The real answer moved 12 rows here; eight are listed.
		expect(within(region).getByText("12 windows and events move")).toBeInTheDocument()
		expect(within(region).getByText("and 4 more")).toBeInTheDocument()
		const [first] = IMPACT.answer.dates
		expect(within(region).getByText(`${first.label}: starts ${formatDate(first.before.start)} → ${formatDate(first.after.start)}`)).toBeInTheDocument()
		// A post that was outside the bot's window and now falls inside it.
		const entering = IMPACT.answer.bot.find((moment) => moment.before === null && moment.after)
		expect(entering).toBeDefined()
		const when = `${formatDate(entering?.after)} ${formatTime(entering?.after)}`
		expect(within(region).getByText(`The bot will post "tomorrow" for ${entering?.name} on ${when}.`)).toBeInTheDocument()
	})

	it("takes a newer copy from outside, unless there are edits to lose", () => {
		const client = new QueryClient()
		const view = (record: AdminRecord) => (
			<QueryClientProvider client={client}>
				<MemoryRouter>
					<RecordForm record={record} />
				</MemoryRouter>
			</QueryClientProvider>
		)
		const { rerender } = render(view(banner))
		// An undo rewrote the record: the form shows it.
		rerender(view({ ...banner, version: "v2", values: { ...banner.values, name: "Theirs" } }))
		expect(screen.getByLabelText(/^Name/)).toHaveValue("Theirs")
		fireEvent.change(screen.getByLabelText(/^Name/), { target: { value: "Mine" } })
		rerender(view({ ...banner, version: "v3", values: { ...banner.values, name: "Newer" } }))
		expect(screen.getByLabelText(/^Name/)).toHaveValue("Mine")
	})

	it("adds an inline row", () => {
		renderForm(faq)
		const before = screen.getAllByRole("row").length
		fireEvent.click(screen.getByRole("button", { name: "Add a row" }))
		expect(screen.getAllByRole("row").length).toBe(before + 1)
		expect(screen.getByRole("button", { name: "Save" })).not.toBeDisabled()
	})
})
