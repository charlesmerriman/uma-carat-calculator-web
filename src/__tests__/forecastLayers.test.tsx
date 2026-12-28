/**
 * The forecast's optional layers (CaratForecastChart, FORECAST_LAYERS): every
 * one is off until it is ticked, and stays as it was left on this device. The
 * plot is a stand-in that writes down what it was asked to draw, since jsdom
 * has no layout for Recharts to measure.
 */
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { CaratForecastChart } from "../components/carat-calculator/CaratForecastChart"
import { PLOT_MARGIN, Y_AXIS_WIDTH, vertexUnderPointer } from "../components/carat-calculator/forecastAxis"
import type { PlotProps } from "../components/carat-calculator/ForecastPlot"
import { DEFAULT_CONSTANTS } from "../constants/gameConstants"
import { EMPTY_BANNER_RESOURCES } from "../hooks/bannerResources"
import type { HintBookStockStep, UserPlannedBanner, UserStats } from "../types"

const NOW = new Date("2027-01-01T09:00:00Z")
const LAYERS_KEY = "uma-planner-forecast-layers"

const context = {
	userStatsData: { current_carat: 5000 } as UserStats,
	clubRankData: [], teamTrialsRankData: [], championsMeetingRankData: [], leagueOfHeroesRankData: [],
	anniversaryEventData: [], userPlannedPurchaseData: [], incomeLedger: [], fullIncomeLedger: [],
	championsMeetingData: [{ id: 1, name: "CM 20", start_date: "2027-01-06T22:00:00Z", end_date: "2027-01-12T21:59:59Z" }],
	leagueOfHeroesData: [], scenarioData: [], hintBookStock: [] as HintBookStockStep[],
	calculationConstants: DEFAULT_CONSTANTS,
	userPlannedBannerData: [{
		id: 1, number_of_pulls: 0, reserved_copies: 0,
		banner_uma: { id: 1, name: "Banner", umas: [], free_pulls: 0, banner_timeline: { id: 1, name: "Banner", start_date: "2027-01-10T22:00:00Z", end_date: "2027-01-20T21:59:59Z" } },
	}] as unknown as UserPlannedBanner[],
}
vi.mock("../services/CalculatorContext", () => ({ useCalculatorData: () => context }))

const drawn = vi.hoisted(() => ({ props: null as unknown }))
vi.mock("../components/carat-calculator/ForecastPlot", () => ({
	default: (props: unknown) => {
		drawn.props = props
		return <div data-testid="plot" />
	},
}))
const plot = () => drawn.props as PlotProps

const open = async () => {
	render(
		<CaratForecastChart
			resources={[EMPTY_BANNER_RESOURCES]} backgroundSpends={[]} now={NOW} position="bottom"
			onMove={() => {}} scrollIntoViewOnMount={false} onSelectBanner={() => {}}
		/>,
	)
	await screen.findByTestId("plot")
}
const tick = (name: string) => screen.getByRole("checkbox", { name })

describe("the forecast's optional layers", () => {
	beforeEach(() => {
		localStorage.clear()
		context.userStatsData = { current_carat: 5000 } as UserStats
	})

	it("start off, every one", async () => {
		await open()
		for (const box of screen.getAllByRole("checkbox")) expect(box).not.toBeChecked()
		expect(plot().showTickets).toBe(false)
	})

	it("are remembered once ticked", async () => {
		await open()
		fireEvent.click(tick("Tickets"))
		expect(plot().showTickets).toBe(true)
		expect(JSON.parse(localStorage.getItem(LAYERS_KEY) ?? "")).toMatchObject({ tickets: true, paid: false })
	})

	it("come back as they were left, whatever else is stored", async () => {
		localStorage.setItem(LAYERS_KEY, JSON.stringify({ tickets: true, counts: "yes", gone: true }))
		await open()
		expect(tick("Tickets")).toBeChecked()
		// Not a boolean, so it reads as off; a layer that no longer exists is ignored.
		expect(tick("Carat counts")).not.toBeChecked()
	})
})

