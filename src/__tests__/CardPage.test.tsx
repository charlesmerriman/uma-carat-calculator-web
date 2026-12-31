import { fireEvent, render, screen } from "@testing-library/react"
import { MemoryRouter, Route, Routes } from "react-router-dom"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { AuthContext, type AuthContextType } from "../services/AuthContext"
import { CalculatorContext } from "../services/CalculatorContext"
import type { CalculatorContextType } from "../types"
import { CardPage } from "../components/encyclopedia/CardPage"
import { useOwned } from "../hooks/useOwned"
import { TestQueryProvider } from "../test/TestQueryProvider"
import type { CardPageData, PageSkill } from "../types/encyclopedia"

/** One support card's Encyclopedia page (/app/cards/<game id>). */

const skill = (gameId: number, name: string, source: string): PageSkill => ({
	id: gameId, game_id: gameId, name, image: null, rarity: 1, tier: 1, group_id: gameId, version: "○ white",
	is_evolved: false, availability: "global", uses_translation: false, cost: 120, type: "velocity",
	source, level: null, evolves_from: null,
})

const CARD: CardPageData = {
	id: 9, game_id: 30001, name: "Special Week", title: "[The Brightest Star]", jp_name: "スペシャルウィーク",
	jp_title: "[日本一のスター]", image: null, image_borderless: null, card_type: "guts", rarity: 3, character_id: 1001,
	on_global: true, released_at: "2025-06-26T22:00:00Z", group_members: [], purpose: "",
	skills: [skill(200011, "Corner Adept", "hint"), skill(200021, "Groundwork", "event")],
	outfits: [{ id: 7, game_id: 100101, name: "Special Week", title: "[Special Dreamer]", portrait: null, rarity: 3, on_global: true }],
	cards: [],
}

const toast = vi.hoisted(() => vi.fn())
vi.mock("sonner", () => ({ toast }))
// What the player owns, for the test that says so; the real hook otherwise.
vi.mock("../hooks/useOwned", async (load) => {
	const real = await load<typeof import("../hooks/useOwned")>()
	return { ...real, useOwned: vi.fn(real.useOwned) }
})

const fetchMock = vi.fn()

function renderAt(path: string, calculator?: CalculatorContextType) {
	const auth = { isLoggedIn: true, status: "ready", account: { early_access: true, oshi_uma_ids: [] } } as unknown as AuthContextType
	return render(
		<AuthContext.Provider value={auth}>
			<CalculatorContext.Provider value={calculator}>
				<TestQueryProvider>
					<MemoryRouter initialEntries={[path]}>
						<Routes>
							<Route path="/app/cards/:gameId" element={<CardPage />} />
							<Route path="/app/compare" element={<p>the comparison</p>} />
						</Routes>
					</MemoryRouter>
				</TestQueryProvider>
			</CalculatorContext.Provider>
		</AuthContext.Provider>
	)
}

