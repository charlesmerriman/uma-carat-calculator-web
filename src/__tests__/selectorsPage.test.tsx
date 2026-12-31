import { fireEvent, render, screen, within } from "@testing-library/react"
import { MemoryRouter } from "react-router-dom"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { CampaignCard } from "../components/selectors/CampaignCard"
import { AD_PLACES_CLASS } from "../services/adPlaces"
import { DEFAULT_GUEST_STATS } from "../services/guestMigration"
import { TestQueryProvider } from "../test/TestQueryProvider"
import type { AnniversaryEvent, BannerSupport, BannerUma, UserPlannedPurchase } from "../types"
import { campaignArtReader } from "../utils/campaignArt"

/**
 * The Selectors page as the Timeline draws banners: a card per campaign with its
 * picture, a ribbon per year, and tickets whose box is there ticked or not.
 */

const product = (id: number, name: string, product_type = "uma_selector") => ({
	id, product_type, name, usd_cost: 21, paid_carat_amount: 1500, webstore_multiplier: 1.1,
	max_quantity: 1, jp_cutoff_date: "2022-01-01", jp_cutoff_date_override: null, order: id, opens_at: null,
})
const campaign = (id: number, name: string, start: string | null, over: object = {}) => ({
	id, name, event_type: "anniversary", accent_label: "", image: null, jp_cutoff_date: null, is_predicted: false, applied_offset_days: 0,
	start_date: start, main_start_date: start, end_date: start && "2099-12-20T21:59:59Z", products: [], banner_parts: [], ...over,
}) as unknown as AnniversaryEvent

const uma = (id: number, name: string) => ({ id, name, image: `${name}.png`, first_jp_date: "2021-02-01", is_time_limited: false, is_three_star: true })
const row = (timeline: number, image: string | null, start_date: string, over: object = {}) => ({
	id: timeline, name: `Banner ${timeline}`, umas: [], support_cards: [], ...over,
	banner_timeline: { id: timeline, name: "Window", banner_category: "standard", image, start_date, end_date: "2098-02-01T21:59:59Z", is_predicted: false },
})
const UMAS = [row(1, "main.webp", "2098-01-05T22:00:00Z", { umas: [uma(1, "Gold Ship"), uma(2, "Maruzensky")] })] as unknown as BannerUma[]
const CARDS = [row(2, "first.webp", "2098-01-01T22:00:00Z")] as unknown as BannerSupport[]

let campaigns: AnniversaryEvent[] = []
let purchases: UserPlannedPurchase[] = []
const setPurchases = vi.fn<(next: (rows: UserPlannedPurchase[]) => UserPlannedPurchase[]) => void>()

vi.mock("../services/pvpTeamFetchCalls", () => ({ loadPvpCatalogue: () => Promise.resolve({ umas: [], support_cards: [], skills: [] }) }))
vi.mock("../components/selectors/share/ShareSelectorsButton", () => ({ ShareSelectorsButton: () => null }))
vi.mock("../services/CalculatorContext", async (original) => ({
	...(await original<object>()),
	useCalculatorDataSafe: () => null,
	useCalculatorData: () => ({
		userStatsData: DEFAULT_GUEST_STATS, setUserStatsData: vi.fn(), anniversaryEventData: campaigns,
		userPlannedPurchaseData: purchases, setUserPlannedPurchaseData: setPurchases,
		userCampaignNoteData: null, setUserCampaignNoteData: vi.fn(), umaBannerData: UMAS, supportBannerData: CARDS,
		stepUpBannerData: [], userStepUpSelectionData: [], setUserStepUpSelectionData: vi.fn(), plans: [], activePlanId: null,
	}),
}))
const { Selectors } = await import("../components/selectors/Selectors")

const page = () => render(<TestQueryProvider><MemoryRouter><Selectors /></MemoryRouter></TestQueryProvider>)
const headings = () => screen.getAllByRole("heading").filter((heading) => /^H[23]$/.test(heading.tagName)).map((heading) => heading.textContent)

beforeEach(() => {
	campaigns = [campaign(1, "First Fest", "2098-06-01T22:00:00Z", { products: [product(10, "$21 Uma Selector")] })]
	purchases = []
	setPurchases.mockClear()
	vi.stubGlobal("fetch", vi.fn(() => Promise.resolve(new Response("{}", { status: 404 }))))
})

