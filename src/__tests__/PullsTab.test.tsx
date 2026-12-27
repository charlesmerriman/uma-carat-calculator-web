import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { MemoryRouter } from "react-router-dom"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { TestQueryProvider } from "../test/TestQueryProvider"
import type { CatalogueSupportCard, CatalogueUma } from "../types/pvpTeam"
import type { GameGacha, PullRecord, PullRecordContent } from "../types/pullRecord"

/**
 * The Collection's Pulls tab: the rows, each kind of form, what Save sends,
 * and that nothing typed is lost or saved by accident. The sums and the list
 * are pullHistory.test.ts; the rules on a record are the API's tests. Every
 * banner and card is made up.
 */

const UMAS = [
	{ id: 1, name: "Uma One", game_id: 190101, rarity: 3, on_global: true, image: null, portrait: null },
	{ id: 2, name: "Uma Two", game_id: 190201, rarity: 2, on_global: true, image: null, portrait: null },
] as CatalogueUma[]
const CARDS = [
	{ id: 9, name: "Card Nine", game_id: 30900, rarity: 3, title: "Rate-up", on_global: true, image: null, card_type: "speed" },
	{ id: 10, name: "Card Ten", game_id: 30901, rarity: 3, title: "Old one", on_global: true, image: null, card_type: "wit" },
] as CatalogueSupportCard[]

const gacha = (id: number, extra: Partial<GameGacha> = {}): GameGacha => ({
	id, kind: "rate_up", card_type: "support", title: `Scout ${id}`, starts_at: "2026-05-10T22:00:00Z", ends_at: "2026-05-20T21:59:59Z",
	once_only: false, pull_cost: 150, daily_cost: 50, featured: [30900], banner_uma: null, banner_support: null, ...extra,
})
const GACHAS = [
	gacha(30010, { banner_support: 7 }),
	gacha(50001, { kind: "paid_once", card_type: "uma", title: "Paid scout", starts_at: "2026-04-01T22:00:00Z", once_only: true, daily_cost: 0, featured: [] }),
	gacha(20001, { kind: "ticket", card_type: "uma", title: "Ticket scout", starts_at: null, ends_at: null, pull_cost: 0, daily_cost: 0, featured: [] }),
]

vi.mock("../hooks/usePvpCatalogue", () => ({
	usePvpCatalogue: () => ({ status: "ready", catalogue: { umas: UMAS, support_cards: CARDS, skills: [] } }),
}))
vi.mock("../services/CalculatorContext", () => ({
	useCalculatorData: () => ({
		umaBannerData: [],
		supportBannerData: [{ id: 7, name: "Site banner", support_cards: [], banner_timeline: { start_date: "2026-05-10T22:00:00Z" } }],
		anniversaryEventData: [
			{
				id: 1, name: "1st Anniversary", start_date: "2026-03-01T22:00:00Z", main_start_date: "2026-03-01T22:00:00Z", end_date: "2026-03-20T21:59:59Z",
				products: [{ id: 12, product_type: "support_selector", name: "SSR Selector", opens_at: "2026-03-01T22:00:00Z" }],
			},
		],
		userPlannedPurchaseData: [{ id: 1, product: 12, quantity: 1, target_support: 10 }],
	}),
}))

const { PullsTab } = await import("../components/collection/pulls/PullsTab")
const { beforeStretch } = await import("../components/collection/pulls/stretch")

let records: PullRecord[]
let sent: Array<{ method: string; path: string; body: PullRecordContent | null }>
let refusal: string | null

const record = (extra: Partial<PullRecord>): PullRecord => ({
	gacha: null, product: null, full_price_pulls: 0, daily_pulls: 0, free_pulls: 0, ticket_pulls: 0, cards: [], source: "hand", carats: null, updated_at: "2026-06-01T00:00:00Z", ...extra,
})

