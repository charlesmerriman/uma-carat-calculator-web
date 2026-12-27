import { describe, expect, it } from "vitest"
import { NO_PLAN_FILTERS } from "../types/gallery"
import { VIEW_PARAMS, filtersSet, readView, writeView } from "../utils/planFeedView"
import { cleanSpendText, limitsFor, moveThumb, spendRangeLabel, thumbsFor, typedSpend, yearlySpendLabel } from "../utils/spendRange"

const STOPS = [0, 25, 50, 100, 200, 350, 500, 1000, 2000, 3500, 5000, 10000]
const LAST = STOPS.length - 1

describe("the yearly spend slider", () => {
	it.each([
		[[0, LAST], { spendMin: null, spendMax: null }, "Any"],
		[[0, 0], { spendMin: null, spendMax: 0 }, "$0"],
		[[3, 7], { spendMin: 100, spendMax: 1000 }, "$100 to $1,000"],
		[[0, 7], { spendMin: null, spendMax: 1000 }, "$0 to $1,000"],
		[[3, 3], { spendMin: 100, spendMax: 100 }, "$100"],
		[[10, LAST], { spendMin: 5000, spendMax: null }, "$5,000 or more"],
		[[LAST, LAST], { spendMin: 10000, spendMax: null }, "$10,000 or more"],
	] as const)("thumbs at %j ask for %j, read as %s", (thumbs, limits, label) => {
		expect(limitsFor(STOPS, [...thumbs])).toEqual(limits)
		expect(thumbsFor(STOPS, limits)).toEqual(thumbs)
		expect(spendRangeLabel(limits)).toBe(label)
	})

	it("rests outside a limit that is no stop, and inside the track whatever it is", () => {
		expect(thumbsFor(STOPS, { spendMin: 120, spendMax: 600 })).toEqual([3, 7])
		expect(thumbsFor(STOPS, { spendMin: 90000, spendMax: 95000 })).toEqual([LAST, LAST])
	})

	it("lets the thumbs meet and never cross", () => {
		expect(moveThumb([2, 5], "low", 9)).toEqual([5, 5])
		expect(moveThumb([2, 5], "high", 0)).toEqual([2, 2])
		expect(moveThumb([0, 0], "high", 4)).toEqual([0, 4])
	})
})

describe("the amount box", () => {
	it("keeps the digits of what is typed, and never turns cents into dollars", () => {
		expect(typedSpend(cleanSpendText("$1,200"))).toBe(1200)
		expect(typedSpend(cleanSpendText(" 0 "))).toBe(0)
		expect(typedSpend(cleanSpendText(""))).toBeNull()
		// As typed, for the API to refuse.
		expect(typedSpend(cleanSpendText("$119.88"))).toBe("119.88")
		expect(typedSpend(cleanSpendText("-5"))).toBe("-5")
		expect(yearlySpendLabel(0)).toBe("$0 a year")
	})
})

describe("the limits in the address", () => {
	const read = (query: string) => readView(new URLSearchParams(query)).filters

	it("reads both, 0 as a real top limit, and drops what isn't one", () => {
		expect(read("spend_min=100&spend_max=1000")).toMatchObject({ spendMin: 100, spendMax: 1000 })
		expect(read("spend_max=0")).toMatchObject({ spendMin: null, spendMax: 0 })
		for (const query of ["", "spend_min=0", "spend_min=x&spend_max=1.5", "spend_min=500&spend_max=100", "spend_max=-1", "spend_max="]) {
			expect(read(query)).toEqual(NO_PLAN_FILTERS)
		}
	})

	it("writes them, and counts the two as one filter", () => {
		const filters = { ...NO_PLAN_FILTERS, spendMin: 100, spendMax: 0 }
		const view = readView(new URLSearchParams())
		expect(writeView(new URLSearchParams(), { ...view, filters }).toString()).toBe("spend_min=100&spend_max=0")
		expect(filtersSet(filters)).toBe(1)
		expect(filtersSet({ ...NO_PLAN_FILTERS, spendMax: 0 })).toBe(1)
	})

	it("opens an old link to a spending label unfiltered, and drops the parameter", () => {
		expect(read("spending=f2p")).toEqual(NO_PLAN_FILTERS)
		expect(VIEW_PARAMS).toContain("spending")
		const params = new URLSearchParams("spending=f2p&post=P1")
		expect(writeView(params, readView(params)).toString()).toBe("post=P1")
	})
})
