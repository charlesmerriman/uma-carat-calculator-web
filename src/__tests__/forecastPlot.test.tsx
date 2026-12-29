/**
 * The forecast's screen-reader list says each banner's carats as its row does:
 * rounded down to the ten (shownCarats). jsdom draws no chart, and the list is
 * beside it.
 */
import { render, screen } from "@testing-library/react"
import { expect, it } from "vitest"
import ForecastPlot from "../components/carat-calculator/ForecastPlot"
import type { CaratForecast, ForecastMarker } from "../utils/caratForecast"

const at = (day: string) => new Date(`${day}T21:59:59Z`).getTime()
const dot = (index: number, day: string, extra: Partial<ForecastMarker>): ForecastMarker => ({
	index, t: at(day), before: 0, after: 0, excluded: false, paidBefore: 0, paidAfter: 0, stepUp: false, ...extra,
})

it("lists the figures the rows show", () => {
	const forecast: CaratForecast = {
		start: at("2027-01-01"), end: at("2027-03-01"),
		points: [{ t: at("2027-01-01"), value: 0, paid: 0, umaTickets: 0, supportTickets: 0, ssrShards: 0 }],
		markers: [
			dot(0, "2027-01-12", { before: 145_035, after: 130_035 }),
			dot(1, "2027-02-01", { before: 9_999.5, after: -5_000.5, paidBefore: 1_555, paidAfter: 1_505 }),
		],
	}
	render(
		<ForecastPlot
			forecast={forecast} unit="carats" showPaid={false} showCounts={false} showTickets={false}
			pullSeries={[{ t: forecast.start, uma: 0, support: 0 }]} skipMarkers={[]} events={null} shardSeries={null} bookSeries={null} shardsPerCrystal={20} pityPulls={200} pullCost={150}
			bannerName={({ index }) => `Banner ${index}`} endDateOf={(marker) => new Date(marker.t).toISOString()} isCounted={() => false}
			onSelectMarker={() => {}} pickedDay={null} zoomed={false}
		/>,
	)
	const [first, second] = screen.getAllByRole("listitem")
	expect(first).toHaveTextContent("145,030 free carats available, 130,030 left after its pulls")
	expect(second).toHaveTextContent("9,990 free carats available, -5,010 left after its pulls; 50 paid carats spent, 1,500 left")
})