beforeEach(() => {
	records = []
	sent = []
	refusal = null
	vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
		const path = new URL(url, "http://api").pathname
		const method = init?.method ?? "GET"
		if (path === "/game-gachas") return new Response(JSON.stringify({ gachas: GACHAS }))
		if (method === "GET") return new Response(JSON.stringify({ records }))
		const body = init?.body ? (JSON.parse(String(init.body)) as PullRecordContent) : null
		sent.push({ method, path, body })
		if (refusal) return new Response(JSON.stringify({ error: refusal }), { status: 400 })
		if (method === "DELETE") return new Response(null, { status: 204 })
		const [, , kind, id] = path.split("/")
		return new Response(JSON.stringify(record({ ...body, [kind]: Number(id) })))
	})
})
afterEach(() => vi.unstubAllGlobals())

const show = (search = "?tab=pulls") =>
	render(
		<MemoryRouter initialEntries={[`/app/collection${search}`]}>
			<TestQueryProvider>
				<PullsTab />
			</TestQueryProvider>
		</MemoryRouter>
	)
const row = (name: string) => screen.getByRole("button", { name: new RegExp(name) }).closest("li") as HTMLElement
const open = async (name: string) => {
	fireEvent.click(await screen.findByRole("button", { name: new RegExp(name) }))
	return within(row(name))
}
const type = (field: HTMLElement, value: string) => fireEvent.change(field, { target: { value } })

describe("Download", () => {
	it("saves the records as a file, once there is one", async () => {
		const openMenu = async () => fireEvent.click(await screen.findByRole("button", { name: "More list actions" }))
		const page = show()
		await openMenu()
		expect(screen.getByRole("button", { name: "Download" })).toBeDisabled()
		page.unmount()
		records = [record({ gacha: 30010, full_price_pulls: 60 })]
		const made: Blob[] = []
		vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: (blob: Blob) => (made.push(blob), "blob:x"), revokeObjectURL: () => {} }))
		const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
			expect(this.download).toMatch(/^uma-pulls-\d{4}-\d{2}-\d{2}-\d{4}\.csv$/)
		})
		show()
		await openMenu()
		fireEvent.click(screen.getByRole("button", { name: "Download" }))
		expect(click).toHaveBeenCalledTimes(1)
		click.mockRestore()
		expect(await made[0].text()).toContain("Site banner,,Support card,")
	})
})

describe("the rows", () => {
	it("names a banner as the site does, or as the game does, and shows what was recorded", async () => {
		records = [record({ gacha: 30010, full_price_pulls: 60, daily_pulls: 4, free_pulls: 10, ticket_pulls: 20, cards: [{ card: 30900, pulled: 1, exchanged: 1 }] })]
		show()
		expect(await screen.findByText("Site banner")).toBeInTheDocument()
		expect(screen.getByText("Paid scout")).toBeInTheDocument()
		expect(screen.getByRole("heading", { name: "No date" })).toBeInTheDocument()
		expect(within(row("Site banner")).getByText("94")).toBeInTheDocument()
		expect(within(row("Site banner")).getByTitle("Card Nine ×2")).toBeInTheDocument()
		// The totals: 60 x 150 + 4 x 50 carats, two SSRs.
		expect(screen.getByText("9,200")).toBeInTheDocument()
	})

	it("filters, and keeps an open form on screen whatever the filter", async () => {
		show()
		await open("Site banner")
		fireEvent.click(screen.getByRole("button", { name: "Tickets" }))
		expect(screen.getByText("Ticket scout")).toBeInTheDocument()
		expect(screen.getByRole("group", { name: "Site banner" })).toBeInTheDocument()
		expect(screen.queryByText("Paid scout")).not.toBeInTheDocument()
	})

	it("opens the banner a link names", async () => {
		show("?tab=pulls&banner=50001")
		expect(await screen.findByRole("checkbox", { name: "Pulled" })).toBeInTheDocument()
		expect(sent).toEqual([])
	})

	it("opens a planner row's banner with its pulls so far, which no other count adds to", async () => {
		show("?tab=pulls&banner=support-7&pulls=40")
		const form = within((await screen.findByRole("button", { name: "Save" })).closest("li") as HTMLElement)
		expect(form.getByRole("heading", { name: "Site banner" })).toBeInTheDocument()
		expect(form.getByRole("spinbutton", { name: "Full price" })).toHaveValue("40")
		type(form.getByRole("spinbutton", { name: "Tickets" }), "10")
		expect(form.getByText("40 pulls · 4,500 carats")).toBeInTheDocument()
		// Typed by hand, the full price is the player's own and is left alone after.
		type(form.getByRole("spinbutton", { name: "Full price" }), "60")
		type(form.getByRole("spinbutton", { name: "Free" }), "5")
		expect(form.getByRole("spinbutton", { name: "Full price" })).toHaveValue("60")
		expect(sent).toEqual([])
	})

	it("shows the saved record, not the planner's number, when there is one", async () => {
		records = [record({ gacha: 30010, full_price_pulls: 40 })]
		show("?tab=pulls&banner=support-7&pulls=30")
		expect(await screen.findByRole("spinbutton", { name: "Full price" })).toHaveValue("40")
		expect(screen.getByRole("button", { name: "Save" })).toBeDisabled()
	})
})

