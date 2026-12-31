import { fireEvent, render, renderHook, screen, within } from "@testing-library/react"
import { useState } from "react"
import { MemoryRouter } from "react-router-dom"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { useSelectorPlanner } from "../hooks/useSelectorPlanner"
import { DEFAULT_GUEST_STATS } from "../services/guestMigration"
import { TestQueryProvider } from "../test/TestQueryProvider"
import type { AnniversaryEvent, BannerStepUp, BannerUma, UserPlannedPurchase, UserStats } from "../types"

/**
 * The Selectors page's ended campaigns: behind a button, counted in nothing, and
 * its selector tickets can still be ticked and picked, since one can be unspent.
 */

const product = (id: number, product_type: string, name: string, over: object = {}) => ({
	id, product_type, name, usd_cost: 21, paid_carat_amount: 1500, webstore_multiplier: 1.1,
	max_quantity: 3, jp_cutoff_date: "2022-01-01", jp_cutoff_date_override: null, order: id, opens_at: null, ...over,
})
const campaign = (id: number, name: string, year: number, products: object[]) => ({
	id, name, event_type: "anniversary", accent_label: "", image: null, jp_cutoff_date: null, is_predicted: false, applied_offset_days: 0,
	start_date: `${year}-06-01T22:00:00Z`, main_start_date: `${year}-06-01T22:00:00Z`, end_date: `${year}-07-01T21:59:59Z`,
	products, banner_parts: [],
}) as unknown as AnniversaryEvent

const OLDEST = campaign(1, "Oldest Fest", 2024, [product(10, "carat_pack", "Oldest Pack")])
const ENDED = campaign(2, "Ended Fest", 2025, [
	product(20, "carat_pack", "Ended Pack"),
	product(21, "uma_selector", "Claimed Ticket"),
	product(22, "uma_selector", "Passed Ticket"),
])
const NEXT = campaign(3, "Next Fest", 2099, [product(30, "carat_pack", "Next Pack"), product(31, "uma_selector", "Next Ticket")])
const ALL = [OLDEST, ENDED, NEXT]

const planned = (product: number, quantity: number, target_uma: number | null = null): UserPlannedPurchase =>
	({ tempId: product, product, quantity, target_uma, target_support: null })
const PURCHASES = [planned(20, 2), planned(21, 1, 1), planned(30, 1), planned(31, 1)]
const STATS: UserStats = { ...DEFAULT_GUEST_STATS, include_purchases_in_projection: true, webstore_bonus: true }

const uma = (id: number, name: string) => ({ id, name, image: `${name}.png`, first_jp_date: "2021-02-01", is_time_limited: false, is_three_star: true })
const UMAS = [{
	id: 1, name: "Banner", umas: [uma(1, "Gold Ship"), uma(2, "Maruzensky")],
	banner_timeline: { id: 1, name: "Window", banner_category: "standard", start_date: "2025-01-01T22:00:00Z", end_date: "2025-02-01T21:59:59Z", is_predicted: false },
}] as unknown as BannerUma[]

const STEP_UPS = [2, 3].map((id) => ({
	id, name: `Step-Up ${id}`, card_type: "uma", kind: "step_up", image: null, jp_cutoff_date: "2022-01-01",
	banner_count: 1, anniversary_event: id, banner_timeline: UMAS[0].banner_timeline,
})) as unknown as BannerStepUp[]

let campaigns: AnniversaryEvent[] = ALL
const saved = vi.fn<(rows: UserPlannedPurchase[]) => void>()
const setStats = vi.fn()

vi.mock("../services/pvpTeamFetchCalls", () => ({ loadPvpCatalogue: () => Promise.resolve({ umas: [], support_cards: [], skills: [] }) }))
// Reads the account, and draws the upcoming campaigns alone (`campaigns`).
vi.mock("../components/selectors/share/ShareSelectorsButton", () => ({
	ShareSelectorsButton: ({ campaigns }: { campaigns: { campaign: { event: AnniversaryEvent } }[] }) => (
		<div data-testid="picture">{campaigns.map(({ campaign }) => campaign.event.name).join()}</div>
	),
}))
vi.mock("../services/CalculatorContext", async (original) => ({
	...(await original<object>()),
	useCalculatorDataSafe: () => null,
	useCalculatorData: () => {
		const [rows, setRows] = useState(PURCHASES)
		return {
			userStatsData: STATS, setUserStatsData: setStats, anniversaryEventData: campaigns, userPlannedPurchaseData: rows,
			setUserPlannedPurchaseData: (next: (rows: UserPlannedPurchase[]) => UserPlannedPurchase[]) => {
				saved(next(rows))
				setRows(next)
			},
			userCampaignNoteData: null, setUserCampaignNoteData: vi.fn(), umaBannerData: UMAS, supportBannerData: [],
			stepUpBannerData: STEP_UPS, userStepUpSelectionData: [], setUserStepUpSelectionData: vi.fn(), plans: [], activePlanId: null,
		}
	},
}))

const { Selectors } = await import("../components/selectors/Selectors")

const open = (url = "/app/selectors") =>
	render(<TestQueryProvider><MemoryRouter initialEntries={[url]}><Selectors /></MemoryRouter></TestQueryProvider>)
const headings = () => screen.getAllByRole("heading", { level: 3 }).map((heading) => heading.textContent)
const tiles = (page: HTMLElement) => [...page.querySelectorAll(".num-tile")].map((tile) => tile.textContent)
const toPast = () => fireEvent.click(screen.getByRole("button", { name: "Show past selectors" }))

