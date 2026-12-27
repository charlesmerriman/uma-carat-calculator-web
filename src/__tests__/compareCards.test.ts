import { describe, expect, it } from "vitest"
import type { CardEffectsData, CardEffectsRow } from "../types/encyclopedia"
import {
	COMPARE_ADDRESS, addCompared, compareRows, copyCompared, readCompared, uniqueCounts, writeCompared,
} from "../utils/compareCards"
import { readListAddress, writeListAddress } from "../utils/listAddress"

/** Comparing support cards (utils/compareCards.ts, notes/card-compare-plan.md). The two rows are the API's own. */

const caps = [30, 35, 40, 45, 50]
// Kitasan Black (30028): a steady unique, one part of which multiplies.
const KITASAN: CardEffectsRow = {
	caps,
	effects: { "1": [20, 21, 23, 25, 25], "5": [null, 1, 1, 1, 1], "8": [5, 6, 8, 10, 10], "19": [null, null, null, 40, 80] },
	unique: { level: 30, values: { "8": 5, "19": 20 }, varies: [], conditional: false },
}
// Narita Top Road (30086): no Training Effectiveness but her unique's, 1% per 10,000 fans up to 20%.
const TOP_ROAD: CardEffectsRow = {
	caps, effects: { "1": [25, 26, 27, 28, 30], "3": [1, 1, 1, 1, 1] },
	unique: { level: 30, values: { "8": 20 }, varies: [8], conditional: false },
}
const DATA: CardEffectsData = {
	types: [
		{ type: 1, name: "Friendship Bonus", format: "percent" }, { type: 3, name: "Speed Bonus", format: "number" },
		{ type: 5, name: "Power Bonus", format: "number" }, { type: 8, name: "Training Effectiveness", format: "percent" },
		{ type: 15, name: "Race Bonus", format: "percent" }, { type: 19, name: "Specialty Priority", format: "number" },
	],
	cards: {},
}
const column = (row: CardEffectsRow | undefined, limitBreak: number, unique = true) => ({ row, limitBreak, unique })
/** Each row as its name and the words in its cells. */
const table = (...columns: ReturnType<typeof column>[]) =>
	compareRows(columns, DATA).map((row) => [row.label, ...row.cells.map((cell) => (cell ? `${cell.upTo ? "up to " : ""}${cell.text}` : "–"))])

describe("the table", () => {
	it("gives one number per effect, the unique in it: Kitasan Black, cell by cell", () => {
		expect(table(column(KITASAN, 4), column(KITASAN, 4, false), column(KITASAN, 2), column(KITASAN, 0))).toEqual([
			["Friendship Bonus", "25%", "25%", "23%", "20%"],
			["Power Bonus", "1", "1", "1", "–"],
			["Training Effectiveness", "15%", "10%", "13%", "10%"],
			// 180 x 1.2 = 216, so 116; at 2LB she has none of her own yet, so the unique's 20 is all of it.
			["Specialty Priority", "116", "80", "20", "20"],
		])
	})

	it("says \"up to\" where the unique depends on something, and nothing with it off", () => {
		expect(table(column(TOP_ROAD, 4), column(TOP_ROAD, 4, false))).toContainEqual(["Training Effectiveness", "up to 20%", "–"])
		// Her other effects don't come from it.
		expect(table(column(TOP_ROAD, 4))).toContainEqual(["Friendship Bonus", "30%"])
	})

	it("shows the number alone from an API older than `varies`", () => {
		const old = { ...TOP_ROAD, unique: { level: 30, values: { "8": 20 }, conditional: false } }
		expect(table(column(old, 4))).toContainEqual(["Training Effectiveness", "20%"])
	})

	it("keeps the same rows whatever the limit breaks and switches", () => {
		const names = (limitBreak: number, unique: boolean) => table(column(KITASAN, limitBreak, unique), column(TOP_ROAD, limitBreak, unique)).map(([name]) => name)
		expect(names(4, true)).toEqual(["Friendship Bonus", "Speed Bonus", "Power Bonus", "Training Effectiveness", "Specialty Priority"])
		expect(names(0, false)).toEqual(names(4, true))
	})

	it("marks a unique with a part nobody decoded, and leaves a card with no effects blank", () => {
		const unsure = { ...KITASAN, unique: { level: 30, values: {}, varies: [], conditional: true } }
		expect(compareRows([column(unsure, 4)], DATA)[0].cells[0]?.unsure).toBe(true)
		expect(table(column(KITASAN, 4), column(undefined, 4))[0]).toEqual(["Friendship Bonus", "25%", "–"])
	})

	/** A row's bars: each one's length, and how much of it is solid. */
	const bars = (name: string, ...columns: ReturnType<typeof column>[]) => {
		const row = compareRows(columns, DATA).find(({ label }) => label === name)
		return { differs: row?.differs, bars: row?.cells.map((cell) => cell && [cell.share, cell.sure]) }
	}

	it("measures each number from zero against the row's highest", () => {
		expect(bars("Friendship Bonus", column(KITASAN, 4), column(KITASAN, 0), column(undefined, 4))).toEqual({
			differs: true, bars: [[1, 1], [0.8, 1], null],
		})
	})

	it("draws no bars where every column says the same, or there is one", () => {
		expect(bars("Power Bonus", column(KITASAN, 4), column(KITASAN, 1)).differs).toBe(false)
		expect(bars("Power Bonus", column(KITASAN, 4), column(KITASAN, 0)).differs).toBe(true)
		expect(bars("Friendship Bonus", column(KITASAN, 4)).differs).toBe(false)
	})

	it("counts an \"up to\" value as sure only as far as the card gives without its unique", () => {
		// All of it hers: 20% steady beside "up to 20%" is still a difference.
		const steady = { ...TOP_ROAD, effects: { "8": [20, 20, 20, 20, 20] }, unique: null }
		expect(bars("Training Effectiveness", column(steady, 4), column(TOP_ROAD, 4))).toEqual({ differs: true, bars: [[1, 1], [1, 0]] })
		// 15 of her own and up to 5 more.
		const partly = { ...TOP_ROAD, effects: { "8": [15, 15, 15, 15, 15] }, unique: { level: 30, values: { "8": 5 }, varies: [8], conditional: false } }
		expect(bars("Training Effectiveness", column(partly, 4), column(partly, 4, false))).toEqual({ differs: true, bars: [[1, 0.75], [0.75, 1]] })
	})

	it("offers the switch only once the unique is unlocked and gives a number", () => {
		const late = { ...KITASAN, unique: { level: 40, values: { "8": 5 }, varies: [], conditional: false } }
		expect([0, 1, 2, 4].map((limitBreak) => uniqueCounts(late, limitBreak))).toEqual([false, false, true, true])
		expect(uniqueCounts({ ...KITASAN, unique: { level: 30, values: {}, varies: [], conditional: false } }, 4)).toBe(false)
		expect(uniqueCounts({ ...KITASAN, unique: null }, 4)).toBe(false)
		expect(uniqueCounts(undefined, 4)).toBe(false)
	})
})