describe("tiles or rows", () => {
	const view = (name: string) => screen.getByRole("button", { name })
	const names = () => screen.getAllByRole("listitem").map((item) => item.textContent)
	const media = window.matchMedia
	afterEach(() => {
		window.matchMedia = media
		const tiles = screen.queryByRole("button", { name: "Tiles" })
		if (tiles) fireEvent.click(tiles)
	})

	it("switches in place: the same order, and an open form with what was typed", async () => {
		show()
		const form = await open("Site banner")
		const search = form.getByRole("searchbox")
		type(search, "old one")
		const before = names()
		expect(view("Tiles")).toHaveAttribute("aria-pressed", "true")
		fireEvent.click(view("Rows"))
		expect(view("Rows")).toHaveAttribute("aria-pressed", "true")
		expect(localStorage.getItem("uma-pulls-view")).toBe("rows")
		expect(names()).toEqual(before)
		expect(search).toBeInTheDocument()
		expect(search).toHaveValue("old one")
		fireEvent.click(form.getByRole("button", { name: "Add Card Ten (Old one)" }))
		fireEvent.click(view("Tiles"))
		expect(form.getByRole("group", { name: "Card Ten, pulled" })).toHaveTextContent("1")
		expect(localStorage.getItem("uma-pulls-view")).toBeNull()
	})

	it("has nothing to switch where the tiles are one column, and draws tiles there whatever was picked", async () => {
		const wide = show()
		fireEvent.click(await screen.findByRole("button", { name: "Rows" }))
		wide.unmount()
		window.matchMedia = (query) => ({ ...media(query), matches: query.includes("max-width") })
		const { container, unmount } = show()
		expect(await screen.findByText("Site banner")).toBeInTheDocument()
		expect(screen.queryByRole("group", { name: "View" })).not.toBeInTheDocument()
		expect(container.querySelector("[data-view]")).toHaveAttribute("data-view", "tiles")
		unmount()
		window.matchMedia = media
		show()
		expect(await screen.findByRole("button", { name: "Rows" })).toHaveAttribute("aria-pressed", "true")
	})

	it("keeps the banner at the top of the screen there, animated or not", () => {
		const scroller = document.createElement("div")
		scroller.style.overflowY = "auto"
		scroller.innerHTML = `<div data-view="tiles">${"<p data-stretch-item><b data-stretch='box'></b></p>".repeat(3)}</div>`
		document.body.append(scroller)
		Object.defineProperties(scroller, { scrollHeight: { value: 2000 }, clientHeight: { value: 500 } })
		const list = scroller.firstElementChild as HTMLElement
		const animate = vi.fn()
		// Each item `tall` px, the page scrolled: the second starts at 40, the first is above the screen.
		let tall = 100
		scroller.scrollTop = 60
		const box = (at: number) => () => new DOMRect(0, at * tall - scroller.scrollTop, 300, tall)
		;[...list.children].forEach((item, at) => {
			item.getBoundingClientRect = box(at)
			const part = item.firstElementChild as HTMLElement
			Object.assign(part, { getBoundingClientRect: box(at), animate, getAnimations: () => [] })
		})
		Object.assign(list, { getBoundingClientRect: () => new DOMRect(0, 0, 300, 3 * tall), animate, getAnimations: () => [] })
		const still = beforeStretch(list, 0)
		tall = 250
		still(false)
		expect(scroller.scrollTop).toBe(210)
		expect(animate).not.toHaveBeenCalled()
		const moving = beforeStretch(list, 0)
		tall = 100
		moving(true)
		expect(scroller.scrollTop).toBe(60)
		expect(animate).toHaveBeenCalledWith([{ inset: "0px 0px -150px 0px" }, { inset: "0px" }], expect.anything())
		scroller.remove()
	})
})

