import { describe, expect, it } from "vitest"
import type { StoredMatch, StoredRunner, TrialsRaceKey } from "../types/teamTrials"
import { emptyRaces, newSlot } from "../utils/teamTrialsLineup"
import type { CatalogueSkill } from "../types/pvpTeam"
import { averageSums, firesLow, pastRunners, PERCENTILE_FLOOR, percentile, runnerStats, skillFires, statsKey, type RunnerStats } from "../utils/teamTrialsStats"
import { runnerKey, veteransByRunner } from "../utils/trainedUmaKeys"
import { makeUma, makeVeteran } from "./fixtures/teamTrialsFixture"

/**
 * A runner's figures over many stored matches (utils/teamTrialsStats.ts),
 * on hand-made matches: only the fields the figures read are real.
 */

let nextId = 1

/** The outfit each of these veterans runs in. */
const cardOf = (importKey: number | null) => 100000 + (importKey ?? 0)
const keyOf = (importKey: number) => runnerKey(importKey, cardOf(importKey))

/** One runner; `base` defaults to her score (no bonuses). */
const runner = (race: TrialsRaceKey, position: number, importKey: number | null, score: number, extra: Partial<StoredRunner> = {}): StoredRunner => ({
	race, position, card: cardOf(importKey), uma: null, trained_uma: null, import_key: importKey, style: "pace", place: position, score, base: score, ...extra,
})

const match = (playedAt: string, runners: StoredRunner[]): StoredMatch => ({
	id: nextId++, played_at: playedAt, week_start: "2026-12-07", score: 0, victory: 0, races_won: 0, won_races: [], support: 0, class_name: "Class 6", runners,
})

describe("runnerStats", () => {
	it("works the module's example: four Mile matches, average 49,750, median 49,000", () => {
		const scores = [40000, 52000, 46000, 61000]
		const places = [3, 1, 2, 1]
		const matches = scores.map((score, at) => match(`2026-12-1${at}T10:00:00Z`, [runner("mile", 1, 7001, score, { place: places[at] })]))
		const stats = runnerStats(matches).get(statsKey(keyOf(7001), "mile"))
		expect(stats).toEqual({
			key: keyOf(7001),
			importKey: 7001,
			race: "mile",
			matches: 4,
			average: 49750,
			median: 49000,
			// Four matches is under the floor.
			p25: null,
			p75: null,
			best: 61000,
			lowest: 40000,
			averagePlace: 1.8,
			// Alone in her race, she tops it every time.
			topOfThree: 4,
			lastPlayed: "2026-12-13T10:00:00Z",
		})
	})

	it("takes the middle score for an odd count", () => {
		const matches = [30000, 50000, 41000].map((score, at) => match(`2026-12-1${at}T10:00:00Z`, [runner("long", 2, 7002, score)]))
		const stats = runnerStats(matches).get(statsKey(keyOf(7002), "long"))
		expect(stats).toMatchObject({ matches: 3, median: 41000, average: 40333, best: 50000, lowest: 30000 })
	})

	it("counts a tie for the top of her three for each runner in it, on points before bonuses", () => {
		const played = match("2026-12-10T10:00:00Z", [
			// The Ace's bonus puts her ahead as shown; before bonuses she ties the second runner.
			runner("sprint", 1, 1, 55000, { base: 45000 }),
			runner("sprint", 2, 2, 45000),
			runner("sprint", 3, 3, 30000),
		])
		const stats = runnerStats([played])
		expect(stats.get(statsKey(keyOf(1), "sprint"))?.topOfThree).toBe(1)
		expect(stats.get(statsKey(keyOf(2), "sprint"))?.topOfThree).toBe(1)
		expect(stats.get(statsKey(keyOf(3), "sprint"))?.topOfThree).toBe(0)
	})

	it("keeps a veteran's figures by the game's id across a re-import", () => {
		// Before and after a re-import her Collection row changed (trained_uma 5, then 9); the game's id did not.
		const matches = [
			match("2026-12-10T10:00:00Z", [runner("dirt", 1, 7003, 40000, { trained_uma: 5 })]),
			match("2026-12-11T10:00:00Z", [runner("dirt", 1, 7003, 50000, { trained_uma: 9 })]),
		]
		const stats = runnerStats(matches)
		expect(stats.size).toBe(1)
		expect(stats.get(statsKey(keyOf(7003), "dirt"))).toMatchObject({ matches: 2, average: 45000, lastPlayed: "2026-12-11T10:00:00Z" })
	})

	it("keeps two game accounts' umas of one number apart", () => {
		// The Collection was overwritten with another account: the matches of the one before stay.
		const stats = runnerStats([
			match("2026-12-10T10:00:00Z", [runner("dirt", 1, 7003, 40000, { card: 100101 })]),
			match("2026-12-22T10:00:00Z", [runner("dirt", 1, 7003, 60000, { card: 100202 })]),
		])
		expect(stats.get(statsKey(runnerKey(7003, 100101), "dirt"))).toMatchObject({ matches: 1, average: 40000 })
		expect(stats.get(statsKey(runnerKey(7003, 100202), "dirt"))).toMatchObject({ matches: 1, average: 60000 })
	})

	it("keeps one veteran's races apart", () => {
		const stats = runnerStats([match("2026-12-10T10:00:00Z", [runner("dirt", 1, 7004, 40000), runner("mile", 2, 7004, 30000)])])
		expect(stats.get(statsKey(keyOf(7004), "dirt"))?.average).toBe(40000)
		expect(stats.get(statsKey(keyOf(7004), "mile"))?.average).toBe(30000)
	})

	it("leaves out a runner the file named no veteran for", () => {
		const stats = runnerStats([match("2026-12-10T10:00:00Z", [runner("medium", 1, null, 60000), runner("medium", 2, 7005, 40000)])])
		expect([...stats.keys()]).toEqual([statsKey(keyOf(7005), "medium")])
		// She still counts as a team-mate: the nameless runner's points beat hers.
		expect(stats.get(statsKey(keyOf(7005), "medium"))?.topOfThree).toBe(0)
	})
})