describe("the comparison", () => {
	it("reads and writes the same text, a card twice and a switch off included", () => {
		const text = "30028:4,30028:2,30028:2,30086:4:off"
		expect(readCompared(text)[3]).toEqual({ gameId: 30086, limitBreak: 4, unique: false })
		expect(writeCompared(readCompared(text))).toBe(text)
		expect(readCompared("")).toEqual([])
	})

	it("drops a piece that makes no sense and a sixth card, and opens the rest", () => {
		expect(writeCompared(readCompared("30028:4,30028:5,pizza,30086,0:3,30086:1:on,30086:0:off"))).toBe("30028:4,30086:0:off")
		expect(readCompared("1:0,1:1,1:2,1:3,1:4,2:4")).toHaveLength(5)
	})

	it("adds at max limit break, at the end, up to five", () => {
		expect(writeCompared(addCompared(readCompared("30028:2"), 30086))).toBe("30028:2,30086:4")
		expect(writeCompared(addCompared([], 30086, 1))).toBe("30086:1")
		expect(writeCompared(addCompared(readCompared("1:0,1:1,1:2,1:3,1:4"), 2))).toBe("1:0,1:1,1:2,1:3,1:4")
	})

	it("copies one card down from MLB to 0LB, wherever copy is pressed, then stops", () => {
		const copies = (text: string, index: number) => writeCompared(copyCompared(readCompared(text), index))
		let text = "7:4"
		for (let press = 0; press < 4; press += 1) text = copies(text, 0)
		expect(text).toBe("7:4,7:3,7:2,7:1,7:0")
		expect(copies(text, 0)).toBe(text)
		// Beside its own card, ahead of the next one, with its switch as it was.
		expect(copies("7:4:off,9:4", 0)).toBe("7:4:off,7:3:off,9:4")
		// Nothing lower is free: round from the top.
		expect(copies("7:0", 0)).toBe("7:0,7:4")
	})
})

describe("the address", () => {
	const written = (text: string, search = "") => writeListAddress(search, COMPARE_ADDRESS, () => text)

	it("keeps two copies of a card, readable as it goes", () => {
		const search = written("30028:4,30028:4,30086:4:off")
		expect(search).toBe("?cards=30028:4,30028:4,30086:4:off")
		expect(readListAddress(search, COMPARE_ADDRESS)).toEqual({ "compare:cards": "30028:4,30028:4,30086:4:off" })
	})

	it("drops the broken pieces and a sixth card", () => {
		expect(readListAddress("?cards=30028:4,30028:9,<b>,30086:4", COMPARE_ADDRESS)).toEqual({ "compare:cards": "30028:4,30086:4" })
		expect(readListAddress("?cards=1:4,1:4,1:4,1:4,1:4,2:4", COMPARE_ADDRESS)).toEqual({ "compare:cards": "1:4,1:4,1:4,1:4,1:4" })
		expect(readListAddress("?cards=pizza", COMPARE_ADDRESS)).toBeNull()
		expect(written("")).toBe("")
	})
})
