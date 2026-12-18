import { describe, expect, it } from "vitest"
import { findWhites, sparkBook, sparkOf, typedLegacy, typedSparks, withSpark, TYPED_SPARKS_MAX } from "../utils/typedSparks"
import type { Spark } from "../utils/veteranGameData"

// The game's ids: the spark's own number, then its stars.
const ROWS: Spark[] = [
	...[1, 2, 3].map((stars) => ({ id: 100 + stars, kind: "stat" as const, stars, name: "Speed" })),
	...[1, 2, 3].map((stars) => ({ id: 200 + stars, kind: "stat" as const, stars, name: "Stamina" })),
	...[1, 2, 3].map((stars) => ({ id: 1100 + stars, kind: "aptitude" as const, stars, name: "Turf" })),
	...[1, 2, 3].map((stars) => ({ id: 3200 + stars, kind: "aptitude" as const, stars, name: "Mile" })),
	// Gold Ship's outfit is 100701.
	...[1, 2, 3].map((stars) => ({ id: 10070100 + stars, kind: "unique" as const, stars, name: "Legend of the Unsinkable Ship" })),
	...[1, 2, 3].map((stars) => ({ id: 2000100 + stars, kind: "skill" as const, stars, name: "Right-Handed" })),
	...[1, 2, 3].map((stars) => ({ id: 2000200 + stars, kind: "skill" as const, stars, name: "Left-Handed" })),
	{ id: 1000101, kind: "race", stars: 1, name: "Arima Kinen" },
	// The carnival bonus: three rows, one name, all one star. Never offered.
	...[1, 2, 3].map((n) => ({ id: 4000100 + n, kind: "carnival" as const, stars: 1, name: "Carnival Bonus" })),
]
const book = sparkBook(ROWS)
const family = (name: string) => [...book.stats, ...book.aptitudes, ...book.whites, ...book.uniques.values()].find((each) => each.name === name)!

describe("sparkBook", () => {
	it("groups each spark's three star levels, in the game's order", () => {
		expect(book.stats.map((each) => each.name)).toEqual(["Speed", "Stamina"])
		expect(book.stats[0]).toEqual({ family: 1, kind: "stat", name: "Speed", ids: { 1: 101, 2: 102, 3: 103 } })
		expect(book.aptitudes.map((each) => each.name)).toEqual(["Turf", "Mile"])
		expect(book.uniques.get(100701)?.ids[2]).toBe(10070102)
	})

	it("lists skills, races and scenarios as whites by name, without the carnival bonus", () => {
		expect(book.whites.map((each) => each.name)).toEqual(["Arima Kinen", "Left-Handed", "Right-Handed"])
	})
})

describe("withSpark", () => {
	it("sets a stat, and a second stat replaces the first", () => {
		const one = withSpark([], book, family("Speed"), 3)
		expect(one).toEqual([103])
		expect(withSpark(one, book, family("Stamina"), 2)).toEqual([202])
	})

	it("changes a spark's stars in place of the old level", () => {
		expect(withSpark([103, 1101], book, family("Speed"), 1)).toEqual([1101, 101])
	})

	it("takes a spark off with null and leaves the rest", () => {
		expect(withSpark([103, 1101, 2000101], book, family("Turf"), null)).toEqual([103, 2000101])
	})

	it("keeps several whites, one of each", () => {
		const two = withSpark(withSpark([], book, family("Right-Handed"), 1), book, family("Left-Handed"), 2)
		expect(two).toEqual([2000101, 2000202])
		expect(withSpark(two, book, family("Right-Handed"), 3)).toEqual([2000202, 2000103])
	})

	it("keeps ids the list does not know yet", () => {
		expect(withSpark([999901], book, family("Speed"), 1)).toEqual([999901, 101])
	})

	it("adds nothing past the server's cap, but still changes stars and swaps one of a kind", () => {
		// 29 sparks the list doesn't know, then Speed 1: thirty.
		const full = [...Array.from({ length: TYPED_SPARKS_MAX - 1 }, (_, n) => 9000001 + n * 100), 101]
		expect(withSpark(full, book, family("Right-Handed"), 1)).toEqual(full)
		expect(withSpark(full, book, family("Speed"), 3)).toHaveLength(TYPED_SPARKS_MAX)
		expect(withSpark(full, book, family("Stamina"), 2)).toContain(202)
		expect(withSpark(full, book, family("Speed"), null)).toHaveLength(TYPED_SPARKS_MAX - 1)
	})
})

describe("reading typed sparks", () => {
	it("names them in the game's order and passes over unknown ids", () => {
		expect(typedSparks([2000101, 999901, 1103, 103], book).map((spark) => spark.id)).toEqual([103, 1103, 2000101])
		expect(typedSparks(undefined, book)).toEqual([])
	})

	it("counts them the way a veteran's legacy is counted", () => {
		expect(typedLegacy([103, 3202, 10070101, 2000101, 1000101], book)).toEqual({
			totals: [
				{ kind: "stat", name: "Speed", stars: 3 },
				{ kind: "aptitude", name: "Mile", stars: 2 },
			],
			uniques: 1,
			whites: 2,
		})
	})

	it("finds her spark of one family", () => {
		expect(sparkOf([103, 1101], 11)).toBe(1101)
		expect(sparkOf([103], 32)).toBeNull()
	})
})

describe("findWhites", () => {
	it("matches any part of a name, any case, leaving out the ones she has", () => {
		expect(findWhites(book, "handed", []).map((each) => each.name)).toEqual(["Left-Handed", "Right-Handed"])
		expect(findWhites(book, "HANDED", [2000203]).map((each) => each.name)).toEqual(["Right-Handed"])
		expect(findWhites(book, "  ", [])).toEqual([])
		expect(findWhites(book, "a", [], 1)).toHaveLength(1)
	})
})
