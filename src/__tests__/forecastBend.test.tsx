/**
 * When the forecast bends to its new shape (motion/forecast/bend.ts): for an edit,
 * with the chart on screen and drawn in. And that what is left behind is
 * the chart Recharts drew, nothing over it and nothing hidden.
 */
import { cloneElement, createElement, type ComponentType, type ReactElement } from "react"
import { act, render, screen, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import ForecastPlot from "../components/carat-calculator/ForecastPlot"
import { firstChange, pairLines, reached, type Corner } from "../motion/forecast/bendLine"
import { setMotionMode, type MotionMode } from "../services/motionStore"
import type { CaratForecast } from "../utils/caratForecast"

// jsdom measures every box as 0, and Recharts draws nothing at that size. The line's
// own way in is cut short: only an edit after it bends, and its time isn't the test's.
vi.mock("recharts", async (original) => {
	const recharts = await original<typeof import("recharts")>()
	return {
		...recharts,
		Area: (props: object) => createElement(recharts.Area as ComponentType<{ animationDuration: number }>, { ...props, animationDuration: 1 }),
		ResponsiveContainer: ({ children }: { children: ReactElement<{ width: number; height: number }> }) =>
			cloneElement(children, { width: 800, height: 240 }),
	}
})

// The uma who runs the line on Max has a test of her own (forecastRun.test.tsx).
vi.mock("../components/carat-calculator/loadForecastPlot", async (original) => ({
	...(await original<typeof import("../components/carat-calculator/loadForecastPlot")>()),
	loadForecastRun: () => new Promise(() => {}),
}))

const corners = (...heights: Array<[number, number]>): Corner[] => heights.map(([t, value]) => ({ t, value, top: value }))
const ways = (from: Corner[], to: Corner[]) => pairLines(from, to).map((pair) => [pair.t, pair.from.value, pair.to.value])

describe("pairLines", () => {
	it("pairs the corners two lines share", () => {
		expect(ways(corners([0, 10], [1, 20], [1, 5], [2, 6]), corners([0, 10], [1, 20], [1, 15], [2, 16]))).toEqual([
			[0, 10, 10], [1, 20, 20], [1, 5, 15], [2, 6, 16],
		])
	})

	it("grows a new banner's drop out of the line that was there", () => {
		expect(ways(corners([0, 10], [2, 30]), corners([0, 10], [1, 20], [1, 5], [2, 15]))).toEqual([
			[0, 10, 10], [1, 20, 20], [1, 20, 5], [2, 30, 15],
		])
	})

	it("folds a removed one's drop back into it", () => {
		expect(ways(corners([0, 10], [1, 20], [1, 5], [2, 15]), corners([0, 10], [2, 30]))).toEqual([
			[0, 10, 10], [1, 20, 20], [1, 5, 20], [2, 15, 30],
		])
	})
})

it("starts where the lines part, and gets there last at the far end", () => {
	const was = corners([0, 10], [1, 20], [1, 5], [2, 6])
	expect(firstChange(pairLines(was, corners([0, 10], [1, 20], [1, 15], [2, 16])))).toBe(1)
	expect(firstChange(pairLines(was, was))).toBeNull()
	expect([reached(0, 0), reached(1, 0), reached(0, 1), reached(1, 1)]).toEqual([0, 1, 0, 1])
	expect(reached(0.3, 0)).toBeGreaterThan(reached(0.3, 1))
})

const DAY = 86_400_000
const FIRST = Date.UTC(2027, 0, 1, 23, 59, 59, 999)
const day = (days: number) => FIRST + days * DAY
/** Two banners, ten days apart; what the first one spends moves everything after it. */
function plan(spent: number): CaratForecast {
	const after = 30_000 - spent
	const point = (t: number, value: number, marker?: number) => ({ t, value, paid: 0, umaTickets: 0, supportTickets: 0, ssrShards: 0, marker })
	const marker = { excluded: false, paidBefore: 0, paidAfter: 0, stepUp: false }
	return {
		start: day(0), end: day(30),
		points: [point(day(0), 20_000), point(day(10), 30_000, 0), point(day(10), after), point(day(20), after + 5_000, 1), point(day(20), after - 1_000), point(day(30), after + 5_000)],
		markers: [
			{ ...marker, index: 0, t: day(10), before: 30_000, after },
			{ ...marker, index: 1, t: day(20), before: after + 5_000, after: after - 1_000 },
		],
	}
}
const plot = (forecast: CaratForecast) => (
	<ForecastPlot
		forecast={forecast} unit="carats" showPaid={false} showCounts={false} showTickets={false}
		pullSeries={forecast.points.map(({ t, value, marker }) => ({ t, uma: value / 150, support: value / 150 + 5, marker }))} skipMarkers={[]} events={null} shardSeries={null} bookSeries={null} shardsPerCrystal={20} pityPulls={200} pullCost={150}
		bannerName={() => "Test Banner"} endDateOf={(marker) => new Date(marker.t).toISOString()} isCounted={() => false}
		onSelectMarker={() => {}} pickedDay={null} zoomed={false}
	/>
)

let clock: { currentTime: number; cancel: () => void }
let popped: Element[] = []
let onScreen = true

beforeEach(() => {
	popped = []
	onScreen = true
	Element.prototype.animate = function (keyframes) {
		const run = { currentTime: 0, cancel: () => {}, finished: Promise.resolve() }
		if (keyframes) popped.push(this)
		else clock = run
		return run as unknown as Animation
	}
	// jsdom's frames count from another zero than `performance.now()`, and Recharts
	// compares the two: its line would be seconds on its way in.
	vi.stubGlobal("requestAnimationFrame", (frame: FrameRequestCallback) => window.setTimeout(() => frame(performance.now()), 16))
	vi.stubGlobal("cancelAnimationFrame", (id: number) => window.clearTimeout(id))
	vi.stubGlobal("IntersectionObserver", function (tell: (entries: Array<{ isIntersecting: boolean }>) => void) {
		return { observe: () => tell([{ isIntersecting: onScreen }]), disconnect: () => {} }
	})
})
afterEach(() => {
	Reflect.deleteProperty(Element.prototype, "animate")
	vi.unstubAllGlobals()
	localStorage.clear()
	act(() => setMotionMode("none"))
})

const bending = () => document.querySelector("[data-bending] .forecast-bend")
const figure = () => bending()?.querySelector(".forecast-bend__figure")?.textContent
/** The chart opened on a plan and drawn in. */
async function open(mode: MotionMode, spent = 40_000) {
	setMotionMode(mode)
	const { rerender } = render(plot(plan(spent)))
	await act(async () => { await import("../motion/forecast/bend") })
	// In turns: what one of them sets, React draws at its end.
	for (let turn = 0; turn < 10; turn++) await act(() => new Promise((resolve) => setTimeout(resolve, 30)))
	return (next: number) => rerender(plot(plan(next)))
}
const at = async (ms: number) => {
	clock.currentTime = ms
	await act(() => new Promise((resolve) => setTimeout(resolve, 60)))
}

describe("an edit", () => {
	it("bends the line, pops the dots it covers, and leaves the chart as it was drawn", async () => {
		const spend = await open("normal")
		expect(bending()).toBeNull()
		spend(20_000)
		expect(bending()).not.toBeNull()
		// Nothing has moved yet: the old line's end.
		expect(figure()).toBe("-5,000")
		await at(300)
		const halfway = Number(figure()!.replace(",", ""))
		expect(halfway).toBeGreaterThan(-5_000)
		expect(halfway).toBeLessThan(15_000)
		await at(650)
		await waitFor(() => expect(bending()).toBeNull())
		expect(popped.map((element) => element.tagName)).toEqual(["circle", "circle"])
		expect(document.querySelector(".forecast-bend")).toBeNull()
		expect(screen.getByText("15,000")).toHaveClass("forecast-end")
	})

	it("sets off again from what is showing when another lands halfway", async () => {
		const spend = await open("normal")
		spend(20_000)
		await at(300)
		const halfway = figure()
		spend(30_000)
		expect(figure()).toBe(halfway)
	})

	it("lands at once off screen", async () => {
		onScreen = false
		const spend = await open("normal")
		spend(20_000)
		expect(bending()).toBeNull()
	})

	it("lands at once on None", async () => {
		const spend = await open("none")
		spend(20_000)
		expect(bending()).toBeNull()
	})
})

describe("the other unit, on Max", () => {
	const turning = () => document.querySelector("[data-turning] .forecast-turn svg")
	const ask = async (mode: MotionMode) => {
		await import("../motion/max/forecastTurn")
		setMotionMode(mode)
		const shown = plot(plan(40_000))
		const { rerender } = render(shown)
		for (let turn = 0; turn < 20; turn++) await act(() => new Promise((resolve) => setTimeout(resolve, 30)))
		return (unit: "carats" | "pulls") => rerender(cloneElement(shown, { unit }))
	}

	it("turns the one line into the two, and takes itself away", async () => {
		const show = await ask("max")
		show("pulls")
		expect(turning()).not.toBeNull()
		await act(() => new Promise((resolve) => setTimeout(resolve, 200)))
		expect(turning()).toBeNull()
		expect(document.querySelector(".forecast-turn")).toBeEmptyDOMElement()
		expect(document.querySelectorAll(".recharts-line-curve").length).toBeGreaterThan(1)
	})

	it("is there at once on Normal", async () => {
		const show = await ask("normal")
		show("pulls")
		expect(turning()).toBeNull()
	})
})
