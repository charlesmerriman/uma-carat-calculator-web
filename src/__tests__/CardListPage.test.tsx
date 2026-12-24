import { fireEvent, render, screen, within } from "@testing-library/react"
import { MemoryRouter } from "react-router-dom"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { AuthContext, type AuthContextType } from "../services/AuthContext"
import { CardListPage } from "../components/encyclopedia/CardListPage"
import { EncyclopediaScreenTabs } from "../components/encyclopedia/EncyclopediaScreenTabs"
import { TestQueryProvider } from "../test/TestQueryProvider"
import type { PvpCatalogue } from "../types/pvpTeam"
import type { CardEffectsData } from "../types/encyclopedia"

/** The card list (/app/cards): its "By effect" sort (notes/card-effect-sort-plan.md). */

const card = (id: number, gameId: number, name: string, more: object = {}) => ({
	id, game_id: gameId, name, title: "", image: null, image_borderless: null, card_type: "speed", rarity: 3, on_global: true, ...more,
})

const CATALOGUE = {
	umas: [],
	support_cards: [card(1, 30001, "Agnes Tachyon"), card(2, 30002, "Biko Pegasus", { gold_types: ["recovery"] }), card(3, 30003, "Curren Chan")],
	skills: [],
} as unknown as PvpCatalogue

vi.mock("../services/pvpTeamFetchCalls", () => ({ loadPvpCatalogue: () => Promise.resolve(CATALOGUE) }))

const caps = [30, 35, 40, 45, 50]
const EFFECTS: CardEffectsData = {
	types: [{ type: 15, name: "Race Bonus", format: "percent" }, { type: 30, name: "Skill Point Bonus", format: "number" }],
	cards: {
		"1": { caps, effects: { "15": [5, 5, 5, 5, 5] }, unique: null },
		"2": { caps, effects: { "15": [10, 10, 10, 10, 10] }, unique: { level: 30, values: {}, conditional: true } },
		"3": { caps, effects: { "30": [1, 1, 2, 2, 3] }, unique: null },
	},
}

const fetchMock = vi.fn()

function renderList(address = "/app/cards") {
	const auth = { isLoggedIn: true, status: "ready", account: { early_access: true, oshi_uma_ids: [] } } as unknown as AuthContextType
	return render(
		<AuthContext.Provider value={auth}>
			<TestQueryProvider>
				<MemoryRouter initialEntries={[address]}>
					{/* The header keeps the address and the filters the same. */}
					<EncyclopediaScreenTabs />
					<CardListPage />
				</MemoryRouter>
			</TestQueryProvider>
		</AuthContext.Provider>
	)
}

// The tiles, not the tokens: both are list items.
const tileNames = () => [...document.querySelectorAll(".enc-grid > li a")].map((link) => link.textContent ?? "")

beforeEach(() => {
	vi.stubGlobal("fetch", fetchMock)
	fetchMock.mockImplementation((url: string) =>
		Promise.resolve(url.endsWith("/encyclopedia/card-effects")
			? new Response(JSON.stringify(EFFECTS), { status: 200 })
			: new Response("{}", { status: 404 }))
	)
})
afterEach(() => {
	vi.unstubAllGlobals()
	vi.restoreAllMocks()
	fetchMock.mockReset()
})

describe("CardListPage, by effect", () => {
	it("asks for the effects only once something needs them, then orders by the effect with its value on each tile", async () => {
		// A phone, where the filters that offer the effects start folded.
		vi.spyOn(window, "matchMedia").mockReturnValue({ matches: true } as MediaQueryList)
		renderList()
		await screen.findByText("Agnes Tachyon")
		expect(fetchMock.mock.calls.some(([url]) => String(url).includes("card-effects"))).toBe(false)

		fireEvent.change(screen.getByRole("combobox", { name: "Sort by" }), { target: { value: "effect" } })
		// Race Bonus is the first type: Biko (10%) before Agnes (5%); Curren has none and goes last.
		expect(await screen.findByText("Race Bonus 10%")).toBeInTheDocument()
		const order = tileNames()
		expect(order[0]).toContain("Biko Pegasus")
		expect(order[1]).toContain("Agnes Tachyon")
		expect(order[2]).toContain("Curren Chan")
		// Biko's unique has a part nobody decoded.
		expect(screen.getByTitle(/may give more/)).toHaveTextContent("+?")

		fireEvent.change(screen.getByRole("combobox", { name: "Effect to sort by" }), { target: { value: "30" } })
		expect(await screen.findByText("Skill Point Bonus 3")).toBeInTheDocument()
		expect(tileNames()[0]).toContain("Curren Chan")
	})

	it("turns the effect order round, a card without the effect still last", async () => {
		renderList()
		await screen.findByText("Agnes Tachyon")
		fireEvent.change(screen.getByRole("combobox", { name: "Sort by" }), { target: { value: "effect" } })
		await screen.findByText("Race Bonus 10%")
		fireEvent.click(screen.getByRole("button", { name: /Highest first/ }))
		const order = tileNames()
		expect(order[0]).toContain("Agnes Tachyon")
		expect(order[1]).toContain("Biko Pegasus")
		expect(order[2]).toContain("Curren Chan")
	})
})