describe("the view", () => {
	const UNIT_KEY = "uma-planner-forecast-unit"
	const pressed = () => screen.getAllByRole("button", { pressed: true }).map((button) => button.textContent)
	beforeEach(() => localStorage.clear())

	it.each([[null], ["gems"]])("is Carats until another is picked (stored: %s)", async (stored) => {
		if (stored) localStorage.setItem(UNIT_KEY, stored)
		await open()
		expect(pressed()).toEqual(["Carats"])
		expect(plot()).toMatchObject({ unit: "carats", shardSeries: null, bookSeries: null })
	})

	it("comes back as it was left", async () => {
		await open()
		fireEvent.click(screen.getByRole("button", { name: "Shards" }))
		expect(localStorage.getItem(UNIT_KEY)).toBe("shards")
		cleanup()
		await open()
		expect(pressed()).toEqual(["Shards"])
	})
})

describe("Shards", () => {
	beforeEach(() => {
		localStorage.clear()
		context.userStatsData = { current_carat: 5000, ssr_crystals: 1, ssr_shards: 4, sr_crystals: 2, sr_shards: 10 } as UserStats
	})

	it("hands the plot a point for each of its own, and offers the layers that fit", async () => {
		await open()
		fireEvent.click(screen.getByRole("button", { name: "Shards" }))
		expect(plot().shardSeries).toHaveLength(plot().forecast.points.length)
		expect(plot().shardSeries?.[0]).toMatchObject({ ssrShards: 24, srHeight: 2.5 })
		expect(screen.getAllByRole("checkbox").map((box) => box.id)).toEqual(["forecast-layer-events", "forecast-layer-days"])
	})

	it("lists shards by the day, and carats again in the Carats view", async () => {
		context.incomeLedger = [{ date: "2027-01-05T22:00:00Z", kind: "event", source_id: 1, name: "Story", is_predicted: false, event_number: null, carats: 90, uma_tickets: 0, support_tickets: 0, ssr_shards: 3, ssr_crystals: 0, sr_shards: 8, sr_crystals: 0 }] as never[]
		await open()
		fireEvent.click(tick("Day by day"))
		act(() => plot().onPickDay?.(new Date("2027-01-05T12:00:00Z").getTime(), { x: 0, y: 0 }))
		expect(screen.getByRole("columnheader", { name: "Carats" })).toBeInTheDocument()
		fireEvent.click(screen.getByRole("button", { name: "Shards" }))
		expect(screen.getAllByRole("columnheader").map((head) => head.textContent)).toEqual(["SSR shards", "SR shards"])
		expect(screen.getByRole("row", { name: /Story/ })).toHaveTextContent("Story38")
		context.incomeLedger = []
	})
})

describe("Hint Books", () => {
	const stats = { current_carat: 5000, hint_books: 40, hint_textbooks: 20, rare_hint_books: 35, rare_hint_textbooks: 7 } as UserStats
	beforeEach(() => {
		localStorage.clear()
		context.userStatsData = stats
		context.hintBookStock = [{ source: "shop", start: null, hint_book_amount: 4, hint_textbook_amount: 2, rare_hint_book_amount: 2, rare_hint_textbook_amount: 1 }]
	})
	afterEach(() => {
		context.hintBookStock = []
	})
	const chart = () => (
		<CaratForecastChart
			resources={[EMPTY_BANNER_RESOURCES]} backgroundSpends={[]} now={NOW} position="bottom"
			onMove={() => {}} scrollIntoViewOnMount={false} onSelectBanner={() => {}}
		/>
	)
	const last = () => plot().bookSeries?.at(-1)?.books

	it("starts at what is held, and moves when a shop is switched off", async () => {
		const { rerender } = render(chart())
		await screen.findByTestId("plot")
		fireEvent.click(screen.getByRole("button", { name: "Hint Books" }))
		expect(plot().bookSeries?.[0].books).toEqual([40, 20, 35, 7])
		// One restock, on Feb 2.
		expect(last()).toEqual([44, 22, 37, 8])
		context.userStatsData = { ...stats, monthly_shop_books: false }
		rerender(chart())
		await waitFor(() => expect(last()).toEqual([40, 20, 35, 7]))
	})

	it("offers the layers that fit, and lists books by the day", async () => {
		await open()
		fireEvent.click(screen.getByRole("button", { name: "Hint Books" }))
		expect(screen.getAllByRole("checkbox").map((box) => box.id)).toEqual(["forecast-layer-events", "forecast-layer-days"])
		fireEvent.click(tick("Day by day"))
		act(() => plot().onPickDay?.(new Date("2027-02-02T12:00:00Z").getTime(), { x: 0, y: 0 }))
		expect(screen.getAllByRole("columnheader").map((head) => head.textContent)).toEqual(["Book", "Textbook", "Rare Book", "Rare Textbook"])
		expect(screen.getByRole("row", { name: /Friend Point Exchange/ })).toHaveTextContent("Friend Point Exchange4221")
	})
})

