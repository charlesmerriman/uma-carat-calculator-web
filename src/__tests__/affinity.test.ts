import { describe, expect, it } from "vitest"
import type { AffinityTables } from "../types/teamTrials"
import {
	AFFINITY_SWITCHES, UNKNOWN_PARENT, affinityBook, affinityChange, affinityOf, affinityParent, bandOf, lineageOfVeteran, type AffinityBook, type AffinityLineage, type AffinityParent,
} from "../utils/affinity"
import { readVeteranGame } from "../utils/veteranGameData"
import fixture from "./fixtures/affinitySmartFalcon.json"

/**
 * Affinity's sum (utils/affinity.ts) on notes/affinity-notes.md's worked
 * example: one Smart Falcon veteran (1046) from Inari One (1034) and Seiun
 * Sky (1020), whose parents were Tamamo Cross (1021) and Oguri Cap (1006),
 * and Agnes Digital (1019) and Kitasan Black (1068). The fixture holds her
 * card and saddle ids and the slice of the game's tables she reads.
 */

const book = affinityBook(fixture.tables as AffinityTables)
const falcon = readVeteranGame(fixture.game_data)!
const lineage = lineageOfVeteran(1046, falcon)!

/** The figure with `candidate` at `position` and `other` in the other place. */
const affinityWith = (tables: AffinityBook, trainee: number, position: 1 | 2, candidate: AffinityParent, other: AffinityParent) =>
	affinityOf(tables, { trainee, parents: position === 1 ? [candidate, other] : [other, candidate] })

const ON = AFFINITY_SWITCHES
const relations = (parts: ReturnType<typeof affinityOf>) => parts!.parts.filter((part) => part.kind === "relation").map((part) => part.points)
const g1s = (parts: ReturnType<typeof affinityOf>) => parts!.parts.filter((part) => part.kind === "g1").map((part) => part.shared)

describe("the worked example", () => {
	it("adds the notes' seven relation sums and five shared-G1 counts", () => {
		const affinity = affinityOf(book, lineage)
		// Trainee + each parent, parent + parent, then the four trios.
		expect(relations(affinity)).toEqual([20, 16, 25, 9, 10, 8, 15])
		// Parent + parent, then each parent with her own two parents.
		expect(g1s(affinity)).toEqual([4, 4, 5, 11, 15])
	})

	it("reads 220 ◎ by default, the leads' rule", () => {
		expect(ON).toEqual({ parentPairRelation: true, parentOwnParentG1s: true })
		expect(affinityOf(book, lineage)).toMatchObject({ total: 220, complete: true, band: 3, firm: true })
	})

	it("moves with each unconfirmed switch, and the band turns on the own-parent G1s", () => {
		const total = (parentPairRelation: boolean, parentOwnParentG1s: boolean) => {
			const affinity = affinityOf(book, lineage, { parentPairRelation, parentOwnParentG1s })!
			return [affinity.total, affinity.band]
		}
		expect(total(false, true)).toEqual([195, 3])
		expect(total(true, false)).toEqual([115, 2])
		expect(total(false, false)).toEqual([90, 2])
	})
})

describe("the confirmed rules", () => {
	// Four made-up characters: 1 and 2 share a 7, 1, 2 and 3 a 2; 9 is in no group.
	const tiny = affinityBook({
		relations: [
			{ type: 1, point: 7, members: [1, 2] },
			{ type: 2, point: 2, members: [1, 2, 3] },
			{ type: 3, point: 1, members: [2, 3, 4] },
		],
		ranks: [{ rank: 2, min: 51, max: 150 }, { rank: 1, min: 0, max: 50 }, { rank: 3, min: 151, max: 9999 }],
		saddles: [
			{ id: 1, group: 1, type: 0, grade: 100 }, // a title
			{ id: 10, group: 37, type: 3, grade: 100 }, // a G1
			{ id: 18, group: 17, type: 3, grade: 100 }, // a G1 ...
			{ id: 155, group: 17, type: 3, grade: 100 }, // ... at another venue
			{ id: 40, group: 45, type: 2, grade: 200 }, // a G2
		],
	})
	const legacy = (chara: number, wins: number[] = []) => ({ chara, wins })

	it("counts a G1 once per race, and nothing but G1s", () => {
		const affinity = affinityOf(tiny, {
			trainee: 4,
			parents: [
				{ chara: 2, wins: [1, 10, 18, 40], grandparents: [legacy(3), legacy(1)] },
				{ chara: 3, wins: [1, 10, 155, 40], grandparents: [legacy(1), legacy(2)] },
			],
		}, { parentPairRelation: false, parentOwnParentG1s: false })!
		// Shared: 10, and 18/155 as one race. The title and the G2 add nothing.
		expect(g1s(affinity)).toEqual([2])
	})

	it("scores a grandparent of the trainee's own character 0 in her trio", () => {
		const with2 = (gp: number): AffinityLineage => ({
			trainee: 2,
			parents: [
				{ chara: 1, wins: [], grandparents: [legacy(gp), legacy(4)] },
				{ chara: 3, wins: [], grandparents: [legacy(4), legacy(4)] },
			],
		})
		// Trainee 2 + parent 1 + grandparent 3 would score the 2-point group; as herself (2), 0.
		expect(relations(affinityOf(tiny, with2(3)))[3]).toBe(2)
		expect(relations(affinityOf(tiny, with2(2)))[3]).toBe(0)
	})

	it("bands a total by the game's ranks", () => {
		expect([0, 50, 51, 150, 151, 9999, 12000].map((total) => bandOf(tiny, total))).toEqual([1, 1, 2, 2, 3, 3, 3])
	})
})

