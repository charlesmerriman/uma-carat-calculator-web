/**
 * The forecast's optional layers (CaratForecastChart, FORECAST_LAYERS): every
 * one is off until it is ticked, and stays as it was left on this device. The
 * plot is a stand-in that writes down what it was asked to draw, since jsdom
 * has no layout for Recharts to measure.
 */
import { fireEvent, render, screen } from "@testing-library/react"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { CaratForecastChart } from "../components/carat-calculator/CaratForecastChart"
import type { PlotProps } from "../components/carat-calculator/ForecastPlot"
import { DEFAULT_CONSTANTS } from "../constants/gameConstants"
import { EMPTY_BANNER_RESOURCES } from "../hooks/bannerResources"
import type { UserPlannedBanner, UserStats } from "../types"

const NOW = new Date("2027-01-01T09:00:00Z")
const LAYERS_KEY = "uma-planner-forecast-layers"

const context = {
	userStatsData: { current_carat: 5000 } as UserStats,
	clubRankData: [], teamTrialsRankData: [], championsMeetingRankData: [], leagueOfHeroesRankData: [],
	anniversaryEventData: [], userPlannedPurchaseData: [], incomeLedger: [], fullIncomeLedger: [],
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
	beforeEach(() => localStorage.clear())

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