describe("percentiles", () => {
	it("works the module's example: six matches, 25th 43,000, 75th 54,250", () => {
		const scores = [61000, 40000, 55000, 42000, 52000, 46000]
		const matches = scores.map((score, at) => match(`2026-12-1${at}T10:00:00Z`, [runner("mile", 1, 7001, score)]))
		expect(runnerStats(matches).get(statsKey(keyOf(7001), "mile"))).toMatchObject({ matches: 6, p25: 43000, median: 49000, p75: 54250 })
	})

	it("makes the 50th the median, odd and even", () => {
		expect(percentile([40000, 46000, 49000, 52000, 61000], 0.5)).toBe(49000)
		expect(percentile([40000, 46000, 52000, 61000], 0.5)).toBe(49000)
	})

	it("lands on her own scores when the count allows: five matches", () => {
		const sorted = [40000, 46000, 49000, 52000, 61000]
		expect([percentile(sorted, 0.25), percentile(sorted, 0.75)]).toEqual([46000, 52000])
	})

	it("starts at the floor, never under it", () => {
		const at = (count: number) =>
			runnerStats(Array.from({ length: count }, (_, i) => match(`2026-12-${10 + i}T10:00:00Z`, [runner("dirt", 1, 7004, 40000 + i * 1000)]))).get(statsKey(keyOf(7004), "dirt"))
		expect(at(PERCENTILE_FLOOR - 1)).toMatchObject({ p25: null, p75: null })
		expect(at(PERCENTILE_FLOOR)).toMatchObject({ p25: 41000, p75: 43000 })
	})
})

