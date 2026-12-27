import { describe, expect, it } from "vitest"
import type { PlannedParent } from "../types/parents"
import { affinityBook, affinityOf } from "../utils/affinity"
import {
	bringsHerParents, canBeParent, ownSparks, parentAbove, placeParent, plannedLegacy, plannedLineage, siblingOf, typeParentSparks,
	type ParentBook, type ParentGames,
} from "../utils/parents"
import { planStartLetters } from "../utils/teamTrialsLetters"
import { sparkBook as readSparkBook } from "../utils/typedSparks"
import type { VeteranGame } from "../utils/veteranGameData"
import { ALL_A, makeUma, makeVeteran } from "./fixtures/teamTrialsFixture"

/** Who may stand as a parent or grandparent, and what the six pass on (utils/parents.ts). */

const UMAS = [1, 2, 3, 4, 5, 6, 7].map((id) => makeUma(id, { character_id: 1000 + id, game_id: 100001 + id * 100 }))
const book: ParentBook = {
	umasById: new Map(UMAS.map((uma) => [uma.id, uma])),
	veteransById: new Map([
		[11, makeVeteran(11, 2, { has_game_data: true })],
		[12, makeVeteran(12, 3, { has_game_data: false })], // typed by hand: no game file
	]),
}
const SPARKS = readSparkBook([1, 2, 3].map((stars) => ({ id: 3200 + stars, kind: "aptitude" as const, stars, name: "Mile" })))
const NONE: ParentGames = new Map()
const mile = (stars: 1 | 2 | 3) => [3200 + stars]
const at = (position: PlannedParent["position"], uma: number, sparks: number[] = [], trained_uma: number | null = null): PlannedParent => ({ position, uma, trained_uma, sparks })

describe("the places", () => {
	it("knows whose parent each place is, and the one beside it", () => {
		expect([1, 2, 11, 12, 21, 22].map((place) => parentAbove(place as 1))).toEqual([null, null, 1, 1, 2, 2])
		expect([1, 2, 11, 12, 21, 22].map((place) => siblingOf(place as 1))).toEqual([2, 1, 12, 11, 22, 21])
	})

	it("clears the two under a parent who is swapped or removed, and no one else", () => {
		const six = [at(1, 2, mile(3)), at(2, 3), at(11, 4), at(12, 5), at(21, 6), at(22, 7)]
		expect(placeParent(six, 1, { uma: 5, trained_uma: null }).map((each) => [each.position, each.uma])).toEqual([[1, 5], [2, 3], [21, 6], [22, 7]])
		expect(placeParent(six, 2, null).map((each) => each.position)).toEqual([1, 11, 12])
		// A veteran of the same outfit is someone else: her own file has her parents.
		expect(placeParent(six, 1, { uma: 2, trained_uma: 11 }).map((each) => each.position)).toEqual([1, 2, 21, 22])
		// Picking the same outfit again changes nothing.
		expect(placeParent(six, 1, { uma: 2, trained_uma: null })).toEqual(six.map((each) => (each.position === 1 ? each : expect.objectContaining({ position: each.position, uma: each.uma }))))
	})

	it("swaps one grandparent alone, and drops the sparks typed for the one before", () => {
		const parents = [at(1, 2), at(11, 4, mile(2)), at(12, 5, mile(1))]
		const next = placeParent(parents, 11, { uma: 6, trained_uma: null })
		expect(next.map((each) => [each.position, each.uma, each.sparks ?? []])).toEqual([[1, 2, []], [11, 6, []], [12, 5, mile(1)]])
	})

	it("types sparks on an outfit, never on a linked veteran", () => {
		const parents = [at(1, 2, [], 11), at(2, 3)]
		expect(typeParentSparks(parents, 1, mile(3))).toEqual(parents)
		expect(typeParentSparks(parents, 2, mile(3))[1].sparks).toEqual(mile(3))
	})

	it("never lets an uma be her own child's character, or both of the two", () => {
		const other = makeUma(8, { character_id: 1002 }) // another outfit of uma 2
		expect(canBeParent(other, UMAS[1], undefined)).toBe(false)
		expect(canBeParent(other, UMAS[0], UMAS[1])).toBe(false)
		expect(canBeParent(other, UMAS[0], UMAS[2])).toBe(true)
	})
})

describe("what they pass on", () => {
	it("starts her at A where the two parents alone would say B (the plan's worked example)", () => {
		const own = { ...ALL_A, mile: 4 } // D
		const parents = [at(1, 2, mile(3)), at(11, 4, mile(2)), at(12, 5), at(2, 3, mile(1)), at(21, 6, mile(3)), at(22, 7)]
		const start = (family: PlannedParent[]) =>
			planStartLetters(own, family, ([1, 2] as const).flatMap((place) => plannedLegacy(place, family, NONE, SPARKS, book) ?? [])).mile
		expect(start(parents)).toBe(7) // 3+2+0 and 1+3+0: nine stars, three letters
		expect(start(parents.filter((each) => each.position < 3))).toBe(6) // four stars, two letters
	})

	it("reads a grandparent's sparks under a parent with none of her own, and nothing from bare outfits", () => {
		expect(plannedLegacy(1, [at(1, 2), at(11, 4, mile(2))], NONE, SPARKS, book)?.totals).toEqual([{ kind: "aptitude", name: "Mile", stars: 2 }])
		expect(plannedLegacy(1, [at(1, 2), at(11, 4)], NONE, SPARKS, book)).toBeNull()
		expect(plannedLegacy(2, [at(1, 2, mile(3))], NONE, SPARKS, book)).toBeNull()
	})

	it("takes a linked veteran's two parents from her file, and waits for it", () => {
		const parent = at(1, 2, [], 11)
		expect(bringsHerParents(parent, book)).toBe(true)
		expect(bringsHerParents(at(1, 3, [], 12), book)).toBe(false)
		expect(plannedLegacy(1, [parent], NONE, SPARKS, book)).toBeNull()
		const spark = { id: 3203, kind: "aptitude", name: "Mile", stars: 3 }
		const game = { sparks: [spark], parents: [{ position: 10, cardId: null, sparks: [{ ...spark, id: 3202, stars: 2 }], grandparents: [] }], saddles: [1] } as unknown as VeteranGame
		const games: ParentGames = new Map([[11, game]])
		expect(plannedLegacy(1, [parent], games, SPARKS, book)?.totals).toEqual([{ kind: "aptitude", name: "Mile", stars: 5 }])
		expect(ownSparks(parent, games, SPARKS)).toEqual([spark])
	})

	it("adds typed grandparents to the affinity, which stays a floor", () => {
		const tables = affinityBook({ relations: [{ type: 1, point: 7, members: [1001, 1002, 1003, 1004] }], ranks: [{ rank: 1, min: 0, max: 9999 }], saddles: [] })
		const parents = [at(1, 2), at(2, 3)]
		const affinity = (family: PlannedParent[]) => affinityOf(tables, plannedLineage(1001, family, NONE, book)!)!
		// Her with each, and the two with each other: three sevens.
		expect(affinity(parents)).toMatchObject({ total: 21, complete: false })
		// Uma 4 under parent 1: one more seven, for the three of them.
		expect(affinity([...parents, at(11, 4)])).toMatchObject({ total: 28, complete: false })
		// A linked veteran whose file isn't in yet: no figure rather than one that jumps.
		expect(plannedLineage(1001, [at(1, 2, [], 11), at(2, 3)], NONE, book)).toBeNull()
	})
})