describe("Events", () => {
	beforeEach(() => localStorage.clear())

	it("are marked once ticked, in every view", async () => {
		await open()
		expect(plot().events).toBeNull()
		fireEvent.click(tick("Events"))
		expect(plot().events?.map((event) => event.name)).toEqual(["CM 20"])
		for (const view of ["Pulls", "Shards", "Hint Books"]) {
			fireEvent.click(screen.getByRole("button", { name: view }))
			expect(tick("Events")).toBeChecked()
			expect(plot().events).toHaveLength(1)
		}
	})
})

describe("Day by day", () => {
	beforeEach(() => {
		localStorage.clear()
		context.userStatsData = { current_carat: 5000 } as UserStats
	})
	const heading = () => screen.getByRole("heading", { level: 3 })
	const button = (name: string) => screen.getByRole("button", { name })
	const pick = (at: string) => act(() => plot().onPickDay?.(new Date(at).getTime(), { x: 0, y: 0 }))

	it("shows nothing, and takes no click, until it is ticked", async () => {
		await open()
		expect(screen.queryByRole("heading", { level: 3 })).toBeNull()
		expect(plot().onPickDay).toBeUndefined()
		expect(plot().pickedDay).toBeNull()
	})

	it("names the banner whose row stopped before a reward of the same day", async () => {
		const gift = { date: "2027-01-20T22:00:00Z", kind: "event", source_id: 1, name: "Late gift", is_predicted: false, event_number: null, carats: 300, uma_tickets: 0, support_tickets: 0, ssr_shards: 0, ssr_crystals: 0, sr_shards: 0, sr_crystals: 0 }
		context.incomeLedger = [gift] as never[]
		await open()
		fireEvent.click(tick("Day by day"))
		pick("2027-01-20T23:59:59.999Z")
		const group = screen.getByText("After Banner ends").closest("tbody")
		expect(group).toHaveTextContent("Late gift300")
		pick("2027-01-19T23:59:59.999Z")
		expect(screen.queryByText(/^After/)).toBeNull()
		context.incomeLedger = []
	})

	it("opens on tomorrow, the first whole day, and goes no further back", async () => {
		await open()
		fireEvent.click(tick("Day by day"))
		expect(heading()).toHaveTextContent("2027/1/2 UTC")
		expect(button("Previous day")).toBeDisabled()
		fireEvent.click(button("Next day"))
		expect(heading()).toHaveTextContent("2027/1/3 UTC")
		expect(plot().pickedDay).toBe(new Date("2027-01-03T23:59:59.999Z").getTime())
		fireEvent.click(button("Previous day"))
		expect(heading()).toHaveTextContent("2027/1/2 UTC")
	})

	it("goes to the day that is clicked, whatever the hour, and stops at the chart's last one", async () => {
		await open()
		fireEvent.click(tick("Day by day"))
		pick("2027-01-20T21:59:59Z")
		expect(heading()).toHaveTextContent("2027/1/20 UTC")
		pick("2027-06-01T00:00:00Z")
		expect(button("Next day")).toBeDisabled()
		// Today, where the line starts: still tomorrow's list.
		pick("2027-01-01T00:00:00Z")
		expect(heading()).toHaveTextContent("2027/1/2 UTC")
	})

	it("starts the day after a set balance date, not after today", async () => {
		context.userStatsData = { current_carat: 5000, balances_at: "2026-12-07T18:00:00Z" } as UserStats
		await open()
		fireEvent.click(tick("Day by day"))
		expect(heading()).toHaveTextContent("2026/12/8 UTC")
	})

	it("can be ticked in the Pulls view too, where the carats view's own layers are not offered", async () => {
		await open()
		fireEvent.click(button("Pulls"))
		expect(screen.queryByRole("checkbox", { name: "Tickets" })).toBeNull()
		fireEvent.click(tick("Day by day"))
		pick("2027-01-05T12:00:00Z")
		expect(heading()).toHaveTextContent("2027/1/5 UTC")
	})
})

