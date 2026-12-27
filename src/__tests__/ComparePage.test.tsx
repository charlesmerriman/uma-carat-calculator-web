import { fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from "react-router-dom"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { ComparePage } from "../components/compare/ComparePage"
import { EncyclopediaScreenTabs } from "../components/encyclopedia/EncyclopediaScreenTabs"
import { TestQueryProvider } from "../test/TestQueryProvider"
import type { CardEffectsData } from "../types/encyclopedia"
import type { PvpCatalogue } from "../types/pvpTeam"

/** Support cards side by side (/app/compare, notes/card-compare-plan.md). The numbers are compareCards.test.ts's. */

const card = (id: number, gameId: number, name: string, more: object = {}) => ({
	id, game_id: gameId, name, title: "", image: null, image_borderless: null, card_type: "speed", rarity: 3, on_global: true, skills: [], ...more,
})
const CATALOGUE = {
	umas: [],
	support_cards: [
		card(4, 30028, "Kitasan Black"), card(45, 30086, "Narita Top Road"), card(9, 30300, "Orfevre", { on_global: false }),
		card(90, 0, "Your best SSR Speed card", { game_id: null, placeholder: true }),
	],
	skills: [],
} as unknown as PvpCatalogue
vi.mock("../services/pvpTeamFetchCalls", () => ({ loadPvpCatalogue: () => Promise.resolve(CATALOGUE) }))

const caps = [30, 35, 40, 45, 50]
const EFFECTS: CardEffectsData = {
	types: [{ type: 8, name: "Training Effectiveness", format: "percent" }, { type: 19, name: "Specialty Priority", format: "number" }],
	cards: {
		"4": { caps, effects: { "8": [5, 6, 8, 10, 10], "19": [null, null, null, 40, 80] }, unique: { level: 30, values: { "8": 5, "19": 20 }, varies: [], conditional: false } },
		"45": { caps, effects: { "19": [20, 25, 30, 35, 35] }, unique: { level: 30, values: { "8": 20 }, varies: [8], conditional: false } },
	},
}
const PAGES: Record<string, object> = {
	"30028": { unique_effect: { level: 30, text: "The game's sentence", amounts: [{ type: 8, name: "", value: 5, format: "percent", condition: null, line: "Training Effectiveness 5%" }] } },
	"30086": { unique_effect: { level: 30, text: "A fan's sentence", translated: true, amounts: null } },
}

function Where() {
	const { pathname, search } = useLocation()
	const navigate = useNavigate()
	return (
		<>
			<output aria-label="address">{pathname + search}</output>
			<button type="button" onClick={() => void navigate(-1)}>back</button>
		</>
	)
}

async function open(address: string) {
	render(
		<TestQueryProvider>
			<MemoryRouter initialEntries={["/before", address]} initialIndex={1}>
				<EncyclopediaScreenTabs />
				<Routes>
					<Route path="/app/compare" element={<ComparePage />} />
					<Route path="*" element={<p>elsewhere</p>} />
				</Routes>
				<Where />
			</MemoryRouter>
		</TestQueryProvider>
	)
	await screen.findByRole("button", { name: "Add a card" })
}
const address = () => screen.getByLabelText("address").textContent
/** An effect's row, as its cells' words. */
const row = (name: string) =>
	within(within(screen.getByRole("table")).getByText(name).closest("[role=row]") as HTMLElement).getAllByRole("cell").map((cell) => cell.textContent)
const press = (name: string, nth = 0) => fireEvent.click(screen.getAllByRole("button", { name })[nth])

beforeEach(() => {
	vi.stubGlobal("fetch", vi.fn((url: string) => {
		if (url.endsWith("/encyclopedia/card-effects")) return Promise.resolve(new Response(JSON.stringify(EFFECTS)))
		const page = PAGES[/\/encyclopedia\/cards\/(\d+)$/.exec(url)?.[1] ?? ""]
		return Promise.resolve(page ? new Response(JSON.stringify(page)) : new Response("{}", { status: 404 }))
	}))
})
afterEach(() => vi.unstubAllGlobals())

describe("ComparePage", () => {
	it("starts with one tile, and picks a card at max limit break from every card, placeholders left out", async () => {
		await open("/app/compare")
		expect(screen.queryByRole("table")).toBeNull()
		press("Add a card")
		const dialog = within(screen.getByRole("dialog", { name: "Add a card" }))
		expect(dialog.queryByRole("button", { name: "Placeholder" })).toBeNull()
		expect(dialog.getByText("3 cards")).toBeInTheDocument()
		fireEvent.click(dialog.getByRole("button", { name: "JP only" }))
		expect(dialog.getByText("1 card")).toBeInTheDocument()
		fireEvent.click(dialog.getByRole("button", { name: "On global" }))
		fireEvent.click(dialog.getByRole("button", { name: /Kitasan Black/ }))
		expect(screen.queryByRole("dialog")).toBeNull()
		expect(address()).toBe("/app/compare?cards=30028:4")
		expect(row("Specialty Priority")).toEqual(["116"])
	})

	it("holds one card twice, each with its own limit break and switch, and the address follows", async () => {
		await open("/app/compare?cards=30028:4")
		press("Copy Kitasan Black")
		expect(address()).toBe("/app/compare?cards=30028:4,30028:3")
		fireEvent.change(screen.getAllByRole("combobox", { name: "Limit break, Kitasan Black" })[1], { target: { value: "4" } })
		// The same column twice for a moment: neither is dropped.
		expect(address()).toBe("/app/compare?cards=30028:4,30028:4")
		press("Unique, Kitasan Black", 1)
		expect(address()).toBe("/app/compare?cards=30028:4,30028:4:off")
		expect(row("Specialty Priority")).toEqual(["116", "80"])
		press("Remove Kitasan Black", 0)
		expect(address()).toBe("/app/compare?cards=30028:4:off")
		press("Remove Kitasan Black", 0)
		expect(address()).toBe("/app/compare")
		expect(screen.queryByRole("table")).toBeNull()
	})

	it("picks a limit break on the switch too, in one Tab stop, with the arrow keys", async () => {
		await open("/app/compare?cards=30028:4")
		const breaks = within(screen.getByRole("radiogroup", { name: "Limit break, Kitasan Black" }))
		expect(breaks.getAllByRole("radio").map((radio) => radio.tabIndex)).toEqual([-1, -1, -1, -1, 0])
		fireEvent.click(breaks.getByRole("radio", { name: "2" }))
		expect(address()).toBe("/app/compare?cards=30028:2")
		fireEvent.keyDown(breaks.getByRole("radio", { name: "2" }), { key: "ArrowLeft" })
		expect(address()).toBe("/app/compare?cards=30028:1")
		expect(breaks.getByRole("radio", { name: "1" })).toBeChecked()
		expect(breaks.getByRole("radio", { name: "1" })).toHaveFocus()
	})

	it("draws a bar only in a row whose numbers differ, and none for one card", async () => {
		await open("/app/compare?cards=30028:4")
		const bars = () => document.querySelectorAll(".cmp-bar").length
		expect(bars()).toBe(0)
		press("Copy Kitasan Black")
		// 3LB: the same Training Effectiveness as at max, another Specialty Priority.
		expect(row("Training Effectiveness")).toEqual(["15%", "15%"])
		expect(bars()).toBe(2)
	})

	it("replaces the address, so Back leaves the page", async () => {
		await open("/app/compare?cards=30028:4")
		press("Copy Kitasan Black")
		press("Unique, Kitasan Black")
		press("back")
		expect(address()).toBe("/before")
	})

	it("opens the rest of a broken link, and takes no sixth card", async () => {
		await open("/app/compare?cards=30028:4,99999:4,30086:9,30086:4")
		expect(row("Training Effectiveness")).toEqual(["15%", "up to 20%"])
		for (let count = 0; count < 3; count += 1) press("Copy Kitasan Black")
		expect(address()).toBe("/app/compare?cards=30028:4,30028:3,30028:2,30028:1,30086:4")
		expect(screen.queryByRole("button", { name: "Add a card" })).toBeNull()
		expect(screen.queryByRole("button", { name: /^Copy/ })).toBeNull()
	})

	it("says each card's unique effect once, and credits UmaTL only for its words", async () => {
		await open("/app/compare?cards=30028:4,30028:0")
		expect(await screen.findByText("Training Effectiveness 5%")).toBeInTheDocument()
		expect(screen.queryByRole("link", { name: "UmaTL" })).toBeNull()
		press("Add a card")
		fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: /Narita Top Road/ }))
		expect(await screen.findByText("A fan's sentence")).toBeInTheDocument()
		await waitFor(() => expect(screen.getByRole("link", { name: "UmaTL" })).toBeInTheDocument())
	})
})
