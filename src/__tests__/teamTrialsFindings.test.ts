import { describe, expect, it } from "vitest"
import { ALL_A, BLANK, RULES, makeBook, makeUma, makeVeteran, ownerLineup } from "./fixtures/teamTrialsFixture"
import type { CatalogueSkill } from "../types/pvpTeam"
import type { StoredMatch, StoredRunner, TrialsRaceKey, TrialsRaces } from "../types/teamTrials"
import { aceNote, facts, findings, type FindingsInput } from "../utils/teamTrialsFindings"
import { PERCENTILE_FLOOR } from "../utils/teamTrialsStats"
import { emptyRaces, newSlot } from "../utils/teamTrialsLineup"
import { newPlan, plansByKey } from "../utils/teamTrialsPlans"
import type { SkillGates } from "../utils/teamTrialsOffer"

/**
 * The Score check's lines (utils/teamTrialsFindings.ts): what each kind says,
 * its figures, and the rule the rework of 2026-12-12 turned on: the page
 * names no replacement for anyone.
 */

const SKILLS = new Map<number, CatalogueSkill>([
	[1, { id: 1, name: "Up-Tempo", description: "", image: null, rarity: 2, tier: 1, group_id: null, cost: null }],
	[2, { id: 2, name: "Corner Adept ○", description: "", image: null, rarity: 1, tier: 1, group_id: null, cost: null }],
])

const umas = [makeUma(1, { name: "Oguri Cap" }), makeUma(2, { name: "Tamamo Cross" }), makeUma(3, { name: "Gold Ship" }), makeUma(4, { name: "Inari One" })]

const input = (races: TrialsRaces, extra: Partial<FindingsInput> = {}): FindingsInput => ({
	rules: RULES, races, perRace: 3, book: makeBook(umas, []), skillsById: SKILLS, ...extra,
})

describe("Team Rank lines", () => {
	it("says what a letter under A costs, on the owner's real Dirt Ace", () => {
		const { races, book } = ownerLineup()
		// (The fixture runs everyone on one strategy, so the strategy notes are set aside here.)
		const lines = findings({ rules: RULES, races, perRace: 3, book, skillsById: SKILLS }).filter((line) => line.kind === "rank")
		// The whole team has one letter under A: Oguri Cap's Dirt B.
		expect(lines).toHaveLength(1)
		expect(lines[0]).toMatchObject({
			kind: "rank", title: "Uma 13 is Dirt B", text: "15,849 of her 17,611 counts toward Team Rank here.",
			amount: "-1,762", sub: "Team Rank", place: { race: "dirt", index: 0 }, action: "Open the slot",
		})
	})

	it("lists an empty slot, a plan, a missing evaluation and a blank letter", () => {
		const book = makeBook(umas, [
			makeVeteran(11, 1, { rank_score: null }),
			makeVeteran(12, 2, { rank_score: 10000, apt: { ...BLANK, turf: 7, end: 7 } }),
		])
		const races = { ...emptyRaces(), long: [newSlot(1, "pace", 11), newSlot(2, "end", 12), newSlot(3, "late")] }
		const lines = facts(input(races, { book, perRace: 3 })).filter((line) => line.race.key === "long")
		expect(lines.map((line) => line.title)).toEqual(["Oguri Cap has no evaluation", "Tamamo Cross has a blank letter", "Gold Ship is planned"])
		expect(lines[1]).toMatchObject({ amount: "10,000", sub: "at most" })
		const empty = facts(input(races, { book })).filter((line) => line.race.key === "sprint")
		expect(empty.map((line) => line.title)).toEqual(["Sprint, slot 1 is empty", "Sprint, slot 2 is empty", "Sprint, slot 3 is empty"])
		expect(empty[0].action).toBe("Add an uma")
	})

	it("reads a Stronger runner's evaluation today at her veteran's letters, not the ones her new career starts with", () => {
		// Her plan's parents start her at Turf C (a 15,000 target on the Goal); her 14,000 today was earned at Turf A.
		const plan = { ...newPlan([], { key: "p-retrain", race: "mile", uma: 1, style: "pace", target_score: 15000 }), parents: [{ position: 1 as const, uma: 2, trained_uma: null }] }
		const book = {
			...makeBook(umas, [makeVeteran(11, 1, { rank_score: 14000 })]),
			plansByKey: plansByKey([plan]),
			lettersByPlan: new Map([["p-retrain", { ...ALL_A, turf: 5 }]]),
		}
		const races = { ...emptyRaces(), mile: [{ ...newSlot(1, "pace", 11), retrain: true, planned_runner: "p-retrain" }, null, null] }
		expect(facts(input(races, { book })).filter((line) => line.race.key === "mile" && line.place?.index === 0)).toEqual([])
	})

	it("looks only at the rows the class fields", () => {
		const lines = facts(input(emptyRaces(), { perRace: 1 }))
		expect(lines).toHaveLength(5)
	})
})

