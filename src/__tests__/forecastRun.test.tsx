/**
 * When the uma runs the forecast (motion/forecast/runner.ts): once a session, on
 * Full, once the chart is seen. A press ends it, and then she stands where the
 * readout is, or at the end of the line.
 */
import { cloneElement, type ReactElement } from "react"
import { act, fireEvent, render, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import ForecastPlot from "../components/carat-calculator/ForecastPlot"
import { caratsOn, reaches, runSteps } from "../motion/forecast/runPath"
import { AuthContext, type AuthContextType } from "../services/AuthContext"
import { setMotionMode, type MotionMode } from "../services/motionStore"
import type { CaratForecast } from "../utils/caratForecast"

// jsdom measures every box as 0, and Recharts draws nothing at that size.
vi.mock("recharts", async (original) => ({
	...(await original<typeof import("recharts")>()),
	ResponsiveContainer: ({ children }: { children: ReactElement<{ width: number; height: number }> }) =>
		cloneElement(children, { width: 800, height: 240 }),
}))

const corner = (t: number, value: number) => ({ t, value, top: value })

describe("her way along the line", () => {
	const line = [corner(0, 100), corner(50, 200), corner(50, 20), corner(100, 70)]
	const steps = runSteps(line, 0, 100)

	it("runs from today to the plan's last day, and lands on its figure", () => {
		expect(steps[0]).toMatchObject({ at: 0, t: 0, ground: 100 })
		expect(steps[steps.length - 1]).toMatchObject({ at: 1, t: 100, ground: 70 })
		expect(steps.every((step, index) => index === 0 || step.t > steps[index - 1].t)).toBe(true)
	})

	it("counts what is left on a banner's day, and falls to it over a few frames", () => {
		expect([caratsOn(line, 25), caratsOn(line, 50), caratsOn(line, 75)]).toEqual([150, 20, 45])
		const past = steps.find(({ t }) => t > 50)!
		expect(past.ground).toBeGreaterThan(caratsOn(line, past.t) + 20)
	})

	it("knows when she passes a banner", () => {
		expect(reaches(steps, 0)).toBe(0)
		expect(reaches(steps, 100)).toBe(1)
		expect(reaches(steps, 25)).toBeLessThan(reaches(steps, 50))
	})
})

const DAY = 86_400_000
const FIRST = Date.UTC(2027, 0, 1, 23, 59, 59, 999)
const point = (days: number, value: number, marker?: number) => ({ t: FIRST + days * DAY, value, paid: 0, umaTickets: 0, supportTickets: 0, ssrShards: 0, marker })
const FORECAST: CaratForecast = {
	start: FIRST, end: FIRST + 20 * DAY,
	points: [point(0, 20_000), point(10, 30_000, 0), point(10, 5_000), point(20, 12_340)],
	markers: [{ index: 0, t: FIRST + 10 * DAY, before: 30_000, after: 5_000, excluded: false, paidBefore: 0, paidAfter: 0, stepUp: false }],
}
const favorite = (name: string) => ({ isLoggedIn: true, status: "ready", account: { oshis: [{ position: 0, id: 7, name, image: "/uma.webp" }], oshi_slots: 1, oshi_uma_ids: [7] } }) as unknown as AuthContextType

let runs: Array<{ element: Element; end: () => void }> = []
let ratio = 1
let seen: Array<() => void> = []

beforeEach(() => {
	runs = []
	seen = []
	ratio = 1
	Element.prototype.animate = function () {
		let end = () => {}
		const finished = new Promise<void>((resolve) => { end = resolve })
		runs.push({ element: this, end })
		return { currentTime: 0, cancel: () => {}, finished, effect: { getComputedTiming: () => ({ progress: 0 }) } } as unknown as Animation
	}
	vi.stubGlobal("IntersectionObserver", function (tell: (entries: Array<{ isIntersecting: boolean; intersectionRatio: number }>) => void) {
		const look = () => tell([{ isIntersecting: ratio > 0, intersectionRatio: ratio }])
		return { observe: () => { seen.push(look); look() }, disconnect: () => {} }
	})
})
afterEach(() => {
	Reflect.deleteProperty(Element.prototype, "animate")
	vi.unstubAllGlobals()
	localStorage.clear()
	sessionStorage.clear()
	act(() => setMotionMode("some"))
})

async function open(mode: MotionMode, account: AuthContextType | null = favorite("Test Uma")) {
	setMotionMode(mode)
	const plot = (
		<ForecastPlot
			forecast={FORECAST} unit="carats" showPaid={false} showCounts={false} showTickets={false}
			pullSeries={[{ t: FORECAST.start, uma: 0, support: 0 }]} skipMarkers={[]} events={null} shardSeries={null} bookSeries={null} shardsPerCrystal={20} pityPulls={200} pullCost={150}
			bannerName={() => "Test Banner"} endDateOf={(marker) => new Date(marker.t).toISOString()} isCounted={() => false}
			onSelectMarker={() => {}} pickedDay={null} zoomed={false}
		/>
	)
	const { unmount } = render(<AuthContext.Provider value={account!}>{plot}</AuthContext.Provider>)
	await act(async () => { await import("../motion/forecast") })
	// Its set-up waits for an idle browser, and jsdom has only the 0.2 s that stands in for one, twice.
	await act(() => new Promise((resolve) => setTimeout(resolve, 600)))
	return unmount
}
const doing = () => document.querySelector<SVGElement>("svg.recharts-surface")!.dataset.runner
const count = () => document.querySelector(".forecast-runner__count")?.textContent
const laid = () => document.querySelector(".forecast-laid")
/** Past her moment at the gate. */
const go = () => act(() => new Promise((resolve) => setTimeout(resolve, 400)))

describe("the run", () => {
	it("plays when the chart is seen, then she stands at the end with the plan's last figure", async () => {
		await open("full")
		expect(doing()).toBe("running")
		expect(laid()).not.toBeNull()
		expect(count()).toBe("20,000")
		await go()
		const along = runs.find(({ element }) => element.classList.contains("forecast-runner"))!
		await act(async () => along.end())
		await waitFor(() => expect(doing()).toBe("end"))
		expect(laid()).toBeNull()
		expect(count()).toBe("12,340")
	})

	it("plays once a session", async () => {
		const close = await open("full")
		close()
		await open("full")
		expect(doing()).toBe("end")
		expect(laid()).toBeNull()
	})

	it("ends at a press", async () => {
		await open("full")
		await go()
		fireEvent.pointerDown(document.querySelector(".recharts-wrapper")!)
		expect(doing()).toBe("end")
		expect(laid()).toBeNull()
	})

	it("waits for the chart to be seen", async () => {
		ratio = 0
		await open("full")
		expect(sessionStorage.getItem("uma-planner-forecast-ran")).toBeNull()
		ratio = 0.5
		act(() => seen.forEach((look) => look()))
		expect(doing()).toBe("running")
		expect(sessionStorage.getItem("uma-planner-forecast-ran")).not.toBeNull()
	})

	it("has its dots just after the first paint, and at once without a run", async () => {
		const dots = () => document.querySelectorAll(".recharts-area-dots circle").length
		const close = await open("full")
		expect(dots()).toBeGreaterThan(0)
		close()
		await open("full")
		expect(dots()).toBeGreaterThan(0)
	})

	it("never takes a line away that was on screen", async () => {
		// Her picture comes after the chart has stopped waiting for her.
		HTMLImageElement.prototype.decode = () => new Promise((resolve) => setTimeout(resolve, 1_300))
		await open("full")
		expect(doing()).toBe("readying")
		await act(() => new Promise((resolve) => setTimeout(resolve, 800)))
		expect(doing()).toBeUndefined()
		await act(() => new Promise((resolve) => setTimeout(resolve, 600)))
		expect(doing()).toBe("end")
		expect(laid()).toBeNull()
		expect(sessionStorage.getItem("uma-planner-forecast-ran")).toBeNull()
		Reflect.deleteProperty(HTMLImageElement.prototype, "decode")
	})

	it("has nobody to run it without a favorite or an uma banner", async () => {
		await open("full", null)
		expect(document.querySelector(".forecast-runner")).toBeNull()
		expect(document.querySelector(".forecast-end")).toHaveTextContent("12,340")
	})

	it.each(["none", "some"] as const)("has no uma on %s", async (mode) => {
		await open(mode)
		expect(document.querySelector(".forecast-runner")).toBeNull()
		expect(doing()).toBeUndefined()
	})
})
