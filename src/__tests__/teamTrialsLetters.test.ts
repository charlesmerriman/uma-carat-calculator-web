import { describe, expect, it } from "vitest"
import type { AptitudeKey } from "../types/pvpTeam"
import type { TrialsPlannedParent } from "../types/teamTrials"
import type { VeteranDetail } from "../types/trainedUma"
import { lineageParent, parentLegacy, planStartLetters, startingLetters } from "../utils/teamTrialsLetters"
import { inheritedStars } from "../utils/teamTrialsPlans"
import type { Aptitudes } from "../utils/teamTrialsRating"
import { sparkBook, typedLegacy, type SparkBook } from "../utils/typedSparks"
import { legacyOf, type Spark } from "../utils/veteranGameData"

/**
 * The starting letters a plan predicts (utils/teamTrialsLetters.ts;
 * notes/team-trials/inheritance-research.md, section (a)), read the way the
 * planned runner's column reads them: each parent's legacy (legacyOf, or a
 * borrowed parent's typed sparks), summed across the two (inheritedStars).
 */

// 1..8 is G..S.
const G = 1, F = 2, E = 3, D = 4, C = 5, B = 6, A = 7, S = 8

/** A pink spark as the API names it; the id is the game's (group x 100 + stars). */
const GROUPS: Record<string, number> = {
	Turf: 11, Dirt: 12, "Front Runner": 21, "Pace Chaser": 22, "Late Surger": 23, "End Closer": 24, Sprint: 31, Mile: 32, Medium: 33, Long: 34,
}
const pink = (name: string, stars: number): Spark => ({ id: GROUPS[name] * 100 + stars, kind: "aptitude", name, stars })
const blue = (name: string, stars: number): Spark => ({ id: 100 + stars, kind: "stat", name, stars })

/** A linked parent: her own sparks, then her two parents'. */
const parent = (own: Spark[], first: Spark[] = [], second: Spark[] = []) =>
	legacyOf({ sparks: own, parents: [{ sparks: first }, { sparks: second }] })

const letters = (apt: Partial<Aptitudes>): Aptitudes => ({
	turf: null, dirt: null, short: null, mile: null, medium: null, long: null, front: null, pace: null, late: null, end: null, ...apt,
})

const changed = (before: Aptitudes, after: Aptitudes) =>
	Object.fromEntries((Object.keys(before) as AptitudeKey[]).filter((key) => before[key] !== after[key]).map((key) => [key, after[key]]))

describe("startingLetters", () => {
	// The note's Smart Falcon (outfit 104601): parent 1 Inari One (her parents Tamamo Cross and Oguri Cap),
	// parent 2 Seiun Sky (her parents Agnes Digital and Kitasan Black), one pink each.
	const falcon = letters({ turf: E, dirt: A, short: B, mile: A, medium: A, long: E, front: A, pace: D, late: G, end: G })
	const inari = parent([pink("Late Surger", 2), blue("Speed", 3)], [pink("Pace Chaser", 3)], [pink("Late Surger", 2)])
	const seiun = parent([pink("Turf", 2)], [pink("Dirt", 2)], [pink("Medium", 3)])

	it("reads the worked example: grandparents count, Dirt and Medium stop at A", () => {
		const start = startingLetters(falcon, inheritedStars([inari, seiun]))
		expect(changed(falcon, start)).toEqual({ late: E, pace: C, turf: D })
		// Parents only would have said F and D; she finished at E and C.
		expect(start.dirt).toBe(A)
		expect(start.medium).toBe(A)
	})

	it("looks the step up once on the six legacies' sum, never per parent", () => {
		// 1 star from each parent is 2 stars: +1, not +1 and +1.
		const one = parent([pink("Long", 1)])
		expect(startingLetters(letters({ long: G }), inheritedStars([one, one])).long).toBe(F)
	})

	it.each([
		[0, G], [1, F], [3, F], [4, E], [6, E], [7, D], [9, D], [10, C], [18, C],
	])("moves G up by the step for %i stars", (stars, expected) => {
		expect(startingLetters(letters({ mile: G }), [{ kind: "aptitude", name: "Mile", stars }]).mile).toBe(expected)
	})

	it("stops at A: a Long B with 6 stars starts at A, not S", () => {
		expect(startingLetters(letters({ long: B }), [{ kind: "aptitude", name: "Long", stars: 6 }]).long).toBe(A)
	})

	it("never lowers an S, and leaves a blank letter blank", () => {
		const start = startingLetters(letters({ turf: S, dirt: null }), [
			{ kind: "aptitude", name: "Turf", stars: 3 },
			{ kind: "aptitude", name: "Dirt", stars: 3 },
		])
		expect(start.turf).toBe(S)
		expect(start.dirt).toBeNull()
	})

	it("reads the Sprint spark as the short column and passes over blues and unknown names", () => {
		const start = startingLetters(letters({ short: E, mile: E }), [
			{ kind: "aptitude", name: "Sprint", stars: 4 },
			{ kind: "stat", name: "Mile", stars: 9 },
			{ kind: "aptitude", name: "Snow", stars: 9 },
		])
		expect(start).toEqual(letters({ short: C, mile: E }))
	})

	it("counts a borrowed parent's typed sparks as her side, and a bare outfit adds nothing", () => {
		const book = sparkBook([pink("Dirt", 3), blue("Speed", 3)])
		const borrowed = typedLegacy([1203, 103], book)
		const taiki = parent([pink("Dirt", 2)], [pink("Dirt", 3)], [pink("Mile", 2)])
		// Taiki's side 5 + the borrowed 3 = 8 stars of Dirt: G up three, to D. Her Mile 2 stars: C to B.
		const start = startingLetters(letters({ dirt: G, mile: C }), inheritedStars([taiki, borrowed]))
		expect(start).toEqual(letters({ dirt: D, mile: B }))
		// The same runner with the borrowed parent as a bare outfit: Taiki's side alone, 5 stars, +2.
		expect(startingLetters(letters({ dirt: G }), inheritedStars([taiki])).dirt).toBe(E)
	})
})

