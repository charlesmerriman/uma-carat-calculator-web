import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import type { ReactNode } from "react"
import { MemoryRouter } from "react-router-dom"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { SelectorTicket } from "../components/selectors/SelectorTicket"
import { StepUpSelectionPicker } from "../components/selectors/StepUpSelectionPicker"
import type { PlannedProduct } from "../hooks/useSelectorPlanner"
import { TestQueryProvider } from "../test/TestQueryProvider"
import type { AnniversaryEventProduct, BannerStepUp, BannerSupport, BannerUma, UserStepUpSelection } from "../types"

/**
 * The Selectors page's two pickers: filters and a sort over the eligible cards.
 * WHAT IS ELIGIBLE is eligibleCardCatalogue.test.ts's; here, that a filter only
 * narrows and orders what is drawn, and touches no pick.
 */

const timeline = { id: 1, name: "Window", banner_category: "standard", start_date: "2099-01-01T22:00:00Z", end_date: "2099-02-01T21:59:59Z", is_predicted: false }
const banner = (id: number, more: object) => ({ id, name: `Banner ${id}`, banner_timeline: timeline, admin_comments: "", free_pulls: 0, is_recommended: false, ...more })
const uma = (id: number, name: string, first_jp_date: string) => ({ id, name, image: `${name}.png`, first_jp_date, is_time_limited: false, is_three_star: true })
const card = (id: number, name: string, first_jp_date: string, card_type: string) => ({ id, name, image: `${name}.png`, first_jp_date, card_type, rarity: 3 })

const UMAS = [banner(1, { umas: [
	uma(1, "Gold Ship", "2021-02-01"), uma(2, "Maruzensky", "2021-03-01"), uma(3, "Oguri Cap", "2021-04-01"), uma(4, "Too New", "2024-01-01"),
] })] as unknown as BannerUma[]
const CARDS = [banner(2, { support_cards: [
	card(11, "Fine Motion", "2021-02-01", "wit"), card(12, "Kitasan Black", "2021-03-01", "speed"), card(13, "Super Creek", "2021-04-01", "stamina"),
] })] as unknown as BannerSupport[]

const apt = (mile: number, front: number) => ({ turf: 8, dirt: 1, short: 3, mile, medium: 6, long: 4, front, pace: 5, late: 2, end: 1 })
const CATALOGUE = {
	umas: [
		{ id: 1, name: "Gold Ship", apt: apt(2, 1), growth: { stamina: 20, power: 10 } },
		{ id: 2, name: "Maruzensky", apt: apt(7, 8), growth: { speed: 20 } },
		{ id: 3, name: "Oguri Cap", apt: apt(7, 4), growth: { power: 20, speed: 10 } },
	],
	support_cards: [
		{ id: 11, name: "Fine Motion", card_type: "wit", rarity: 3, gold_types: ["speed"] },
		{ id: 12, name: "Kitasan Black", card_type: "speed", rarity: 3, gold_types: ["speed"] },
		{ id: 13, name: "Super Creek", card_type: "stamina", rarity: 3, gold_types: ["recovery"] },
	],
	skills: [],
}
const load = vi.hoisted(() => ({ catalogue: vi.fn() }))
vi.mock("../services/pvpTeamFetchCalls", () => ({ loadPvpCatalogue: load.catalogue }))

beforeEach(() => {
	load.catalogue.mockReset().mockResolvedValue(CATALOGUE)
	vi.stubGlobal("fetch", vi.fn(() => Promise.resolve(new Response("{}", { status: 404 }))))
})

const wrapper = ({ children }: { children: ReactNode }) => (
	<TestQueryProvider><MemoryRouter>{children}</MemoryRouter></TestQueryProvider>
)

