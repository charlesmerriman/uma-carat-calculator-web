import { describe, expect, it } from "vitest"
import { ALL_A, RULES, makeBook, makeUma, makeVeteran, ownerLineup } from "./fixtures/teamTrialsFixture"
import { emptyRaces, newSlot } from "../utils/teamTrialsLineup"
import { trainGaps, usualLevel } from "../utils/teamTrialsTrainNext"

/**
 * Train next, by letters (utils/teamTrialsTrainNext.ts): each race's weakest
 * place against the player's own usual level, as a Team Rank figure only.
 */

describe("the player's usual level", () => {
	it("is the average of their fifteen best evaluations", () => {
		const veterans = Array.from({ length: 20 }, (_, index) => makeVeteran(index + 1, 1, { rank_score: 10000 + index * 100 }))
		// The best fifteen run 10,500 to 11,900: their average is 11,200.
		expect(usualLevel(veterans)).toBe(11200)
	})

	it("uses what there is under fifteen, and is nothing with no evaluation on record", () => {
		expect(usualLevel([makeVeteran(1, 1, { rank_score: 12000 }), makeVeteran(2, 1, { rank_score: 13001 })])).toBe(12501)
		expect(usualLevel([makeVeteran(1, 1, { rank_score: null })])).toBeNull()
		expect(usualLevel([])).toBeNull()
	})
})

describe("each race's gap", () => {
	const umas = [
		makeUma(1), makeUma(2), makeUma(3),
		// Starts at A on Dirt and Mile; 5 is another outfit of 4.
		makeUma(4, { name: "Dirt Girl", character_id: 2004 }), makeUma(5, { name: "Dirt Girl (Summer)", character_id: 2004 }),
		makeUma(6, { name: "Turf Only", apt: { ...ALL_A, dirt: 1 } }),
	]
	const veterans = [
		makeVeteran(11, 1, { rank_score: 20000 }),
		makeVeteran(12, 2, { rank_score: 20000 }),
		makeVeteran(13, 3, { rank_score: 14000 }),
	]
	const book = makeBook(umas, veterans)
	const races = {
		...emptyRaces(),
		dirt: [newSlot(1, "front", 11), newSlot(2, "front", 12), newSlot(3, "late", 13)],
	}
	const gaps = trainGaps({ rules: RULES, races, perRace: 3, book, veterans, umas })
	const dirt = gaps.find((gap) => gap.race.key === "dirt")

	it("names the place that adds least, at the player's own level", () => {
		// The level is (20,000 + 20,000 + 14,000) / 3 = 18,000.
		expect(dirt).toMatchObject({ index: 2, counts: 14000, level: 18000, gain: 4000 })
	})

	it("lists all four strategies, the race-mates' ones marked and none left out", () => {
		expect(dirt?.styles).toEqual([
			{ key: "front", label: "Front", taken: true },
			{ key: "pace", label: "Pace", taken: false },
			{ key: "late", label: "Late", taken: false },
			{ key: "end", label: "End", taken: false },
		])
	})

	it("lists umas that start at A in both letters, one outfit a character, nobody on the team", () => {
		expect(dirt?.fits.map((uma) => uma.name)).toEqual(["Dirt Girl"])
	})

	it("names an empty race's first place, and puts the biggest gap first", () => {
		expect(gaps[0]).toMatchObject({ index: 0, slot: null, counts: 0, gain: 18000 })
		expect(gaps.map((gap) => gap.gain)).toEqual([...gaps.map((gap) => gap.gain)].sort((a, b) => b - a))
	})

	it("reads only the rows the class fields", () => {
		const two = trainGaps({ rules: RULES, races, perRace: 2, book, veterans, umas })
		// With two rows, Dirt's weakest is a 20,000 runner: over the level, so no gap.
		expect(two.find((gap) => gap.race.key === "dirt")).toBeUndefined()
	})

	it("is empty with no veteran evaluation to take a level from", () => {
		expect(trainGaps({ rules: RULES, races, perRace: 3, book, veterans: [], umas })).toEqual([])
	})
})

describe("the owner's team", () => {
	it("calls nothing a gap within 1,500 of the level", () => {
		const { races, book } = ownerLineup()
		const veterans = [...book.veteransById.values()]
		const gaps = trainGaps({ rules: RULES, races, perRace: 3, book, veterans, umas: [...book.umasById.values()] })
		// Their fifteen add up to 284,317: an average of 18,954. Dirt's Ace counts 15,849 (Dirt B), 3,105 under;
		// Long's weakest counts 17,283, 1,671 under. Every other race's weakest is within 1,500.
		expect(gaps.map((gap) => [gap.race.key, gap.gain])).toEqual([["dirt", 3105], ["long", 1671]])
	})
})