/**
 * What a plan's Team Rank reads (the owner, 2026-12-17): her own letters
 * until a parent is picked, then the ones she starts with over the legacies on
 * record, each parent read as the page reads her (parentLegacy).
 */
describe("planStartLetters", () => {
	const own = letters({ dirt: G, mile: C, turf: A })
	const book = sparkBook([pink("Dirt", 3), pink("Mile", 3), blue("Speed", 3)])
	const borrowed = (sparks: number[]): TrialsPlannedParent => ({ position: 1, uma: 1, trained_uma: null, sparks })
	const outfitOnly: TrialsPlannedParent = { position: 2, uma: 2, trained_uma: null, sparks: [] }
	/** A plan's parents, each read the way the page reads her (no veteran records here). */
	const startOf = (parents: TrialsPlannedParent[], spark: SparkBook | null = book) =>
		planStartLetters(own, parents, parents.flatMap((each) => parentLegacy(each, undefined, spark) ?? []))

	it("gives a plan with no parents her own letters", () => {
		expect(startOf([])).toBe(own)
	})

	it("raises a letter from one parent's pinks", () => {
		// Dirt 3 stars: G up one, to F. Mile and Turf have no pinks.
		expect(startOf([borrowed([1203, 103])])).toEqual({ ...own, dirt: F })
	})

	it("counts an outfit-only parent as nothing", () => {
		expect(startOf([outfitOnly])).toEqual(own)
		expect(startOf([borrowed([1203]), outfitOnly])).toEqual({ ...own, dirt: F })
	})

	it("counts what is on record while the rest loads: a partial sum is a floor, never blank", () => {
		// The spark list not in yet: her typed parent adds nothing, so her own letters.
		expect(startOf([borrowed([1203])], null)).toEqual(own)
		// A linked parent whose record is still loading adds nothing; the typed one still counts.
		const linked: TrialsPlannedParent = { position: 2, uma: 2, trained_uma: 11 }
		expect(parentLegacy(linked, undefined, book)).toBeNull()
		expect(startOf([borrowed([1203]), linked])).toEqual({ ...own, dirt: F })
	})

	it("reads a linked parent's record once it is in: her own sparks and her parents'", () => {
		const linked: TrialsPlannedParent = { position: 2, uma: 2, trained_uma: 11 }
		const detail = {
			id: 11,
			// Her own Mile 3★, and her parent's Mile 2★ (positions 10 and 20 are her parents).
			game_data: { factor_info_array: [{ factor_id: 3203 }], succession_chara_array: [{ position_id: 10, card_id: 100101, factor_info_array: [{ factor_id: 3202 }] }] },
			sparks: { "3203": { name: "Mile", kind: "aptitude", stars: 3 }, "3202": { name: "Mile", kind: "aptitude", stars: 2 } },
		} as unknown as VeteranDetail
		const legacy = parentLegacy(linked, detail, null)
		// Mile 5 stars: C up two, to A.
		expect(planStartLetters(own, [linked], legacy ? [legacy] : [])).toEqual({ ...own, mile: A })
	})
})