function openTicket(product_type: "uma_selector" | "support_selector", targetUma: number | null = null) {
	const onChange = vi.fn()
	const product = { id: 5, product_type, name: "$21 Selector", usd_cost: 21, jp_cutoff_date: "2022-01-01" } as unknown as AnniversaryEventProduct
	const line = { product, quantity: 1, isPaidOut: false, purchase: { product: 5, quantity: 1, target_uma: targetUma, target_support: null } } as unknown as PlannedProduct
	render(
		<SelectorTicket
			line={line} umaBannerData={UMAS} supportBannerData={CARDS}
			isUndated={false} hasEnded={false} onQuantityChange={() => {}} onTargetChange={(_line, target) => onChange(target)}
		/>,
		{ wrapper }
	)
	fireEvent.click(document.querySelector<HTMLElement>("button[aria-haspopup='dialog']")!)
	return { onChange, dialog: within(screen.getByRole("dialog")) }
}

const tiles = () => [...screen.getByRole("dialog").querySelectorAll("button span.line-clamp-2")].map((name) => name.textContent)
const chip = (group: string, name: string) => within(screen.getByRole("group", { name: group })).getByRole("button", { name })
const sortBy = (value: string) => fireEvent.change(screen.getByRole("combobox", { name: "Sort by" }), { target: { value } })

describe("a selector ticket's picker", () => {
	it("starts on every eligible card, newest first, and says how many", () => {
		openTicket("support_selector")
		expect(tiles()).toEqual(["Super Creek", "Kitasan Black", "Fine Motion"])
		expect(screen.getByText("3 eligible cards")).toBeInTheDocument()
	})

	it("narrows by several types at once and says how many are left", () => {
		const { onChange, dialog } = openTicket("support_selector")
		fireEvent.click(chip("Card type", "Wit"))
		fireEvent.click(chip("Card type", "Speed"))
		expect(tiles()).toEqual(["Kitasan Black", "Fine Motion"])
		expect(screen.getByText("2 of 3 eligible cards")).toBeInTheDocument()
		fireEvent.click(dialog.getByRole("button", { name: /Fine Motion/ }))
		expect(onChange).toHaveBeenCalledWith({ uma: null, support: 11 })
	})

	it("filters by gold skill once the catalogue is in, and never by rarity: a ticket gives an SSR", async () => {
		openTicket("support_selector")
		fireEvent.click(screen.getByRole("button", { name: "Filters" }))
		await screen.findByRole("group", { name: "Gold skill" })
		fireEvent.click(chip("Gold skill", "Recovery"))
		expect(tiles()).toEqual(["Super Creek"])
		expect(screen.queryByRole("group", { name: "Rarity" })).toBeNull()
	})

	it("filters umas by distance and growth, and sorts them, without widening the cutoff", async () => {
		openTicket("uma_selector")
		fireEvent.click(screen.getByRole("button", { name: "Filters" }))
		await screen.findByRole("group", { name: "Growth" })
		expect(screen.queryByRole("group", { name: "Stars" })).toBeNull()
		fireEvent.click(chip("Distance", "Mile"))
		expect(tiles()).toEqual(["Oguri Cap", "Maruzensky"])
		sortBy("apt_front")
		expect(tiles()).toEqual(["Maruzensky", "Oguri Cap"])
		fireEvent.click(chip("Growth", "Power"))
		expect(tiles()).toEqual(["Oguri Cap"])
		fireEvent.click(screen.getByRole("button", { name: "Reset filters" }))
		expect(tiles()).toHaveLength(3)
		expect(tiles()).not.toContain("Too New")
	})

	it("leaves out the filters it has nothing for when the catalogue doesn't load", async () => {
		load.catalogue.mockRejectedValue(new Error("down"))
		openTicket("uma_selector")
		await waitFor(() => expect(screen.queryByRole("group", { name: "Distance" })).toBeNull())
		fireEvent.click(screen.getByRole("button", { name: "Filters" }))
		expect(screen.queryByRole("group", { name: "Growth" })).toBeNull()
		expect(screen.queryByRole("option", { name: "Mile" })).toBeNull()
		sortBy("name")
		expect(tiles()).toEqual(["Gold Ship", "Maruzensky", "Oguri Cap"])
	})

	it("keeps the pick on the tile while the filters hide it, and starts clean next time", async () => {
		const { onChange, dialog } = openTicket("uma_selector", 1)
		await waitFor(() => expect(load.catalogue).toHaveBeenCalled())
		fireEvent.click(chip("Distance", "Mile"))
		await waitFor(() => expect(tiles()).not.toContain("Gold Ship"))
		expect(screen.getByRole("button", { name: "$21 Selector: Gold Ship. Choose a different card." })).toBeInTheDocument()
		expect(onChange).not.toHaveBeenCalled()
		fireEvent.click(dialog.getByRole("button", { name: "Close card picker" }))
		fireEvent.click(document.querySelector<HTMLElement>("button[aria-haspopup='dialog']")!)
		expect(tiles()).toContain("Gold Ship")
	})
})

