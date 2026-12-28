import { describe, expect, it } from "vitest"
import { foundVeterans, umaChoices } from "../utils/veteranList"
import type { TrainedUma } from "../types/trainedUma"

/** The Collection's own part of its veteran list: the search and the Uma menu. The filters and sorts are veteranFilters.test.ts. */

const NAMES: Record<number, string> = { 41: "Oguri Cap", 42: "Maruzensky" }
const name = (uma: number) => NAMES[uma] ?? "Unknown"

const veteran = (id: number, extra: Partial<TrainedUma> = {}) =>
	({ id, uma: 41, label: "", memo: "", ...extra }) as TrainedUma

// Newest trained first, as the API sends them.
const LIST = [
	veteran(1, { label: "Main ace" }),
	veteran(2, { uma: 42, memo: "Speed parent" }),
	veteran(3),
]
const ids = (list: TrainedUma[]) => list.map((each) => each.id)

describe("the veteran list", () => {
	const ALL = { query: "", uma: null }

	it("keeps everybody, in the order they came, until something is typed or chosen", () => {
		expect(ids(foundVeterans(LIST, ALL, name))).toEqual([1, 2, 3])
		expect(ids(foundVeterans(LIST, { ...ALL, query: "  " }, name))).toEqual([1, 2, 3])
	})

	it("searches the uma's name, the label and the memo, every word", () => {
		expect(ids(foundVeterans(LIST, { ...ALL, query: "maru" }, name))).toEqual([2])
		expect(ids(foundVeterans(LIST, { ...ALL, query: "speed PARENT" }, name))).toEqual([2])
		expect(ids(foundVeterans(LIST, { ...ALL, query: "oguri ace" }, name))).toEqual([1])
	})

	it("narrows to one uma, and searches among hers", () => {
		expect(ids(foundVeterans(LIST, { ...ALL, uma: 41 }, name))).toEqual([1, 3])
		expect(ids(foundVeterans(LIST, { query: "ace", uma: 41 }, name))).toEqual([1])
	})

	it("offers each uma she has veterans of, by name, with a count", () => {
		expect(umaChoices(LIST, name)).toEqual([
			{ uma: 42, name: "Maruzensky", count: 1 },
			{ uma: 41, name: "Oguri Cap", count: 2 },
		])
	})
})
