import { describe, expect, it } from "vitest"
import { ALL_A, RULES, makeBook, makeUma, makeVeteran, ownerLineup } from "./fixtures/teamTrialsFixture"
import type { AptitudeKey, CatalogueUma } from "../types/pvpTeam"
import type { GlobalAvailability, GlobalFilter } from "../utils/globalAvailability"
import { emptyRaces, newSlot } from "../utils/teamTrialsLineup"
import type { TrialsRaceKey } from "../types/teamTrials"
import { runnerStats, statsKey, type SkillFire } from "../utils/teamTrialsStats"
import { runnerKey } from "../utils/trainedUmaKeys"
import { AVERAGED_SHOWN, failingSkills, trainGaps, trainPlaces, umasFor, usualCount, usualLevel, type StatsOf } from "../utils/teamTrialsTrainNext"

/**
 * Train next, from your lineup (utils/teamTrialsTrainNext.ts): the lowest
 * match averages on the team, then each race's weakest place by Team Rank
 * among those with no averages, and the catalogue's umas for a place by one
 * letter at a time.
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

describe("the places to train for, once matches are stored", () => {
	const { races, book } = ownerLineup()
	const veterans = [...book.veteransById.values()]
	/**
	 * `statsOf` over made-up matches: per place ("medium 2" is Medium's second
	 * slot), her points in every match and how many she ran. Built through
	 * runnerStats, so the averages are the board's own.
	 */
	const statsFrom = (runs: Record<string, [points: number, matches: number]>): StatsOf => {
		const matches = Array.from({ length: 8 }, (_, at) => ({
			id: at + 1, played_at: `2026-12-${String(at + 10)}T00:00:00Z`, week_start: "2026-12-07", score: 0, victory: 0, races_won: 0,
			won_races: [], support: 0, class_name: "Class 6",
			runners: Object.entries(runs).flatMap(([place, [score, count]]) => {
				const [race, position] = place.split(" ") as [TrialsRaceKey, string]
				const id = races[race][Number(position) - 1]!.trained_uma!
				return at < count
					? [{ race, position: Number(position), card: id, uma: id, trained_uma: id, import_key: id, style: "pace" as const, place: 1, score, base: score }]
					: []
			}),
		}))
		const stats = runnerStats(matches)
		return (slot, race) => stats.get(statsKey(runnerKey(book.veteransById.get(slot.trained_uma!)!.import_key!, slot.trained_uma!), race.key)) ?? null
	}
	const places = (statsOf: StatsOf | null, lineup = races) =>
		trainPlaces({ rules: RULES, races: lineup, perRace: 3, book, veterans, statsOf })
	const named = (list: ReturnType<typeof places>) => list.map((place) => `${place.race.key} ${place.index + 1}`)
	/** Every place at 60,000 over 8 matches, before a test lowers some. */
	const everyone = Object.fromEntries(
		(Object.keys(races) as TrialsRaceKey[]).flatMap((race) => [1, 2, 3].map((position) => [`${race} ${position}`, [60000, 8] as [number, number]]))
	)

	it("orders the lowest averages across the whole team, two of one race included, whatever their Team Rank", () => {
		// Medium's third has the team's best evaluation (24,089) and its lowest average.
		const list = places(statsFrom({ ...everyone, "medium 3": [41000, 8], "long 2": [43000, 8], "long 3": [42000, 6], "mile 1": [47000, 8], "sprint 2": [52000, 5], "dirt 1": [58000, 8] }))
		expect(named(list)).toEqual(["medium 3", "long 3", "long 2", "mile 1", "sprint 2"])
		expect(list).toHaveLength(AVERAGED_SHOWN)
		expect(list[1].stats).toMatchObject({ average: 42000, matches: 6 })
		// Dirt's Ace, today's biggest Team Rank gap, scores well enough and is not named.
	})

	it("judges a veteran by her average from 5 matches on, and by Team Rank under that", () => {
		const list = places(statsFrom({ ...everyone, "dirt 1": [30000, 4], "long 1": [31000, 5] }))
		expect(named(list)[0]).toBe("long 1")
		// Four matches at 30,000 are not read: her place is the Team Rank gap it was (3,105), after the averages.
		expect(list.at(-1)).toMatchObject({ race: { key: "dirt" }, index: 0, stats: null, gain: 3105 })
		expect(list).toHaveLength(AVERAGED_SHOWN + 1)
	})

	it("puts the places with no averages last, biggest gap first, one a race", () => {
		const gone = { ...races, mile: [races.mile[0], null, null], dirt: [races.dirt[0], races.dirt[1], null] }
		const list = places(statsFrom({ "sprint 1": [55000, 8], "sprint 2": [50000, 8], "mile 1": [57000, 8], "dirt 2": [59000, 8] }), gone)
		// Four averages, then the empty places (the level, 18,954), then Long's weakest. Dirt's Ace (3,105 under) is not Dirt's weakest place.
		expect(named(list)).toEqual(["sprint 2", "sprint 1", "mile 1", "dirt 2", "mile 2", "dirt 3", "long 1"])
		expect(list.slice(4).map((place) => !place.stats && place.gain)).toEqual([18954, 18954, 1671])
	})

	it("is the Team Rank gaps alone with no match stored", () => {
		const gaps = trainGaps({ rules: RULES, races, perRace: 3, book, veterans })
		expect(places(null)).toEqual(gaps)
		expect(places(statsFrom({}))).toEqual(gaps)
	})

	it("lists the skills that fire in under half her matches, the least fired first", () => {
		const fire = (name: string, fired: number, of: number) => ({ skill: { name }, fired, of }) as SkillFire
		const fires = [fire("Always", 8, 8), fire("Half", 4, 8), fire("Three", 3, 8), fire("Two", 2, 8), fire("New to her", 0, 4)]
		// 4 of 8 is half, and 0 of 4 is under the 5-match floor.
		expect(failingSkills(fires).map((row) => row.skill.name)).toEqual(["Two", "Three"])
		expect(failingSkills(undefined)).toEqual([])
	})

	it("lists her own unique above them when it fails too, and not when it fires", () => {
		const fire = (name: string, rarity: number, fired: number) => ({ skill: { name, rarity }, fired, of: 8 }) as SkillFire
		const others = [fire("White", 1, 0), fire("Gold", 2, 2)]
		expect(failingSkills([...others, fire("Unique", 5, 3)]).map((row) => row.skill.name)).toEqual(["Unique", "White", "Gold"])
		expect(failingSkills([...others, fire("Unique", 5, 7)]).map((row) => row.skill.name)).toEqual(["White", "Gold"])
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
