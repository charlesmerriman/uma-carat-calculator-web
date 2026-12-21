import { describe, expect, it } from "vitest"
import { ALL_A, RULES, makeBook, makeUma, makeVeteran, ownerLineup } from "./fixtures/teamTrialsFixture"
import type { AptitudeKey, CatalogueUma } from "../types/pvpTeam"
import type { GlobalAvailability, GlobalFilter } from "../utils/globalAvailability"
import { emptyRaces, newSlot } from "../utils/teamTrialsLineup"
import { trainGaps, umasFor, usualCount, usualLevel } from "../utils/teamTrialsTrainNext"

/**
 * Train next, from your lineup (utils/teamTrialsTrainNext.ts): each race's
 * weakest place against the player's own usual level, as a Team Rank figure
 * only, and the catalogue's umas for it by one letter at a time.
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

	it("says how many veterans it averages", () => {
		expect(usualCount(Array.from({ length: 20 }, (_, index) => makeVeteran(index + 1, 1)))).toBe(15)
		expect(usualCount([makeVeteran(1, 1), makeVeteran(2, 1, { rank_score: null })])).toBe(1)
	})
})

describe("each race's gap", () => {
	const umas = [makeUma(1), makeUma(2), makeUma(3)]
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
	const gaps = trainGaps({ rules: RULES, races, perRace: 3, book, veterans })
	const dirt = gaps.find((gap) => gap.race.key === "dirt")

	it("names the place that adds least, at the player's own level", () => {
		// The level is (20,000 + 20,000 + 14,000) / 3 = 18,000.
		expect(dirt).toMatchObject({ index: 2, counts: 14000, level: 18000, gain: 4000 })
	})

	it("names an empty race's first place, and puts the biggest gap first", () => {
		expect(gaps[0]).toMatchObject({ index: 0, slot: null, counts: 0, gain: 18000 })
		expect(gaps.map((gap) => gap.gain)).toEqual([...gaps.map((gap) => gap.gain)].sort((a, b) => b - a))
	})

	it("reads only the rows the class fields", () => {
		const two = trainGaps({ rules: RULES, races, perRace: 2, book, veterans })
		// With two rows, Dirt's weakest is a 20,000 runner: over the level, so no gap.
		expect(two.find((gap) => gap.race.key === "dirt")).toBeUndefined()
	})

	it("is empty with no veteran evaluation to take a level from", () => {
		expect(trainGaps({ rules: RULES, races, perRace: 3, book, veterans: [] })).toEqual([])
	})
})

describe("the umas listed under a gap", () => {
	const B = 6
	const S = 8
	const umas = [
		makeUma(1), makeUma(2), makeUma(3),
		// Dirt A and Mile B: listed by Dirt alone, where both letters were required before.
		makeUma(4, { name: "Dirt Only", apt: { ...ALL_A, mile: B } }),
		// Mile A and Dirt G: a mile uma that needs her surface raised (the team's case for raising an aptitude).
		makeUma(5, { name: "Mile Only", apt: { ...ALL_A, dirt: 1 } }),
		// Two outfits of one character: the better letter stands for her.
		makeUma(6, { name: "Twin", character_id: 2006, apt: { ...ALL_A, dirt: B } }),
		makeUma(7, { name: "Twin (Summer)", character_id: 2006 }),
		makeUma(8, { name: "Ace Dirt", apt: { ...ALL_A, dirt: S } }),
		makeUma(9, { name: "Coming", character_id: 2009 }),
		makeUma(10, { name: "Far Off", character_id: 2010 }),
		// A JP-only outfit of a character whose other outfit is out: the filter goes first, so she still shows.
		makeUma(11, { name: "Duo (JP)", character_id: 2011, apt: { ...ALL_A, dirt: S } }),
		makeUma(12, { name: "Duo", character_id: 2011 }),
	]
	const standingOf: Record<number, GlobalAvailability> = { 9: "soon", 10: "jp", 11: "jp" }
	const standing = (uma: CatalogueUma) => standingOf[uma.id] ?? "global"
	const book = makeBook(umas, [])
	// Umas 1 to 3 are on the team.
	const races = { ...emptyRaces(), dirt: [newSlot(1, "front"), newSlot(2, "front"), newSlot(3, "late")] }
	const list = (letter: AptitudeKey, filter: GlobalFilter) =>
		umasFor({ letter, umas, races, book, filter, standing }).map((uma) => uma.name)

	it("reads one letter alone, never both: best letter first, then out before soon, then by name", () => {
		// Dirt: Ace Dirt at S, then the A's out on Global, then the one coming. Mile Only (Dirt G) and Twin (Dirt B) are not.
		expect(list("dirt", "soon")).toEqual(["Ace Dirt", "Dirt Only", "Duo", "Twin (Summer)", "Coming"])
		// Mile: Mile Only is in, whatever her Dirt; Dirt Only (Mile B) is not. Twin's two outfits tie, so the name decides.
		expect(list("mile", "soon")).toEqual(["Ace Dirt", "Duo", "Mile Only", "Twin", "Coming"])
	})

	it("starts on Global and the next six months; Global only and All are the other choices", () => {
		expect(list("dirt", "global")).toEqual(["Ace Dirt", "Dirt Only", "Duo", "Twin (Summer)"])
		// All: the JP-only outfit at S now stands for her character.
		expect(list("dirt", "all")).toEqual(["Ace Dirt", "Duo (JP)", "Dirt Only", "Twin (Summer)", "Coming", "Far Off"])
	})

	it("never lists a character already on the team", () => {
		expect(list("dirt", "all").some((name) => name.startsWith("Uma "))).toBe(false)
	})
})

describe("the owner's team", () => {
	it("calls nothing a gap within 1,500 of the level", () => {
		const { races, book } = ownerLineup()
		const veterans = [...book.veteransById.values()]
		const gaps = trainGaps({ rules: RULES, races, perRace: 3, book, veterans })
		// Their fifteen add up to 284,317: an average of 18,954. Dirt's Ace counts 15,849 (Dirt B), 3,105 under;
		// Long's weakest counts 17,283, 1,671 under. Every other race's weakest is within 1,500.
		expect(gaps.map((gap) => [gap.race.key, gap.gain])).toEqual([["dirt", 3105], ["long", 1671]])
	})
})
