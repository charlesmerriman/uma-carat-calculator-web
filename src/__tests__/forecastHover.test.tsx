/**
 * The forecast's readout after a zoom. A dot reports the pointer entering and
 * leaving it, but a dot the zoom removes from under the pointer never reports
 * leaving, and its banner's readout stayed up on every other day.
 * And the shards view's readouts, off a dot and off the line.
 */
import { cloneElement, type ReactElement } from "react"
import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import { expect, it, vi } from "vitest"
import ForecastPlot from "../components/carat-calculator/ForecastPlot"
import type { CaratForecast, ForecastMarker, ShardPoint } from "../utils/caratForecast"

// jsdom measures every box as 0, and Recharts draws nothing at that size.
vi.mock("recharts", async (original) => ({
	...(await original<typeof import("recharts")>()),
	ResponsiveContainer: ({ children }: { children: ReactElement<{ width: number; height: number }> }) =>
		cloneElement(children, { width: 800, height: 240 }),
}))

const at = (day: string) => new Date(`${day}T23:59:59.999Z`).getTime()
const DAYS = ["2027-01-01", "2027-01-08", "2027-01-15", "2027-01-22", "2027-01-29"]
const point = (day: string, marker?: number) => ({ t: at(day), value: 30_000, paid: 0, umaTickets: 0, supportTickets: 0, ssrShards: 0, marker })
const whole: CaratForecast = {
	start: at(DAYS[0]), end: at(DAYS[4]),
	points: DAYS.map((day, i) => point(day, i === 3 ? 0 : undefined)),
	markers: [{ index: 0, t: at(DAYS[3]), before: 30_000, after: 30_000, excluded: false, paidBefore: 0, paidAfter: 0, stepUp: false }],
}
/** The part before the banner, so its dot is gone. */
const zoomed: CaratForecast = { start: whole.start, end: at(DAYS[2]), points: whole.points.slice(0, 3), markers: [] }

const plot = (forecast: CaratForecast) => (
	<ForecastPlot
		forecast={forecast} unit="carats" showPaid={false} showCounts={false} showTickets={false}
		pullSeries={[{ t: forecast.start, uma: 0, support: 0 }]} skipMarkers={[]} events={null} shardSeries={null} shardsPerCrystal={20} pityPulls={200} pullCost={150}
		bannerName={() => "Test Banner"} endDateOf={(marker) => new Date(marker.t).toISOString()} isCounted={() => false}
		onSelectMarker={() => {}} pickedDay={null} zoomed={forecast !== whole}
	/>
)

it("lets go of a banner's readout when the zoom takes its dot away", async () => {
	vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener: () => {}, removeEventListener: () => {} }))
	const { container, rerender } = render(plot(whole))
	const chart = () => container.querySelector(".recharts-wrapper")!
	const dot = await waitFor(() => {
		const found = container.querySelector("g.cursor-pointer circle")
		expect(found).not.toBeNull()
		return found!
	})
	fireEvent.mouseOver(dot, { clientX: 600, clientY: 100 })
	fireEvent.mouseMove(dot, { clientX: 600, clientY: 100 })
	expect(await screen.findByText("Click to go to its row")).toBeInTheDocument()

	rerender(plot(zoomed))
	fireEvent.mouseMove(chart(), { clientX: 400, clientY: 100 })
	await waitFor(() => expect(screen.queryByText("Click to go to its row")).not.toBeInTheDocument())
	// The day under the pointer, not an empty box.
	expect(screen.getByText("30,000 carats")).toBeInTheDocument()
})

it("says what a banner's reserved copies take, off its dot, and the day's crystals off the line", async () => {
	vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener: () => {}, removeEventListener: () => {} }))
	const marker: ForecastMarker = { ...whole.markers[0], crystals: { before: 77, taken: 2 } }
	const series = DAYS.map((day, i): ShardPoint => ({
		t: at(day), ssrShards: i > 3 ? 37 : 77, ssrHeight: i > 3 ? 1.85 : 3.85, srHeight: 8.2,
		sr: { ssrCrystals: 0, ssrShards: 0, srCrystals: 8, srShards: 4 }, ...(i === 3 && { dot: marker }),
	}))
	const selected = vi.fn()
	const { container } = render(
		<ForecastPlot
			forecast={{ ...whole, markers: [marker] }} unit="shards" showPaid={false} showCounts={false} showTickets={false}
			pullSeries={[{ t: whole.start, uma: 0, support: 0 }]} shardSeries={series} shardsPerCrystal={20} skipMarkers={[]} events={null} pityPulls={200} pullCost={150}
			bannerName={() => "Test Banner"} endDateOf={({ t }) => new Date(t).toISOString()} isCounted={() => false}
			onSelectMarker={selected} pickedDay={null} zoomed={false}
		/>,
	)
	const dots = await waitFor(() => {
		const found = container.querySelectorAll("[data-forecast-dot]")
		expect(found).toHaveLength(1)
		return found
	})
	const target = dots[0].querySelector("circle")!
	fireEvent.mouseOver(target, { clientX: 600, clientY: 100 })
	fireEvent.mouseMove(target, { clientX: 600, clientY: 100 })
	expect(await screen.findByText("2 copies take 2 crystals, leaving 1")).toBeInTheDocument()
	expect(screen.getByText("3 crystals, 17 shards")).toBeInTheDocument()
	fireEvent.click(container.querySelector("[data-forecast-dot] circle")!)
	expect(selected).toHaveBeenCalledWith(marker)

	fireEvent.mouseMove(container.querySelector(".recharts-wrapper")!, { clientX: 780, clientY: 100 })
	await waitFor(() => expect(screen.queryByText("Click to go to its row")).not.toBeInTheDocument())
	expect(screen.getByRole("listitem")).toHaveTextContent("Test Banner")
	expect(screen.getByRole("listitem")).toHaveTextContent("3 crystals, 17 shards, 2 copies take 2 crystals, leaving 1")
})