describe("skillFires", () => {
	const skill = (gameId: number, name: string): CatalogueSkill => ({
		id: gameId, game_id: gameId, name, description: "", image: null, rarity: 1, tier: null, group_id: null, cost: null,
	})
	const book = new Map([10, 20, 30, 40].map((id) => [id, skill(id, `Skill ${id}`)] as const))

	it("puts the most often fired first by share, a tie in her order, and names only what the catalogue knows", () => {
		const fires = skillFires(
			{ runners: [{ import_key: 7001, card: cardOf(7001), race: "mile", skills: [[10, 5, 8], [20, 4, 6], [30, 2, 3], [99, 6, 6], [40, 6, 6]] }] },
			book
		)
		// 40 at 6 of 6; 20 and 30 both two thirds, in her order; 10 at 5 of 8. 99 is unknown.
		expect(fires.get(statsKey(keyOf(7001), "mile"))?.map((row) => [row.skill.name, row.fired, row.of])).toEqual([
			["Skill 40", 6, 6],
			["Skill 20", 4, 6],
			["Skill 30", 2, 3],
			["Skill 10", 5, 8],
		])
	})

	it("puts her own unique first even if it never fired, and leaves an inherited one in the ordinary order", () => {
		// The catalogue's ids differ from the game's, as they do on the site.
		const named = (id: number, gameId: number, name: string, rarity: number) => [gameId, { ...skill(gameId, name), id, rarity }] as const
		const catalogue = new Map([
			named(1, 200012, "White", 1),
			named(2, 200331, "Gold", 2),
			// Another uma's unique, inherited: the same kind of name, but a white skill.
			named(3, 900071, "Inherited", 1),
			named(4, 100681, "Unique", 5),
		])
		const fires = skillFires(
			{ runners: [{ import_key: 7001, card: cardOf(7001), race: "mile", skills: [[200012, 3, 8], [900071, 5, 8], [200331, 8, 8], [100681, 0, 8]] }] },
			catalogue
		)
		expect(fires.get(statsKey(keyOf(7001), "mile"))?.map((row) => [row.skill.name, row.fired])).toEqual([
			["Unique", 0],
			["Gold", 8],
			["Inherited", 5],
			["White", 3],
		])
	})

	it("keeps two game accounts' umas of one number apart", () => {
		const fires = skillFires(
			{ runners: [{ import_key: 7001, card: 100101, race: "mile", skills: [[10, 1, 1]] }, { import_key: 7001, card: 100202, race: "mile", skills: [[20, 0, 2]] }] },
			book
		)
		expect(fires.get(statsKey(runnerKey(7001, 100101), "mile"))).toMatchObject([{ fired: 1, of: 1 }])
		expect(fires.get(statsKey(runnerKey(7001, 100202), "mile"))).toMatchObject([{ fired: 0, of: 2 }])
	})

	it("keeps each veteran's races apart", () => {
		const fires = skillFires(
			{ runners: [{ import_key: 7001, card: cardOf(7001), race: "mile", skills: [[10, 1, 1]] }, { import_key: 7001, card: cardOf(7001), race: "long", skills: [[10, 0, 2]] }] },
			book
		)
		expect(fires.get(statsKey(keyOf(7001), "long"))?.[0]).toMatchObject({ fired: 0, of: 2 })
		expect(fires.get(statsKey(keyOf(7001), "mile"))?.[0]).toMatchObject({ fired: 1, of: 1 })
	})
})

/** A skill that fires in under half her matches is red (the team, 2026-12-19). */
describe("firesLow", () => {
	it("is under half, exactly half not", () => {
		const low = (fired: number, of: number) => firesLow({ fired, of })
		expect([low(20, 20), low(11, 20), low(10, 20), low(9, 20), low(0, 20)]).toEqual([false, false, false, true, true])
		// 3 of 7 is under half; 4 of 7 is not.
		expect([low(3, 7), low(4, 7)]).toEqual([true, false])
	})

	it("says nothing under the percentiles' floor: 1 of 2 is noise", () => {
		expect(PERCENTILE_FLOOR).toBe(5)
		expect([firesLow({ fired: 1, of: 2 }), firesLow({ fired: 0, of: 4 }), firesLow({ fired: 0, of: 5 })]).toEqual([false, false, true])
	})
})

describe("averageSums", () => {
	/** Just the figure the sums read; the rest of a runner's figures don't matter here. */
	const figures = (average: number): RunnerStats => ({
		key: "0:0", importKey: 0, race: "sprint", matches: 10, average, median: average, p25: null, p75: null, best: average, lowest: average, averagePlace: 1, topOfThree: 0, lastPlayed: "",
	})
	// Each place's average by the slot's uma id; uma 9 has no matches.
	const AVERAGES = new Map<number, number>([[1, 60956], [2, 58957], [3, 56817], [4, 52747], [5, 46896], [6, 42278]])
	const lookup = (slot: { uma: number }) => {
		const average = AVERAGES.get(slot.uma)
		return average == null ? null : figures(average)
	}

	it("adds a column's averages, and a runner with no matches adds nothing", () => {
		const races = emptyRaces()
		// The canvas's Long column: Kitasan Black 60,956, Tamamo Cross no matches, Gold Ship 58,957.
		races.long = [newSlot(1, "front"), newSlot(9, "end"), newSlot(2, "end")]
		expect(averageSums(races, 3, lookup).columns.long).toBe(119913)
	})

	it("makes the team sum the five column sums added up", () => {
		const races = emptyRaces()
		races.sprint = [newSlot(3, "front"), newSlot(4, "pace"), newSlot(5, "late")]
		races.long = [newSlot(1, "front"), newSlot(9, "end"), newSlot(2, "end")]
		races.dirt = [newSlot(6, "pace"), null, null]
		const sums = averageSums(races, 3, lookup)
		expect(sums.columns).toEqual({ sprint: 156460, mile: 0, medium: 0, long: 119913, dirt: 42278 })
		expect(sums.team).toBe(156460 + 0 + 0 + 119913 + 42278)
	})

	it("counts only the places the class shows", () => {
		const races = emptyRaces()
		races.sprint = [newSlot(3, "front"), newSlot(4, "pace"), newSlot(5, "late")]
		// One runner a race: the stored second and third places are left out.
		expect(averageSums(races, 1, lookup)).toEqual({ columns: { sprint: 56817, mile: 0, medium: 0, long: 0, dirt: 0 }, team: 56817 })
	})
})