describe("a step-up's picker", () => {
	it("filters the candidates alone: the ten slots and their default keep every card", async () => {
		const onChange = vi.fn()
		const stepUp = { id: 7, name: "Select Step-Up", card_type: "uma", jp_cutoff_date: "2022-01-01" } as unknown as BannerStepUp
		render(
			<StepUpSelectionPicker stepUp={stepUp} selections={[]} umaBannerData={UMAS} supportBannerData={CARDS} onClose={() => {}} onChange={onChange} />,
			{ wrapper }
		)
		const header = () => screen.getByText(/\(default\)/).textContent
		expect(header()).toContain("3/10 (default) · 3 eligible umas")
		await waitFor(() => expect(load.catalogue).toHaveBeenCalled())
		fireEvent.click(chip("Distance", "Mile"))
		await waitFor(() => expect(tiles()).toEqual(["Oguri Cap", "Maruzensky"]))
		expect(header()).toContain("3/10 (default) · 2 of 3 eligible umas")
		sortBy("name")
		expect(tiles()).toEqual(["Maruzensky", "Oguri Cap"])
		expect(onChange).not.toHaveBeenCalled()
	})

	const pickerFor = (banner_count: number, selections: UserStepUpSelection[], onChange = vi.fn()) => {
		const stepUp = { id: 7, name: "Select Step-Up", card_type: "uma", jp_cutoff_date: "2022-01-01", banner_count } as unknown as BannerStepUp
		render(
			<StepUpSelectionPicker stepUp={stepUp} selections={selections} umaBannerData={UMAS} supportBannerData={CARDS} onClose={() => {}} onChange={onChange} />,
			{ wrapper }
		)
		return onChange
	}
	const marker = (name: string) => screen.getByRole("button", { name })

	it("has the one star on a step-up sold once", () => {
		const onChange = pickerFor(1, [])
		expect(marker("Guarantee slot 1 at step 5")).toHaveAttribute("aria-pressed", "true")
		expect(screen.queryByRole("list", { name: "Step 5 picks" })).toBeNull()
		expect(screen.queryByRole("button", { name: /round/ })).toBeNull()
		fireEvent.click(marker("Guarantee slot 2 at step 5"))
		const rows: UserStepUpSelection[] = onChange.mock.calls[0][0]
		expect(rows.map((row) => [row.is_target, row.later_pick])).toEqual([[false, null], [true, null], [false, null]])
	})

	it("has a marker per round on one sold more than once, and a round follows the one before", () => {
		const onChange = pickerFor(2, [])
		// The untouched default: one card, on both rounds.
		expect(marker("Guarantee slot 1 at step 5, round 1")).toHaveAttribute("aria-pressed", "true")
		expect(marker("Guarantee slot 1 at step 5, round 2")).toHaveAttribute("aria-pressed", "true")
		fireEvent.click(marker("Guarantee slot 3 at step 5, round 2"))
		const rows: UserStepUpSelection[] = onChange.mock.calls[0][0]
		expect(rows.map((row) => [row.is_target, row.later_pick])).toEqual([[true, null], [false, null], [false, 2]])
		cleanup()

		pickerFor(2, rows)
		expect(marker("Guarantee slot 1 at step 5, round 2")).toHaveAttribute("aria-pressed", "false")
		expect(marker("Guarantee slot 3 at step 5, round 2")).toHaveAttribute("aria-pressed", "true")
		const picks = within(screen.getByRole("list", { name: "Step 5 picks" })).getAllByRole("listitem")
		expect(picks).toHaveLength(2)
		expect(new Set(picks.map((pick) => pick.textContent?.split(": ")[1])).size).toBe(2)
	})
})