describe("worth knowing", () => {
	const book = makeBook(umas, [makeVeteran(12, 2), makeVeteran(13, 3), makeVeteran(14, 4), makeVeteran(11, 1)])
	const races = { ...emptyRaces(), long: [newSlot(1, "front", 11), newSlot(2, "end", 12), newSlot(3, "end", 13)] }

	it("states two on one strategy as a fact with its size and no button", () => {
		const shared = facts(input(races, { book })).find((line) => line.kind === "note")
		expect(shared).toMatchObject({ title: "Tamamo Cross and Gold Ship both run End", amount: "2,000", sub: "a race at most" })
		expect(shared?.place).toBeUndefined()
		expect(shared?.action).toBeUndefined()
		expect(shared?.who).toEqual([2, 3])
	})

	const match = { playedText: "2026/12/11", races: [{ race: "long" as const, runners: [{ veteran: 11, base: 15100 }, { veteran: 12, base: 22100 }, { veteran: 13, base: 18000 }] }] }

	it("notes the team-mate who outscored her race's Ace in the last match", () => {
		const note = aceNote(input(races, { book, lastMatch: match }))
		expect(note).toMatchObject({
			kind: "note", title: "Tamamo Cross outscored your Long Ace", amount: "+700", sub: "in that match", place: { race: "long", index: 1 },
		})
		expect(note?.text).toBe("Match of 2026/12/11: 22,100 to Oguri Cap's 15,100, before bonuses. The Ace's points count 10% more.")
	})

	it("is silent without a match, and once that race's lineup has changed", () => {
		expect(aceNote(input(races, { book }))).toBeNull()
		const changed = { ...races, long: [newSlot(1, "front", 11), newSlot(4, "end", 14), newSlot(3, "end", 13)] }
		expect(aceNote(input(changed, { book, lastMatch: match }))).toBeNull()
	})
})