describe("CardPage", () => {
	beforeEach(() => {
		vi.stubGlobal("fetch", fetchMock)
		fetchMock.mockImplementation(() => Promise.resolve(new Response(JSON.stringify(CARD), { status: 200 })))
	})
	afterEach(() => {
		vi.unstubAllGlobals()
		fetchMock.mockReset()
	})

	it("shows the card, its hints and event skills, and its trainee", async () => {
		renderAt("/app/cards/30001")
		expect(await screen.findByRole("heading", { level: 1, name: "Special Week" })).toBeInTheDocument()
		// Rarity and type are two tags in the hero now, not one line of text.
		expect(screen.getByText("SSR")).toBeInTheDocument()
		expect(screen.getByText("Guts")).toBeInTheDocument()
		expect(screen.getByRole("heading", { name: "Skill Hints" })).toBeInTheDocument()
		expect(screen.getByRole("link", { name: /Corner Adept/ })).toBeInTheDocument()
		expect(screen.getByRole("heading", { name: "Skills from Events" })).toBeInTheDocument()
		expect(screen.getByRole("link", { name: /Special Week.*Special Dreamer/ })).toHaveAttribute("href", "/app/umas/100101")
	})

	it("dates a card on no banner by the game's own Global date", async () => {
		renderAt("/app/cards/30001")
		expect(await screen.findByText(/^Global /)).toBeInTheDocument()
	})

	it("draws before the calculator data lands, holding both dates' place", async () => {
		// Not even its own Global date yet: the banner's date wins once it lands,
		// so showing one and then the other would change under the reader.
		const loading = { isLoading: true, umaBannerData: [], supportBannerData: [] } as unknown as CalculatorContextType
		renderAt("/app/cards/30001", loading)
		expect(await screen.findByRole("heading", { level: 1, name: "Special Week" })).toBeInTheDocument()
		expect(screen.getByRole("link", { name: /Corner Adept/ })).toBeInTheDocument()
		expect(screen.getByText("JP release")).toBeInTheDocument()
		expect(screen.getByText("Global release")).toBeInTheDocument()
		expect(screen.queryByText(/2025/)).toBeNull()
	})

	it("credits UmaTL only when the page shows its text", async () => {
		renderAt("/app/cards/30001")
		await screen.findByRole("heading", { level: 1, name: "Special Week" })
		expect(screen.queryByRole("link", { name: "UmaTL" })).not.toBeInTheDocument()
	})

	it("credits UmaTL under a page that shows its text", async () => {
		fetchMock.mockImplementation(() => Promise.resolve(new Response(
			JSON.stringify({ ...CARD, title: "[New Outfit]", on_global: false, uses_translation: true }), { status: 200 },
		)))
		renderAt("/app/cards/30001")
		expect(await screen.findByRole("link", { name: "UmaTL" })).toHaveAttribute("href", "https://github.com/UmaTL/hachimi-tl-en")
		expect(screen.getByText(/fan translation, shown until Global has its own/)).toBeInTheDocument()
	})

	it("leaves out a section with nothing in it", async () => {
		renderAt("/app/cards/30001")
		await screen.findByRole("heading", { level: 1, name: "Special Week" })
		expect(screen.queryByRole("heading", { name: /Other Cards/ })).not.toBeInTheDocument()
		expect(screen.queryByRole("heading", { name: "Banners" })).not.toBeInTheDocument()
	})
})

describe("CardPage's Compare button", () => {
	const KEY = "enc-filter:compare:cards"
	const press = async () => {
		renderAt("/app/cards/30001")
		fireEvent.click(await screen.findByRole("button", { name: "Compare" }))
		expect(screen.getByText("the comparison")).toBeInTheDocument()
		return sessionStorage.getItem(KEY)
	}
	beforeEach(() => {
		vi.stubGlobal("fetch", fetchMock)
		const effects = [{ type: 1, name: "Friendship Bonus", help: "", format: "percent", unlock: 1, values: Array.from({ length: 50 }, () => 10) }]
		const body = JSON.stringify({ ...CARD, effects, caps: [30, 35, 40, 45, 50], unique_effect: null })
		fetchMock.mockImplementation(() => Promise.resolve(new Response(body, { status: 200 })))
	})
	afterEach(() => {
		vi.unstubAllGlobals()
		fetchMock.mockReset()
		toast.mockReset()
	})

	it("adds the card to the tab's comparison at max limit break, and opens it", async () => {
		sessionStorage.setItem(KEY, "30028:2")
		expect(await press()).toBe("30028:2,30001:4")
	})

	it("adds it at the player's own limit break", async () => {
		const owned = { signedIn: true, umas: new Map(), cards: new Map([[CARD.id, 0]]), hints: new Map(), empty: false }
		vi.mocked(useOwned).mockReturnValue(owned)
		expect(await press()).toBe("30001:0")
		vi.mocked(useOwned).mockReset()
	})

	it("doesn't add a card already there, a full comparison included", async () => {
		sessionStorage.setItem(KEY, "30001:1,1:4,2:4,3:4,4:4")
		expect(await press()).toBe("30001:1,1:4,2:4,3:4,4:4")
		expect(toast).not.toHaveBeenCalled()
	})

	it("opens a full comparison as it is, and says why", async () => {
		sessionStorage.setItem(KEY, "1:4,2:4,3:4,4:4,5:4")
		expect(await press()).toBe("1:4,2:4,3:4,4:4,5:4")
		expect(toast).toHaveBeenCalledWith("Five cards is the most you can compare.")
	})
})