describe("Zoom", () => {
	const plan = context.userPlannedBannerData
	const DAY = 86_400_000
	beforeEach(() => {
		localStorage.clear()
		context.userStatsData = { current_carat: 5000 } as UserStats
		vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} })
		context.userPlannedBannerData = [{
			id: 1, number_of_pulls: 0, reserved_copies: 0,
			banner_uma: { id: 1, name: "Far", umas: [], free_pulls: 0, banner_timeline: { id: 1, name: "Far", start_date: "2028-01-10T22:00:00Z", end_date: "2028-01-20T21:59:59Z" } },
		}] as unknown as UserPlannedBanner[]
	})
	afterEach(() => {
		context.userPlannedBannerData = plan
		vi.unstubAllGlobals()
	})
	const slide = (name: string, value: number) => fireEvent.change(screen.getByRole("slider", { name }), { target: { value } })
	const drawnDays = () => Math.round((plot().forecast.end - plot().forecast.start) / DAY)
	const heading = () => screen.getByRole("heading", { level: 3 })

	it("is offered on a long plan only, whatever is stored", async () => {
		localStorage.setItem(LAYERS_KEY, JSON.stringify({ zoom: true }))
		context.userPlannedBannerData = plan
		await open()
		expect(screen.queryByRole("checkbox", { name: "Zoom" })).toBeNull()
		expect(screen.queryByRole("slider")).toBeNull()
		expect(plot().zoomed).toBe(false)
	})

	it("opens on the whole plan, draws what the handles leave, and All puts it back", async () => {
		await open()
		fireEvent.click(tick("Zoom"))
		const whole = drawnDays()
		expect(plot().zoomed).toBe(false)
		slide("From", 100)
		slide("To", 160)
		expect(plot().zoomed).toBe(true)
		// 60 days, from the end of the day before.
		expect(drawnDays()).toBe(60)
		expect(screen.getByRole("slider", { name: "From" })).toHaveAttribute("aria-valuetext", "2027/4/11")
		expect(screen.getByRole("slider", { name: "To" })).toHaveAttribute("aria-valuetext", "2027/6/9")
		fireEvent.click(screen.getByRole("button", { name: "All" }))
		expect(drawnDays()).toBe(whole)
	})

	it("never shows less than four weeks, and the part between the handles moves both", async () => {
		await open()
		fireEvent.click(tick("Zoom"))
		slide("To", 5)
		expect(drawnDays()).toBe(28)
		slide("Zoom", 40)
		expect(screen.getByRole("slider", { name: "From" })).toHaveValue("40")
		expect(screen.getByRole("slider", { name: "To" })).toHaveValue("68")
		fireEvent.click(screen.getByRole("button", { name: "3 months" }))
		expect(screen.getByRole("slider", { name: "From" })).toHaveValue("40")
		expect(drawnDays()).toBe(91)
	})

	it("holds the picked day inside the part shown", async () => {
		await open()
		fireEvent.click(tick("Zoom"))
		fireEvent.click(tick("Day by day"))
		expect(heading()).toHaveTextContent("2027/1/2 UTC")
		slide("From", 100)
		expect(heading()).toHaveTextContent("2027/4/11 UTC")
		expect(screen.getByRole("button", { name: "Previous day" })).toBeDisabled()
	})

	it("goes back to the whole plan when it is unticked, and is ticked in the Pulls view too", async () => {
		await open()
		fireEvent.click(screen.getByRole("button", { name: "Pulls" }))
		fireEvent.click(tick("Zoom"))
		slide("From", 100)
		expect(plot().zoomed).toBe(true)
		fireEvent.click(tick("Zoom"))
		expect(plot().zoomed).toBe(false)
		fireEvent.click(tick("Zoom"))
		expect(plot().zoomed).toBe(false)
	})
})

describe("vertexUnderPointer", () => {
	it("is the vertex nearest the pointer, and the end one past either end of the plot", () => {
		const left = 100 + PLOT_MARGIN.left + Y_AXIS_WIDTH
		const chart = { getBoundingClientRect: () => ({ left: 100, right: left + 1000 + PLOT_MARGIN.right }) }
		const at = (clientX: number) =>
			vertexUnderPointer([{ t: 0 }, { t: 30 }, { t: 100 }], { currentTarget: chart, clientX } as unknown as React.MouseEvent, 0, 100)
		expect(at(left + 140)).toBe(0)
		expect(at(left + 160)).toBe(30)
		expect(at(left + 640)).toBe(30)
		expect(at(left + 660)).toBe(100)
		expect(at(90)).toBe(0)
		expect(at(left + 2000)).toBe(100)
	})
})