describe("the forms", () => {
	it("saves an ordinary banner whole, only when Save is pressed", async () => {
		show()
		const form = await open("Site banner")
		type(form.getByRole("spinbutton", { name: "Full price" }), "60")
		type(form.getByRole("spinbutton", { name: "Daily" }), "4")
		expect(form.getByText("64 pulls · 9,200 carats")).toBeInTheDocument()
		fireEvent.click(form.getByRole("button", { name: "Add Card Nine (Rate-up)" }))
		fireEvent.click(form.getByRole("button", { name: "Card Nine, exchanged: one more" }))
		expect(sent).toEqual([])
		fireEvent.click(form.getByRole("button", { name: "Save" }))
		await waitFor(() => expect(screen.queryByRole("button", { name: "Save" })).not.toBeInTheDocument())
		expect(sent).toEqual([
			{
				method: "PUT",
				path: "/pull-records/gacha/30010",
				body: { full_price_pulls: 60, daily_pulls: 4, free_pulls: 0, ticket_pulls: 0, cards: [{ card: 30900, pulled: 1, exchanged: 1 }] },
			},
		])
		// Its first card moves it to the grid of what the player got: a new tile, which has the focus.
		const tile = screen.getByRole("button", { name: /Site banner/ })
		expect(within(tile).getByText("64")).toBeInTheDocument()
		expect(within(tile).getByTitle("Card Nine ×2")).toBeInTheDocument()
		await waitFor(() => expect(tile).toHaveFocus())
	})

	it("adds any card that was out through the search", async () => {
		show()
		const form = await open("Site banner")
		type(form.getByRole("searchbox"), "old one")
		fireEvent.click(form.getByRole("button", { name: "Add Card Ten (Old one)" }))
		expect(form.getByRole("group", { name: "Card Ten, pulled" })).toHaveTextContent("1")
		expect(form.getByRole("searchbox")).toHaveValue("")
	})

	it("asks a paid banner one question, a ten-pull", async () => {
		show()
		const form = await open("Paid scout")
		expect(form.queryByRole("spinbutton")).not.toBeInTheDocument()
		fireEvent.click(form.getByRole("checkbox", { name: "Pulled" }))
		expect(form.getByText("10 pulls · 1,500 carats")).toBeInTheDocument()
		fireEvent.click(form.getByRole("button", { name: "Save" }))
		await waitFor(() => expect(sent[0]?.body?.full_price_pulls).toBe(10))
	})

	it("asks a ticket scout for tickets, and takes a ★2 there", async () => {
		show()
		const form = await open("Ticket scout")
		expect(form.getAllByRole("spinbutton")).toHaveLength(1)
		expect(form.getByRole("spinbutton", { name: "Tickets" })).toBeInTheDocument()
		type(form.getByRole("searchbox"), "uma two")
		expect(form.getByRole("button", { name: "Add Uma Two" })).toBeInTheDocument()
	})

	it("offers a selector's planned pick and saves it only when it is tapped", async () => {
		show()
		const form = await open("SSR Selector")
		expect(form.queryByRole("spinbutton")).not.toBeInTheDocument()
		expect(form.getByText("Planned pick")).toBeInTheDocument()
		fireEvent.click(form.getByRole("button", { name: "Add Card Ten (Old one)" }))
		expect(form.queryByText("Exchanged")).not.toBeInTheDocument()
		fireEvent.click(form.getByRole("button", { name: "Save" }))
		await waitFor(() => expect(sent).toHaveLength(1))
		expect(sent[0]).toMatchObject({ path: "/pull-records/product/12", body: { cards: [{ card: 30901, pulled: 1, exchanged: 0 }] } })
	})

	it("keeps a card the site no longer has through an edit", async () => {
		records = [record({ gacha: 30010, cards: [{ card: 30999, pulled: 1, exchanged: 0 }] })]
		show()
		const form = await open("Site banner")
		type(form.getByRole("spinbutton", { name: "Free" }), "10")
		fireEvent.click(form.getByRole("button", { name: "Save" }))
		await waitFor(() => expect(sent[0]?.body?.cards).toEqual([{ card: 30999, pulled: 1, exchanged: 0 }]))
	})
})