describe("the Ace note over many stored matches", () => {
	// Veterans 11 to 14 carry their own id as the game's id (`import_key`), as in the fixture.
	const book = makeBook(umas, [makeVeteran(11, 1), makeVeteran(12, 2), makeVeteran(13, 3), makeVeteran(14, 4)])
	const races = { ...emptyRaces(), long: [newSlot(1, "front", 11), newSlot(2, "end", 12), newSlot(3, "end", 13)] }
	// The last match read: Tamamo Cross 22,100 to the Ace's 15,100.
	const lastMatch = { playedText: "2026/12/11", races: [{ race: "long" as const, runners: [{ veteran: 11, base: 15100 }, { veteran: 12, base: 22100 }, { veteran: 13, base: 18000 }] }] }

	let nextId = 1
	const runner = (race: TrialsRaceKey, position: number, importKey: number, base: number, score = base): StoredRunner => ({
		// Veteran 11 is uma 1, and so on.
		race, position, card: importKey - 10, uma: null, trained_uma: null, import_key: importKey, style: "end", place: position, score, base,
	})
	/** One stored match per entry: the Long runners' points before bonuses, Ace first. */
	const stored = (bases: Array<[number, number, number]>): StoredMatch[] =>
		bases.map(([ace, second, third], at) => ({
			id: nextId++, played_at: `2026-12-${10 + at}T10:00:00Z`, week_start: "2026-12-07", score: 0, victory: 0, races_won: 0, won_races: [],
			support: 0, class_name: "Class 6", runners: [runner("long", 1, 11, ace), runner("long", 2, 12, second), runner("long", 3, 13, third)],
		}))
	// The header comment's worked example: the Ace averages 15,400, Tamamo Cross 21,700.
	const five: Array<[number, number, number]> = [[15000, 22000, 14000], [16000, 21000, 15000], [15500, 20500, 14500], [14500, 23000, 13000], [16000, 22000, 15000]]

	it("argues from the averages once both have run the race together PERCENTILE_FLOOR times", () => {
		expect(PERCENTILE_FLOOR).toBe(5)
		const note = aceNote(input(races, { book, stored: stored(five) }))
		expect(note).toMatchObject({
			kind: "note", title: "Tamamo Cross outscored your Long Ace", amount: "+630", sub: "per match", place: { race: "long", index: 1 }, who: [2, 1],
		})
		expect(note?.text).toBe("5 match average: 21,700 to Oguri Cap's 15,400, before bonuses.")
	})

	it("keeps to the last match under the floor", () => {
		const note = aceNote(input(races, { book, lastMatch, stored: stored(five.slice(0, 4)) }))
		expect(note).toMatchObject({ amount: "+700", sub: "in that match" })
		expect(note?.text).toBe("Match of 2026/12/11: 22,100 to Oguri Cap's 15,100, before bonuses. The Ace's points count 10% more.")
		// Under the floor with no match read on this device, there is nothing to argue from.
		expect(aceNote(input(races, { book, stored: stored(five.slice(0, 4)) }))).toBeNull()
	})

	it("says nothing when the averages put the Ace ahead, whatever the last match said", () => {
		const aceAhead: Array<[number, number, number]> = five.map(([ace, second, third]) => [second, ace, third])
		expect(aceNote(input(races, { book, lastMatch, stored: stored(aceAhead) }))).toBeNull()
		expect(findings(input(races, { book, lastMatch, stored: stored(aceAhead) })).some((line) => line.title.includes("outscored"))).toBe(false)
	})

	it("compares points before bonuses: the Ace's 10% does not hide a team-mate ahead of her", () => {
		// The Ace shows more points as the game counts them, but fewer before bonuses.
		const matches = stored(five).map((match) => ({ ...match, runners: match.runners.map((each) => (each.position === 1 ? { ...each, score: 30000 } : each)) }))
		expect(aceNote(input(races, { book, stored: matches }))).toMatchObject({ amount: "+630", sub: "per match" })
	})

	it("counts only the matches where both ran the race", () => {
		// A sixth match Tamamo Cross sat out, and a seventh where she ran the Mile: neither moves the averages.
		const extra = stored([[30000, 0, 14000], [30000, 0, 14000]])
		extra[0].runners = extra[0].runners.filter((each) => each.import_key !== 12)
		extra[1].runners = extra[1].runners.map((each) => (each.import_key === 12 ? { ...each, race: "mile" as const } : each))
		expect(aceNote(input(races, { book, stored: [...stored(five), ...extra] }))?.text).toMatch(/^5 match average: 21,700 to Oguri Cap's 15,400/)
	})

	it("puts a note from the averages before a bigger gap in a single match", () => {
		// Dirt has only the last match read, with a 9,000 gap; Long's averages show 6,300.
		const withDirt = { ...races, dirt: [newSlot(4, "pace", 14), newSlot(3, "pace", 13), null] }
		const dirtMatch = { playedText: "2026/12/11", races: [{ race: "dirt" as const, runners: [{ veteran: 14, base: 10000 }, { veteran: 13, base: 19000 }] }] }
		const note = aceNote(input(withDirt, { book, lastMatch: dirtMatch, perRace: 3, stored: stored(five) }))
		expect(note).toMatchObject({ race: { key: "long" }, sub: "per match" })
	})

	it("waits while the stored matches load", () => {
		expect(aceNote(input(races, { book, lastMatch, stored: "loading" }))).toBeNull()
	})
})

describe("skills that cannot fire", () => {
	const book = makeBook(umas, [makeVeteran(11, 1, { skills: [{ skill: 1, level: 1 }, { skill: 2, level: 1 }] })])
	const races = { ...emptyRaces(), dirt: [newSlot(1, "pace", 11), null, null] }
	// Up-Tempo fires on Medium turf only.
	const gates: SkillGates = new Map([[1, { can: 0b1111 << 16, day: 0 }]])

	it("has no such line until the API sends the per-slot masks", () => {
		expect(facts(input(races, { book, perRace: 1 })).some((line) => line.kind === "skill")).toBe(false)
	})

	it("names the skill, why, and what is never on offer", () => {
		const line = findings(input(races, { book, perRace: 1, gates })).find((each) => each.kind === "skill")
		expect(line).toMatchObject({
			title: "Oguri Cap: 1 skill cannot fire in Dirt", text: "Up-Tempo (Medium, Turf only)", amount: "1,200", sub: "never on offer", count: 1,
		})
	})

	it("comes first, then Team Rank, then what is worth knowing", () => {
		const two = { ...races, dirt: [newSlot(1, "pace", 11), newSlot(2, "pace"), null] }
		// Each kind as it first appears: the other races' empty slots are Team Rank lines too.
		const kinds = [...new Set(findings(input(two, { book, perRace: 2, gates })).map((line) => line.kind))]
		expect(kinds).toEqual(["skill", "rank", "note"])
	})
})

describe("the findings name nobody", () => {
	// Every uma a line draws must already stand in the race the line is about.
	const namesOnlyTheRace = (races: TrialsRaces, lines: ReturnType<typeof findings>) => {
		for (const line of lines) {
			const inRace = new Set(races[line.race.key].flatMap((slot) => (slot ? [slot.uma] : [])))
			for (const uma of line.who) expect(inRace.has(uma)).toBe(true)
			if (line.place) expect(line.place.race).toBe(line.race.key)
		}
	}

	it("on the owner's real team", () => {
		const { races, book } = ownerLineup()
		namesOnlyTheRace(races, findings({ rules: RULES, races, perRace: 3, book, skillsById: SKILLS }))
	})

	it("on a weak lineup with a far stronger bench", () => {
		// The bench: Gold Ship and Inari One, both S on everything and far higher rated. Neither may appear.
		const strong = { ...ALL_A, turf: 8, long: 8, end: 8, pace: 8 }
		const book = makeBook(umas, [
			makeVeteran(11, 1, { rank_score: 9000, apt: { ...ALL_A, long: 3, pace: 4 } }),
			makeVeteran(13, 3, { rank_score: 30000, apt: strong }),
			makeVeteran(14, 4, { rank_score: 30000, apt: strong }),
		])
		const races = { ...emptyRaces(), long: [newSlot(1, "pace", 11), newSlot(2, "pace"), null] }
		const lines = findings(input(races, { book }))
		namesOnlyTheRace(races, lines)
		const text = lines.map((line) => `${line.title} ${line.text}`).join(" ")
		expect(text).not.toMatch(/Gold Ship|Inari One/)
		expect(lines.flatMap((line) => line.who)).not.toContain(3)
		expect(lines.flatMap((line) => line.who)).not.toContain(4)
	})
})