/**
 * A Stronger runner's plan (the owner, 2026-12-17): her copied parents are
 * bare outfits on the plan, so they are read from her veteran's game file,
 * all six legacies (lineageParent; the slot is the link).
 */
describe("a Stronger runner's copied parents", () => {
	// Her outfit's own letters: a new career starts from these, never from her veteran's finished ones.
	const own = letters({ turf: E, dirt: A, mile: C, late: G })
	// Site umas 2 and 3 are game outfits 100201 and 100301.
	const umasById = new Map([[2, { game_id: 100201 }], [3, { game_id: 100301 }]])
	const row = (position: number, cardId: number, sparks: Spark[]) => ({ position, cardId, grade: null, sparks, saddles: null })
	// Parent 10 (outfit 2): Late Surger 2★, her parents Late 2★ and Turf 1★. Parent 20 (outfit 3): Mile 1★, her parents Late 3★ and nothing.
	const game = {
		parents: [
			{ ...row(10, 100201, [pink("Late Surger", 2), blue("Speed", 3)]), grandparents: [row(11, 900, [pink("Late Surger", 2)]), row(12, 901, [pink("Turf", 1)])] },
			{ ...row(20, 100301, [pink("Mile", 1)]), grandparents: [row(21, 902, [pink("Late Surger", 3)]), row(22, 903, [])] },
		],
	}
	const lineage = { game, umasById }
	const copied: TrialsPlannedParent[] = [
		{ position: 1, uma: 2, trained_uma: null, sparks: [] },
		{ position: 2, uma: 3, trained_uma: null },
	]
	const startOf = (parents: TrialsPlannedParent[], from = lineage as typeof lineage | null, spark: SparkBook | null = null) =>
		planStartLetters(own, parents, parents.flatMap((each) => parentLegacy(each, undefined, spark, from) ?? []))

	it("counts all six legacies' pinks, grandparents included", () => {
		// Late 2+2+3 = 7★: G up three, to D. Turf 1★: E to D. Mile 1★: C to B. Parents alone would say Late 2★, +1.
		expect(changed(own, startOf(copied))).toEqual({ late: D, turf: D, mile: B })
		expect(lineageParent(copied[0], lineage)?.position).toBe(10)
	})

	it("counts a swapped parent by the usual rule", () => {
		// Parent 2 picked again as another outfit (uma 4, a bare outfit): she adds nothing, parent 1's side still counts.
		const swapped = [copied[0], { position: 2 as const, uma: 4, trained_uma: null }]
		expect(lineageParent(swapped[1], lineage)).toBeNull()
		// Late 2+2 = 4★: +2, to E; Turf 1★: D. No Mile.
		expect(changed(own, startOf(swapped))).toEqual({ late: E, turf: D })
		// The same outfit with a veteran of the player's linked is hers, not the file's (her record isn't in here: nothing).
		expect(lineageParent({ position: 2, uma: 3, trained_uma: 11 }, lineage)).toBeNull()
	})

	it("lets typed sparks win: they are what the player said that parent holds", () => {
		const typed = { ...copied[1], sparks: [3203] }
		expect(lineageParent(typed, lineage)).toBeNull()
		// Mile 3★ typed: C to B; parent 2's side in the file (Late 3★) is no longer counted.
		expect(changed(own, startOf([copied[0], typed], lineage, sparkBook([pink("Mile", 3)])))).toEqual({ late: E, turf: D, mile: B })
	})

	it("matches the outfit in the same place only", () => {
		// The two parents swapped places on the plan: neither is the copy any more.
		const crossed: TrialsPlannedParent[] = [{ position: 1, uma: 3, trained_uma: null }, { position: 2, uma: 2, trained_uma: null }]
		expect(startOf(crossed)).toEqual(own)
	})

	it("counts nothing with no lineage (a plan no Stronger slot holds)", () => {
		expect(startOf(copied, null)).toEqual(own)
	})
})