describe("the list", () => {
	it("keeps its cards where Raptive's rule finds them, one ad place each", () => {
		campaigns = [...campaigns, campaign(2, "Second Fest", "2098-09-01T22:00:00Z", { products: [product(20, "$21 Uma Selector")] })]
		const { container } = page()
		const places = container.querySelectorAll(`div[class="${AD_PLACES_CLASS.selectors}"] > .card-panel`)
		// The year's ribbon sits in the same box and must not count as a place.
		expect([...places].map((place) => place.querySelector("h2, h3")?.textContent)).toEqual(["First Fest", "Second Fest"])
	})

	it("has a ribbon where the year changes, and one for the campaigns with no dates", () => {
		campaigns = [
			campaign(4, "Someday Fest", null),
			campaign(3, "Third Fest", "2099-03-01T12:00:00Z"),
			campaign(2, "Second Fest", "2098-09-01T12:00:00Z"),
			campaign(1, "First Fest", "2098-06-01T12:00:00Z"),
		]
		page()
		expect(headings()).toEqual(["2098", "First Fest", "Second Fest", "2099", "Third Fest", "Dates Unknown", "Someday Fest"])
	})

	it("goes by the day the purchases open, as the card's dates do", () => {
		campaigns = [campaign(1, "First Fest", "2098-12-20T12:00:00Z", { main_start_date: "2099-01-10T12:00:00Z" })]
		page()
		expect(headings()).toEqual(["2099", "First Fest"])
	})
})

describe("a campaign's picture", () => {
	const artOf = campaignArtReader(UMAS, CARDS)
	const parts = [{ part_number: 2, banner_timeline: 1 }, { part_number: 1, banner_timeline: 2 }]

	it("is its own, else its main part's, else the first part that has one", () => {
		expect(artOf(campaign(1, "Fest", null, { image: "own.webp", banner_parts: parts }))).toEqual({ src: "own.webp", small: null })
		expect(artOf(campaign(1, "Fest", null, { main_start_date: "2098-01-05T22:00:00Z", banner_parts: parts }))).toEqual({ src: "main.webp", small: null })
		expect(artOf(campaign(1, "Fest", null, { banner_parts: parts }))).toEqual({ src: "first.webp", small: null })
		expect(artOf(campaign(1, "Fest", null))).toBeNull()
	})

	it("is only asked for as its card comes near the screen", () => {
		campaigns = [campaign(1, "First Fest", "2098-06-01T22:00:00Z", { image: "own.webp" })]
		const { container } = page()
		fireEvent.click(screen.getByRole("button", { name: "Hide First Fest" }))
		expect(container.querySelector(".sel-art img")).toHaveAttribute("loading", "lazy")
	})
})

describe("a ticket", () => {
	const ticket = () => screen.getByRole("checkbox", { name: "Claim $21 Uma Selector" }).closest("li")!
	const saved = () => setPurchases.mock.calls[0][0](purchases)

	it("has its box before it is ticked, and the box ticks it", () => {
		page()
		const box = ticket().querySelector(".sel-ticket__art")!
		expect(within(ticket()).queryByRole("button")).toBeNull()
		fireEvent.click(box)
		expect(saved()).toEqual([expect.objectContaining({ product: 10, quantity: 1, target_uma: null })])
	})

	it("takes a card, says which, and gives it back", () => {
		purchases = [{ tempId: 1, product: 10, quantity: 1, target_uma: 1, target_support: null }]
		page()
		expect(ticket()).toHaveTextContent("Gold Ship")
		expect(within(ticket()).getByRole("button", { name: "$21 Uma Selector: Gold Ship. Choose a different card." })).toBeEnabled()
		fireEvent.click(within(ticket()).getByRole("button", { name: "Clear Gold Ship" }))
		expect(saved()).toEqual([{ ...purchases[0], target_uma: null }])
	})

	it("can't be ticked or filled at a campaign with no dates", () => {
		campaigns = [campaign(1, "Someday Fest", null, { products: [product(10, "$21 Uma Selector")] })]
		page()
		expect(within(ticket()).getByRole("checkbox")).toBeDisabled()
		fireEvent.click(ticket().querySelector(".sel-ticket__art")!)
		expect(setPurchases).not.toHaveBeenCalled()
	})
})

describe("a folded campaign", () => {
	it("keeps its picture, name and dates, and opens again", () => {
		page()
		const card = screen.getByRole("heading", { name: "First Fest" }).closest("section")!
		fireEvent.click(within(card).getByRole("button", { name: "Hide First Fest" }))
		expect(within(card).queryByRole("checkbox", { name: /Claim/ })).toBeNull()
		expect(card.querySelector(".sel-head .sel-art")).not.toBeNull()
		expect(card).toHaveTextContent("2098/6/")
		fireEvent.click(within(card).getByRole("button", { name: "Open First Fest" }))
		expect(within(card).getByRole("checkbox")).toBeInTheDocument()
	})

	it("counts the webstore's free carats beside the paid ones", () => {
		render(
			<CampaignCard
				campaign={{ event: campaigns[0], lines: [], isUndated: false, hasEnded: false, usd: 70, paidCarats: 7500, freeCarats: 750, paidOutCarats: 7500, cumulativePaidCarats: 7500, cumulativeFreeCarats: 750, cumulativeUsd: 70 }}
				art={null} umaBannerData={[]} supportBannerData={[]} stepUpBannerData={[]} stepUpSelections={[]}
				onQuantityChange={vi.fn()} onTargetChange={vi.fn()} onStepUpSelectionChange={vi.fn()} note="" onNoteChange={null}
			/>
		)
		expect(screen.getByText(/paid carats/)).toHaveTextContent("7,500 paid carats + 750 free, not counted")
	})
})
