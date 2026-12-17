import { describe, expect, it } from "vitest"
import { ALL_A, BLANK, RULES, makeBook, makeUma, makeVeteran, ownerLineup } from "./fixtures/teamTrialsFixture"
import type { CatalogueSkill } from "../types/pvpTeam"
import type { TrialsRaces } from "../types/teamTrials"
import { aceNote, facts, findings, type FindingsInput } from "../utils/teamTrialsFindings"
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
		expect(empty[0].action).toBe("Add a veteran")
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