describe("CardListPage, filters and sorts", () => {
	it("shows each card's id while sorted by it, and finds a card by its id", async () => {
		renderList()
		await screen.findByText("Agnes Tachyon")
		fireEvent.change(screen.getByRole("combobox", { name: "Sort by" }), { target: { value: "game_id" } })
		expect(screen.getByText("ID 30002")).toBeInTheDocument()
		fireEvent.change(screen.getByRole("searchbox", { name: "Search support cards" }), { target: { value: "30003" } })
		expect(tileNames()).toHaveLength(1)
		expect(tileNames()[0]).toContain("Curren Chan")
	})

	it("picks several types at once by their icons, and says 'All' for none", async () => {
		renderList()
		await screen.findByText("Agnes Tachyon")
		const type = within(screen.getByRole("group", { name: "Type" }))
		expect(type.getByRole("button", { name: "All" })).toHaveAttribute("aria-pressed", "true")
		fireEvent.click(type.getByRole("button", { name: "Wit" }))
		expect(screen.getByText("No card matches that.")).toBeInTheDocument()
		fireEvent.click(type.getByRole("button", { name: "Speed" }))
		expect(screen.getByText("3 cards", { selector: ".enc-count" })).toBeInTheDocument()
		expect(type.getByRole("button", { name: "All" })).toHaveAttribute("aria-pressed", "false")
	})
})

describe("CardListPage, deeper filters", () => {
	const count = (words: string) => screen.findByText(words, { selector: ".enc-count" })
	const addEffect = (type: string) => fireEvent.change(screen.getByRole("combobox", { name: "Add an effect" }), { target: { value: type } })

	it("finds the cards with every effect picked, or any of them, each its own token", async () => {
		renderList()
		await screen.findByRole("option", { name: "Race Bonus" })
		addEffect("15")
		expect(await count("2 cards")).toBeInTheDocument()
		// One effect has nothing to combine with.
		expect(screen.queryByRole("group", { name: "Match effects" })).not.toBeInTheDocument()
		addEffect("30")
		expect(screen.getByText("No card matches that.")).toBeInTheDocument()
		fireEvent.click(within(screen.getByRole("group", { name: "Match effects" })).getByRole("button", { name: "Any of them" }))
		expect(await count("3 cards")).toBeInTheDocument()
		fireEvent.click(screen.getByRole("button", { name: "Remove Skill Point Bonus" }))
		expect(await count("2 cards")).toBeInTheDocument()
		expect(screen.getByRole("button", { name: "Filters, 1 on" })).toBeInTheDocument()
		fireEvent.click(screen.getByRole("button", { name: "Reset filters" }))
		expect(await count("3 cards")).toBeInTheDocument()
		expect(screen.queryByRole("list", { name: "Active filters" })).not.toBeInTheDocument()
	})

	it("offers only the gold skills some card gives", async () => {
		renderList()
		await screen.findByText("Agnes Tachyon")
		const gold = within(screen.getByRole("group", { name: "Gold skill" }))
		expect(gold.getAllByRole("button").map((button) => button.textContent)).toEqual(["All", "Recovery"])
		fireEvent.click(gold.getByRole("button", { name: "Recovery" }))
		expect(tileNames()).toHaveLength(1)
		expect(tileNames()[0]).toContain("Biko Pegasus")
	})

	it("opens a link filtered by an effect, never showing the cards it leaves out", async () => {
		renderList("/app/cards?type=speed,wit&effect=30")
		expect(await count("1 card")).toBeInTheDocument()
		expect(screen.queryByText("Agnes Tachyon")).not.toBeInTheDocument()
		expect(screen.getByText("Curren Chan")).toBeInTheDocument()
		expect(screen.getByRole("button", { name: "Filters, 3 on" })).toBeInTheDocument()
	})

	it("ignores a link's year, gold or effect that no card has, rather than showing an empty list", async () => {
		renderList("/app/cards?type=speed&year=2099&gold=vision&effect=999")
		expect(await count("3 cards")).toBeInTheDocument()
		expect(screen.getByRole("button", { name: "Filters, 1 on" })).toBeInTheDocument()
	})
})