describe("nothing is lost", () => {
	it("gives the focus back to the banner on Cancel", async () => {
		show()
		const form = await open("Site banner")
		form.getByRole("button", { name: "Cancel" }).focus()
		fireEvent.click(form.getByRole("button", { name: "Cancel" }))
		expect(screen.getByRole("button", { name: /Site banner/ })).toHaveFocus()
	})

	// Safari doesn't focus a button that is clicked, so the page's body holds the focus here.
	it("gives the focus back once, not again after the player's next tap", async () => {
		show()
		const form = await open("Site banner")
		fireEvent.click(form.getByRole("button", { name: "Cancel" }))
		const tile = screen.getByRole("button", { name: /Site banner/ })
		expect(tile).toHaveFocus()
		tile.blur()
		await open("Ticket scout")
		expect(tile).not.toHaveFocus()
	})

	it("keeps a form as it is when its banner gets its first card from somewhere else", async () => {
		const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
		render(
			<MemoryRouter initialEntries={["/app/collection?tab=pulls"]}>
				<QueryClientProvider client={client}>
					<PullsTab />
				</QueryClientProvider>
			</MemoryRouter>
		)
		const form = await open("Site banner")
		const search = form.getByRole("searchbox")
		type(search, "old")
		records = [record({ gacha: 30010, full_price_pulls: 10, source: "file", cards: [{ card: 30900, pulled: 1, exchanged: 0 }] })]
		await act(() => client.refetchQueries({ queryKey: ["pullRecords"] }))
		await waitFor(() => expect(form.getByText("umadump")).toBeInTheDocument())
		expect(search).toBeInTheDocument()
		expect(search).toHaveValue("old")
	})

	it("keeps what was typed when the row is folded, and Cancel drops it", async () => {
		show()
		const form = await open("Site banner")
		type(form.getByRole("spinbutton", { name: "Free" }), "10")
		fireEvent.click(screen.getByRole("button", { name: /Site banner/ }))
		expect(form.queryByRole("spinbutton")).not.toBeInTheDocument()
		expect(form.getByText("Not saved")).toBeInTheDocument()
		fireEvent.click(screen.getByRole("button", { name: /Site banner/ }))
		expect(form.getByRole("spinbutton", { name: "Free" })).toHaveValue("10")
		fireEvent.click(form.getByRole("button", { name: "Cancel" }))
		expect(form.queryByText("Not saved")).not.toBeInTheDocument()
		expect(sent).toEqual([])
	})

	it("keeps the form open when the API refuses", async () => {
		refusal = "No."
		show()
		const form = await open("Site banner")
		type(form.getByRole("spinbutton", { name: "Free" }), "10")
		fireEvent.click(form.getByRole("button", { name: "Save" }))
		await waitFor(() => expect(sent).toHaveLength(1))
		await waitFor(() => expect(form.getByRole("button", { name: "Save" })).toBeEnabled())
		expect(form.getByRole("spinbutton", { name: "Free" })).toHaveValue("10")
	})

	it("asks before removing one record, or all of them", async () => {
		records = [record({ gacha: 30010, full_price_pulls: 10 }), record({ gacha: 50001, full_price_pulls: 10 })]
		show()
		const form = await open("Site banner")
		fireEvent.click(form.getByRole("button", { name: "Remove" }))
		expect(sent).toEqual([])
		fireEvent.click(form.getByRole("button", { name: "Remove" }))
		await waitFor(() => expect(sent).toEqual([{ method: "DELETE", path: "/pull-records/gacha/30010", body: null }]))
		fireEvent.click(screen.getByRole("button", { name: "More list actions" }))
		fireEvent.click(screen.getByRole("button", { name: "Start over" }))
		expect(screen.getByText("Remove 1 record? This can't be undone.")).toBeInTheDocument()
		fireEvent.click(screen.getByRole("button", { name: "Remove all" }))
		await waitFor(() => expect(sent.at(-1)).toEqual({ method: "DELETE", path: "/pull-records", body: null }))
	})
})