const scrollIntoView = vi.fn()
beforeEach(() => {
	campaigns = ALL
	saved.mockClear()
	setStats.mockClear()
	scrollIntoView.mockClear()
	Element.prototype.scrollIntoView = scrollIntoView
	vi.stubGlobal("fetch", vi.fn(() => Promise.resolve(new Response("{}", { status: 404 }))))
})
afterEach(() => {
	delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView
})

describe("what the plan adds up to", () => {
	const plan = (events: AnniversaryEvent[]) => renderHook(() => useSelectorPlanner(events, PURCHASES, STATS)).result.current

	it("is the same with ended campaigns in the data as without them", () => {
		const { pastCampaigns, ...counted } = plan(ALL)
		const { pastCampaigns: none, ...alone } = plan([NEXT])
		expect(none).toEqual([])
		expect(counted).toEqual(alone)
		expect(counted).toMatchObject({ totalPaidCarats: 3000, totalFreeCarats: 300, totalUsd: 42, umaSelectors: 1, supportSelectors: 0 })
		expect(pastCampaigns.map(({ event, usd }) => [event.name, usd])).toEqual([["Ended Fest", 63], ["Oldest Fest", 0]])
	})

	it("doesn't move when the ended ones are on screen, and looking saves nothing", () => {
		const { container } = open()
		const before = tiles(container)
		expect(before).toHaveLength(4)
		toPast()
		expect(tiles(container)).toEqual(before)
		expect(screen.getByTestId("picture")).toHaveTextContent(/^Next Fest$/)
		fireEvent.click(screen.getByRole("button", { name: "Show current/future selectors" }))
		expect(tiles(container)).toEqual(before)
		expect(saved).not.toHaveBeenCalled()
		expect(setStats).not.toHaveBeenCalled()
	})
})

describe("the button", () => {
	it("trades the upcoming campaigns for the ended ones, the latest first", () => {
		open()
		expect(headings()).toEqual(["Next Fest"])
		toPast()
		expect(headings()).toEqual(["Ended Fest", "Oldest Fest"])
		expect(screen.getAllByText("Ended")).toHaveLength(2)
	})

	it("isn't there with nothing past", () => {
		campaigns = [NEXT]
		open()
		expect(screen.queryByRole("button", { name: /past selectors/ })).toBeNull()
	})

	it("is there when everything is past", () => {
		campaigns = [ENDED]
		open()
		expect(screen.getByText("No upcoming campaigns.")).toBeInTheDocument()
		toPast()
		expect(headings()).toEqual(["Ended Fest"])
	})
})

describe("a link to an ended campaign", () => {
	it("opens the past list on it, and the button still goes back", () => {
		open("/app/selectors?campaign=1")
		expect(headings()).toEqual(["Ended Fest", "Oldest Fest"])
		expect(scrollIntoView).toHaveBeenCalledWith({ block: "start" })
		expect(screen.getByText("Oldest Pack")).toBeInTheDocument()

		fireEvent.click(screen.getByRole("button", { name: "Show current/future selectors" }))
		expect(headings()).toEqual(["Next Fest"])
		scrollIntoView.mockClear()
		toPast()
		expect(scrollIntoView).not.toHaveBeenCalled()
	})
})

describe("an ended campaign", () => {
	it("shows what was planned, with nothing left to buy or count", () => {
		open()
		toPast()
		expect(within(screen.getByText("Ended Pack").closest("li")!).getByText("2")).toBeInTheDocument()
		expect(screen.queryByRole("textbox")).toBeNull()
		expect(screen.queryByText("Carats not counted")).toBeNull()
		expect(screen.queryByText(/Running total/)).toBeNull()
	})

	it("closes the ten picks of its step-up, which an upcoming one keeps open", () => {
		open()
		expect(screen.getByRole("button", { name: /Step-Up 3/ })).toBeEnabled()
		toPast()
		expect(screen.getByRole("button", { name: /Step-Up 2/ })).toBeDisabled()
	})

	it("lets a claimed ticket change its card, and touches nothing else", () => {
		open()
		toPast()
		fireEvent.click(screen.getByRole("button", { name: "Claimed Ticket: Gold Ship. Choose a different card." }))
		fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: /Maruzensky/ }))
		expect(saved).toHaveBeenCalledWith(PURCHASES.map((row) => (row.product === 21 ? { ...row, target_uma: 2 } : row)))
	})

	it("takes a ticket nobody ticked in time, and its card, and no total moves", () => {
		const { container } = open()
		const before = tiles(container)
		toPast()
		fireEvent.click(screen.getByRole("checkbox", { name: "Claim Passed Ticket" }))
		fireEvent.click(screen.getByRole("button", { name: "Choose an uma for Passed Ticket" }))
		fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: /Gold Ship/ }))
		expect(saved.mock.lastCall?.[0]).toContainEqual(expect.objectContaining({ product: 22, quantity: 1, target_uma: 1 }))
		expect(tiles(container)).toEqual(before)
	})

	it("lets go of a ticket that has been spent", () => {
		open()
		toPast()
		fireEvent.click(screen.getByRole("checkbox", { name: "Claim Claimed Ticket" }))
		expect(saved).toHaveBeenCalledWith(PURCHASES.filter((row) => row.product !== 21))
	})
})