describe("pastRunners", () => {
	// Newest first, as the API sends them. Game ids 1 and 2 have Collection rows; 3 was deleted from it.
	const matches = [
		match("2026-12-11T10:00:00Z", [runner("long", 1, 1, 50000, { uma: 41 }), runner("long", 2, 3, 30000, { uma: 43 }), runner("mile", 1, 2, 70000, { uma: 42 })]),
		match("2026-12-10T10:00:00Z", [runner("long", 1, 2, 40000, { uma: 42 }), runner("long", 2, 3, 34000, { uma: 99 })]),
	]
	const stats = runnerStats(matches)
	const umasById = new Map([[41, { ...makeUma(41), game_id: cardOf(1) }], [42, { ...makeUma(42), game_id: cardOf(2) }]])
	const byKey = veteransByRunner([makeVeteran(201, 41, { import_key: 1 }), makeVeteran(202, 42, { import_key: 2 })], umasById)

	it("lists who ran the race and is not running it now, best average first", () => {
		const past = pastRunners(stats, matches, "long", new Set([keyOf(1)]), byKey)
		// Game id 1 runs Long now; 2 averages 40,000 there, 3 averages 32,000. 2's Mile figures are another race's.
		expect(past.map((each) => [each.stats.importKey, each.stats.average])).toEqual([[2, 40000], [3, 32000]])
		expect(past[0].veteran?.id).toBe(202)
		expect(past[0].uma).toBe(42)
	})

	it("names a veteran no longer in the Collection from her newest stored match", () => {
		const past = pastRunners(stats, matches, "long", new Set(), byKey)
		const gone = past.find((each) => each.stats.importKey === 3)
		expect(gone).toMatchObject({ veteran: null, uma: 43 })
	})

	it("carries the strategy of her newest match in this race, or none when its file didn't say", () => {
		const runs = [
			match("2026-12-12T10:00:00Z", [runner("mile", 1, 1, 50000, { style: "end" })]),
			match("2026-12-11T10:00:00Z", [runner("long", 1, 1, 50000, { style: "late" }), runner("long", 2, 2, 40000, { style: "" })]),
			match("2026-12-10T10:00:00Z", [runner("long", 1, 1, 50000, { style: "front" }), runner("long", 2, 2, 40000, { style: "front" })]),
		]
		const past = pastRunners(runnerStats(runs), runs, "long", new Set(), byKey)
		expect(past.map((each) => [each.stats.importKey, each.style])).toEqual([[1, "late"], [2, null]])
	})

	it("lists the uma of the account before beside a runner of the same number, and not as her", () => {
		const both = [match("2026-12-22T10:00:00Z", [runner("long", 1, 1, 61000)]), match("2026-12-01T10:00:00Z", [runner("long", 1, 1, 20000, { card: 100999, uma: 77 })])]
		const past = pastRunners(runnerStats(both), both, "long", new Set([keyOf(1)]), byKey)
		expect(past.map((each) => [each.veteran, each.uma, each.stats.average])).toEqual([[null, 77, 20000]])
	})

	it("counts a runner active in another race as having run this one", () => {
		// Game id 2 is on the team (in the Mile, say); in Long she is past.
		expect(pastRunners(stats, matches, "long", new Set([keyOf(1)]), byKey).some((each) => each.stats.importKey === 2)).toBe(true)
		expect(pastRunners(stats, matches, "mile", new Set([keyOf(2)]), byKey)).toEqual([])
	})
})