describe("what the site doesn't know", () => {
	it("leaves an outfit-only parent's trios and G1 pairs unknown, and the total a floor", () => {
		// Parent 2 picked as a bare Seiun Sky: her character, nothing more.
		const partial: AffinityLineage = { trainee: 1046, parents: [lineage.parents[0], affinityParent(1020, null)] }
		const affinity = affinityOf(book, partial)!
		// Known: trainee + each parent, parent + parent, parent 1's two trios and her two G1 pairs.
		expect(relations(affinity)).toEqual([20, 16, 25, 9, 10, null, null])
		expect(g1s(affinity)).toEqual([undefined, 4, 5, undefined, undefined])
		expect(affinity).toMatchObject({ total: 20 + 16 + 25 + 9 + 10 + 12 + 15, complete: false, band: 2, firm: false })
	})

	it("calls a floor already in the top band firm", () => {
		const partial: AffinityLineage = { trainee: 1046, parents: [affinityParent(1034, null), lineage.parents[1]] }
		// 20 + 16 + 25 + 8 + 15 relations, 33 + 45 from parent 2's own parents: 162, and more can only add.
		expect(affinityOf(book, partial)).toMatchObject({ total: 162, complete: false, band: 3, firm: true })
	})

	it("never counts a character the tables don't list as 0", () => {
		// 1999: a character out only in Japan, so Global's file has no groups for her.
		const affinity = affinityOf(book, { trainee: 1999, parents: lineage.parents })!
		// Every part with her in it is unknown; the parents' own pair is still known.
		expect(relations(affinity)).toEqual([null, null, 25, null, null, null, null])
		expect(affinity.complete).toBe(false)
	})

	it("reads a picked veteran's own wins and her parents as the trainee's grandparents", () => {
		// Seiun Sky's veteran: her wins, and her parents (Agnes Digital, Kitasan Black).
		const parent = affinityParent(1020, { saddles: lineage.parents[1].wins as number[], parents: falcon.parents[1].grandparents.map((each) => ({ ...each, grandparents: [] })) })
		expect(parent.grandparents?.map((each) => each.chara)).toEqual([1019, 1068])
		expect(affinityOf(book, { trainee: 1046, parents: [lineage.parents[0], parent] })).toMatchObject({ total: 220, complete: true })
	})

	it("is nothing without a trainee", () => {
		expect(affinityOf(book, { trainee: null, parents: lineage.parents })).toBeNull()
	})
})

describe("one parent changed (the parent window)", () => {
	const [inari, seiun] = lineage.parents

	it("puts the candidate in her place, whichever place it is", () => {
		expect(affinityWith(book, 1046, 2, seiun, inari)).toEqual(affinityOf(book, lineage))
		expect(affinityWith(book, 1046, 1, inari, seiun)).toEqual(affinityOf(book, lineage))
	})

	it("with the other place empty, sums the candidate's own parts as a floor", () => {
		const alone = affinityWith(book, 1046, 2, seiun, UNKNOWN_PARENT)!
		// Trainee + Seiun Sky, her two trios, her two G1 pairs: nothing with the empty place in it.
		expect(relations(alone)).toEqual([null, 16, null, null, null, 8, 15])
		expect(alone).toMatchObject({ total: 16 + 8 + 15 + 33 + 45, complete: false })
	})

	it("tells the change only between sums that leave the same parts unknown", () => {
		const now = affinityWith(book, 1046, 2, seiun, inari)!
		// Another veteran of hers with no G1 in common: a known sum, so a real change.
		const plainer = affinityWith(book, 1046, 2, { ...seiun, wins: [] }, inari)!
		expect(affinityChange(now, plainer)).toBe(plainer.total - now.total)
		expect(affinityChange(now, plainer)).toBeLessThan(0)
		// A bare outfit of her: her trios and G1s are unknown, so her floor is no change.
		const bare = affinityWith(book, 1046, 2, affinityParent(1020, null), inari)!
		expect(affinityChange(now, bare)).toBeNull()
		// With the other place empty, two candidates' floors leave the same parts unknown: the
		// change is her own-parent G1s (the parents' shared G1s are unknown in both).
		const floor = affinityWith(book, 1046, 2, seiun, UNKNOWN_PARENT)!
		const plainerFloor = affinityWith(book, 1046, 2, { ...seiun, wins: [] }, UNKNOWN_PARENT)!
		expect(affinityChange(floor, plainerFloor)).toBe(-(33 + 45))
	})
})
