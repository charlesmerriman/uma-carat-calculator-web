/**
 * What the Uncap Crystals panel says is left for a banner once the plan's other
 * banners have taken their crystals, against the rows' own engine.
 */
import { render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { UncapCrystalsPanel } from "../components/carat-calculator/UncapCrystalsPanel"
import { DEFAULT_CONSTANTS } from "../constants/gameConstants"
import { projectBannerResources, type BannerResourcesParams } from "../hooks/useBannerResources"
import { ssrCrystalsLeft } from "../hooks/useUncapCrystals"
import { CalculatorContext } from "../services/CalculatorContext"
import { DEFAULT_GUEST_STATS } from "../services/guestMigration"
import type { BannerStepUp, BannerSupport, BannerUma, CalculatorContextType, IncomeLedgerRow, UserPlannedBanner, UserStats } from "../types"
import { createUncapCount } from "../utils/uncapCrystals"

beforeEach(() => {
	vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-22T18:00:00Z") })
	sessionStorage.clear()
})
afterEach(() => vi.useRealTimers())

const reward = (date: string, extra: Partial<IncomeLedgerRow>): IncomeLedgerRow => ({
	date, kind: "event", source_id: 1, name: "Event", is_predicted: false, event_number: null, carats: 0,
	uma_tickets: 0, support_tickets: 0, ssr_shards: 0, ssr_crystals: 0, sr_shards: 0, sr_crystals: 0, ...extra,
})
// Held: 3 crystals and 15 shards. A crystal on each date after that.
const LEDGER = [
	reward("2027-01-05T22:00:00Z", { ssr_shards: 5 }),
	reward("2027-02-10T22:00:00Z", { ssr_crystals: 1, sr_crystals: 2 }),
	reward("2027-04-15T22:00:00Z", { ssr_crystals: 1 }),
]

const banner = (id: number, start: string, end: string) => ({
	id, name: `Banner ${id}`, admin_comments: "", support_cards: [], free_pulls: 0, is_recommended: false,
	banner_timeline: { id, name: `Banner ${id}`, start_date: `${start}T22:00:00Z`, end_date: `${end}T21:59:59Z` },
}) as unknown as BannerSupport
const JAN = banner(1, "2027-01-10", "2027-01-20")
const FEB = banner(2, "2027-02-01", "2027-02-20")
const MAR = banner(3, "2027-03-01", "2027-03-10")
const APR = banner(4, "2027-04-01", "2027-05-01")
// Runs around JAN: starts before it, ends long after.
const AROUND = banner(5, "2027-01-02", "2027-02-20")

let nextId = 1
const row = (target: BannerSupport, copies: number, extra: Partial<UserPlannedBanner> = {}) =>
	({ id: nextId++, number_of_pulls: 0, reserved_copies: copies, banner_support: target, ...extra }) as unknown as UserPlannedBanner

const planOf = (rows: UserPlannedBanner[], stats: Partial<UserStats> = {}): BannerResourcesParams => ({
	userStatsData: { ...DEFAULT_GUEST_STATS, ssr_crystals: 3, ssr_shards: 15, sr_crystals: 1, ...stats },
	clubRankData: [], teamTrialsRankData: [], championsMeetingRankData: [], leagueOfHeroesRankData: [],
	anniversaryEventData: [], userPlannedPurchaseData: [], incomeLedger: LEDGER, careerPeriods: [],
	constants: DEFAULT_CONSTANTS, userPlannedBannerData: rows, umaBannerData: [], supportBannerData: [JAN, FEB, MAR, APR, AROUND],
})
/** The panel's own total for a banner: nothing taken off. */
const totalBy = (target: BannerSupport, plan: BannerResourcesParams) =>
	createUncapCount({ ...plan, userStatsData: plan.userStatsData! }).uncapTo(new Date(target.banner_timeline.end_date!)).ssrCrystals

describe("the crystals left for a banner", () => {
	it("are what its row has: the total less what the banners before it took", () => {
		const plan = planOf([row(JAN, 1), row(FEB, 2), row(APR, 1)])
		const { rows } = projectBannerResources(plan)
		expect(rows.map(({ reservedFunding }) => reservedFunding.crystals)).toEqual([1, 2, 1])
		expect([JAN, FEB, APR].map((target) => totalBy(target, plan))).toEqual([4, 5, 6])
		// Its own copies are not off: FEB has 4 to use, and uses 2 of them.
		expect([JAN, FEB, APR].map((target) => ssrCrystalsLeft(target, plan))).toEqual([4, 4, 3])
		expect(rows.map(({ ssrCrystals }) => ssrCrystals)).toEqual([4, 4, 3])
	})

	it("for a banner not in the plan, are what its row would have once added", () => {
		const plan = planOf([row(JAN, 1), row(FEB, 2), row(APR, 1)])
		expect(ssrCrystalsLeft(MAR, plan)).toBe(2)
		const added = [plan.userPlannedBannerData[0], plan.userPlannedBannerData[1], row(MAR, 1), plan.userPlannedBannerData[2]]
		expect(projectBannerResources({ ...plan, userPlannedBannerData: added }).rows[2].ssrCrystals).toBe(2)
	})

	it("count neither row of a banner planned twice", () => {
		const plan = planOf([row(JAN, 1), row(FEB, 1), row(FEB, 1)])
		expect(ssrCrystalsLeft(FEB, plan)).toBe(4)
		expect(projectBannerResources(plan).rows.map(({ ssrCrystals }) => ssrCrystals)).toEqual([4, 4, 3])
		// And both are off for the next banner.
		expect(ssrCrystalsLeft(APR, plan)).toBe(3)
	})

	it.each([
		["paid by a selector ticket", planOf([row(JAN, 1)], { support_selector_ticket: 1 })],
		["left out of the projection", planOf([row(JAN, 1, { excluded_from_projection: true })])],
		["over before the balances are from", planOf([row(banner(6, "2026-12-01", "2026-12-10"), 1)])],
		["of an uma, which crystals can't buy", planOf([row(JAN, 1, { banner_support: undefined, banner_uma: { ...JAN, umas: [] } as unknown as BannerUma })])],
	])("take nothing off for a copy %s", (_, plan) => {
		expect(ssrCrystalsLeft(FEB, plan)).toBe(5)
		expect(totalBy(FEB, plan)).toBe(5)
	})

	it("take off what a support step-up on the same plan takes", () => {
		const stepUp = { ...JAN, card_type: "support", banner_count: 2, max_steps: 10, jp_cutoff_date: null, image: null } as unknown as BannerStepUp
		const plan = planOf([row(JAN, 2, { banner_support: undefined, banner_step_up: stepUp })])
		expect(projectBannerResources(plan).rows[0].reservedFunding.crystals).toBe(2)
		expect(ssrCrystalsLeft(FEB, plan)).toBe(3)
	})

	it("take off only the crystals there were, not every copy asked for", () => {
		const plan = planOf([row(JAN, 9)])
		// 4 by January, all taken, and one more by the end of February.
		expect(ssrCrystalsLeft(FEB, plan)).toBe(1)
	})

	it("follow the order the rows are charged in when one banner runs around another", () => {
		const plan = planOf([row(AROUND, 2), row(JAN, 1)])
		// AROUND goes first, so its two are off JAN, and JAN's one is not off AROUND.
		expect(ssrCrystalsLeft(JAN, plan)).toBe(2)
		expect(ssrCrystalsLeft(AROUND, plan)).toBe(5)
		expect(projectBannerResources(plan).rows.map(({ ssrCrystals }) => ssrCrystals)).toEqual([5, 2])
	})

	it("are none, never fewer, when the banner around it takes ones that come later", () => {
		const plan = planOf([row(AROUND, 5), row(JAN, 1)])
		expect(projectBannerResources(plan).rows[1].ssrCrystals).toBe(-1)
		expect(ssrCrystalsLeft(JAN, plan)).toBe(0)
	})

	it("run to the banner's end, as the total does, on a row counted to its start", () => {
		const plan = planOf([row(JAN, 1), row(FEB, 1, { count_to: "start" })])
		expect(projectBannerResources(plan).rows[1].ssrCrystals).toBe(3)
		expect(totalBy(FEB, plan)).toBe(5)
		expect(ssrCrystalsLeft(FEB, plan)).toBe(4)
	})

	it("are not worked out for a plan that asks for no copies, and never change the plan", () => {
		expect(ssrCrystalsLeft(FEB, planOf([row(JAN, 0)]))).toBeNull()
		expect(ssrCrystalsLeft(FEB, planOf([]))).toBeNull()
		const plan = planOf([row(JAN, 1), row(FEB, 1)])
		const [rows, before] = [[...plan.userPlannedBannerData], projectBannerResources(plan)]
		ssrCrystalsLeft(MAR, plan)
		expect(plan.userPlannedBannerData).toEqual(rows)
		expect(projectBannerResources(plan).rows).toEqual(before.rows)
	})
})

describe("the panel", () => {
	const cells = (rows: UserPlannedBanner[], picked: BannerSupport) => {
		sessionStorage.setItem("uncapCrystals.selectedBannerId", String(picked.id))
		const { constants, ...plan } = planOf(rows)
		const calculator = { ...plan, calculationConstants: constants, characterNicknames: {} } as unknown as CalculatorContextType
		const { container } = render(<CalculatorContext.Provider value={calculator}><UncapCrystalsPanel /></CalculatorContext.Provider>)
		expect(screen.getByText("SSR")).toBeInTheDocument()
		return [...container.querySelectorAll(".grid > div")].slice(2).map((cell) => cell.textContent)
	}

	it("says what is left of the SSR crystals, and leaves SR and the shards alone", () => {
		expect(cells([row(JAN, 1), row(FEB, 2)], MAR)).toEqual(["2 of 5 left", "3 Crystals", "0 Shards", "0 Shards"])
	})

	it.each([
		["takes no crystals", [row(JAN, 0)], MAR],
		["takes them only on the banner itself", [row(FEB, 2)], FEB],
		["takes them only later", [row(APR, 2)], MAR],
	])("reads as it did for a plan that %s", (_, rows, picked) => {
		expect(cells(rows, picked)).toEqual(["5 Crystals", "3 Crystals", "0 Shards", "0 Shards"])
	})
})
