import { render, renderHook, screen, within } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { CampaignCard } from "../components/selectors/CampaignCard"
import { useSelectorPlanner } from "../hooks/useSelectorPlanner"
import { DEFAULT_GUEST_STATS } from "../services/guestMigration"
import { DEFAULT_CONSTANTS } from "../constants/gameConstants"
import { createIncomeProjection } from "../utils/incomeProjection"
import type { AnniversaryEvent, UserPlannedPurchase, UserStats } from "../types"

/**
 * A ticked purchase whose carats are already out: the Selectors page says so on
 * the line, at the very instant the projection stops adding them
 * (utils/campaignPurchases.ts, purchaseStillPays).
 */

const MAIN = "2027-02-24T22:00:00Z"
const PART_3 = "2027-03-06T22:00:00Z"

const product = (id: number, over: object) => ({
	id, product_type: "carat_pack", name: `Product ${id}`, usd_cost: 21, paid_carat_amount: 1500, webstore_multiplier: 1.1,
	max_quantity: 1, jp_cutoff_date: null, jp_cutoff_date_override: null, order: id, opens_at: null, ...over,
})

const campaign = {
	id: 1, name: "2.5th Anniversary", event_type: "anniversary",
	start_date: "2027-02-14T22:00:00Z", main_start_date: MAIN, end_date: "2027-03-20T21:59:59Z",
	products: [
		product(1, { name: "Big Pack", paid_carat_amount: 7500 }),
		// On sale later than the rest, as an anniversary's 1500 pack is.
		product(2, { name: "Late Pack", opens_at: PART_3 }),
		product(3, { name: "Paid Selector", product_type: "uma_selector" }),
		product(4, { name: "Free Selector", product_type: "uma_selector", usd_cost: 0, paid_carat_amount: 0 }),
	],
	banner_parts: [],
} as unknown as AnniversaryEvent

const purchases = (...ids: number[]) =>
	ids.map((id) => ({ id, product: id, quantity: 1, target_uma: null, target_support: null })) as unknown as UserPlannedPurchase[]

const STATS: UserStats = { ...DEFAULT_GUEST_STATS, include_purchases_in_projection: true }

/** What the page marks, and what the projection still adds, at the clock's instant. */
function both(rows: UserPlannedPurchase[], stats = STATS) {
	const [shown] = renderHook(() => useSelectorPlanner([campaign], rows, stats)).result.current.campaigns
	const added = createIncomeProjection({
		userStatsData: stats, clubRankData: [], teamTrialsRankData: [], championsMeetingRankData: [], leagueOfHeroesRankData: [],
		anniversaryEventData: [campaign], userPlannedPurchaseData: rows, incomeLedger: [], careerPeriods: null, constants: DEFAULT_CONSTANTS,
	}).incomeTo(new Date("2027-03-19T00:00:00Z")).paidCarats
	return { shown, added }
}

beforeEach(() => void vi.useFakeTimers())
afterEach(() => void vi.useRealTimers())

describe("a purchase whose carats are out", () => {
	it.each([
		["the instant they arrive", MAIN, 0, 9000],
		["a millisecond later", "2027-02-24T22:00:00.001Z", 7500, 1500],
		["once the later pack is out too", "2027-03-07T00:00:00Z", 9000, 0],
	])("is marked exactly when the projection stops adding it: %s", (_when, clock, paidOut, stillAdded) => {
		vi.setSystemTime(new Date(clock))
		const { shown, added } = both(purchases(1, 2))
		expect(shown.paidOutCarats).toBe(paidOut)
		expect(added).toBe(stillAdded)
		expect(shown.paidCarats).toBe(paidOut + added)
	})

	it("goes by the date the balances are from, as the projection does", () => {
		vi.setSystemTime(new Date("2027-03-10T00:00:00Z"))
		const { shown, added } = both(purchases(1), { ...STATS, balances_at: "2027-02-20T00:00:00Z" })
		expect(shown.paidOutCarats).toBe(0)
		expect(added).toBe(7500)
	})

	const card = (rows: UserPlannedPurchase[], open: boolean) =>
		render(
			<CampaignCard
				campaign={both(rows).shown} art={null} defaultOpen={open} umaBannerData={[]} supportBannerData={[]} stepUpBannerData={[]} stepUpSelections={[]}
				onQuantityChange={vi.fn()} onTargetChange={vi.fn()} onStepUpSelectionChange={vi.fn()} note="" onNoteChange={null}
			/>
		)

	it("says it on each such line, and on no free, unticked or later one", () => {
		vi.setSystemTime(new Date("2027-02-26T00:00:00Z"))
		card(purchases(2, 3, 4), true)
		expect(within(screen.getByRole("checkbox", { name: "Claim Paid Selector" }).closest("li")!).getByText("Carats not counted")).toBeInTheDocument()
		expect(screen.getAllByText("Carats not counted")).toHaveLength(1)
	})

	it.each([
		["all of them", [1, 3], "9,000 paid carats, not counted"],
		["some of them", [1, 2], "9,000 paid carats, 7,500 not counted"],
		["none of them", [2], "1,500 paid carats"],
	])("says it on a folded campaign's line: %s", (_which, ids, words) => {
		vi.setSystemTime(new Date("2027-02-26T00:00:00Z"))
		card(purchases(...ids), false)
		expect(screen.getByRole("button", { name: "Open 2.5th Anniversary" })).toHaveAttribute("aria-expanded", "false")
		expect(screen.getByText(/paid carats/).textContent).toBe(` · ${words}`)
	})
})
