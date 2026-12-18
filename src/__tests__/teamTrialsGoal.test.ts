import { describe, expect, it } from "vitest"
import { ALL_A, RULES, makeBook, makeUma, makeVeteran, ownerLineup } from "./fixtures/teamTrialsFixture"
import {
	allStronger, emptyRaces, goalChange, goalMode, goalSummary, makeSame, makeStronger, newSlot, placeRunner, sameRaces,
	setTargets, strongerStart, teamRating, whereOnTeam,
} from "../utils/teamTrialsLineup"

/**
 * The Goal lineup's edits (utils/teamTrialsLineup.ts, "The Goal lineup"):
 * a Goal slot is the same as now, the same uma stronger, or someone else.
 */

const umas = [makeUma(1), makeUma(2), makeUma(3), makeUma(4)]
const veterans = [
	makeVeteran(11, 1, { rank_score: 17611 }),
	makeVeteran(12, 2, { rank_score: 18000 }),
	// A hand entry with no evaluation.
	makeVeteran(13, 3, { rank_score: null, rank_grade: null, source: "manual" }),
]
const book = makeBook(umas, veterans)
const current = {
	...emptyRaces(),
	mile: [newSlot(1, "pace", 11), newSlot(2, "front", 12), newSlot(3, "late", 13)],
}
const ace = { race: "mile" as const, index: 0 }

describe("the same uma, stronger", () => {
	it("starts a target at the next round 500 at least 1,000 over her evaluation", () => {
		expect([strongerStart(17611), strongerStart(18000), strongerStart(18001), strongerStart(null)]).toEqual([19000, 19000, 19500, 1000])
		expect(strongerStart(99_900)).toBe(99_999)
	})

	it("keeps her veteran linked and counts the target on the Goal only", () => {
		const goal = makeStronger(current, ace, current, book)
		expect(goal.mile[0]).toMatchObject({ uma: 1, style: "pace", trained_uma: 11, target_score: 19000 })
		expect(goalMode(goal.mile[0], current.mile[0])).toBe("stronger")
		expect(teamRating(RULES, goal, 3, book, true) - teamRating(RULES, current, 3, book)).toBe(19000 - 17611)
		// Read as the Current lineup would, she still counts her own evaluation.
		expect(teamRating(RULES, goal, 3, book)).toBe(teamRating(RULES, current, 3, book))
	})

	it("does nothing where the Current place has no veteran", () => {
		const planned = { ...emptyRaces(), mile: [newSlot(4, "pace"), null, null] }
		expect(makeStronger(planned, ace, planned, book)).toBe(planned)
		expect(makeStronger(current, { race: "dirt", index: 0 }, current, book)).toBe(current)
	})

	it("moves her back when the Goal had her somewhere else, and the two trade", () => {
		// On the Goal, uma 1 was moved to Dirt and uma 4 planned in her place.
		const goal = placeRunner(placeRunner(current, { race: "dirt", index: 0 }, newSlot(1, "pace", 11), book), ace, newSlot(4, "pace"), book)
		const back = makeStronger(goal, ace, current, book)
		expect(back.mile[0]).toMatchObject({ uma: 1, target_score: 19000 })
		expect(back.dirt[0]).toMatchObject({ uma: 4 })
	})
})

describe("the three things a Goal slot can be", () => {
	it("reads same, stronger and someone else", () => {
		expect(goalMode(current.mile[0], current.mile[0])).toBe("same")
		expect(goalMode(null, null)).toBe("same")
		expect(goalMode(newSlot(4, "pace"), current.mile[0])).toBe("else")
		// Another veteran, even tagged stronger, is someone else, not her stronger self.
		expect(goalMode({ ...newSlot(2, "pace", 12), target_score: 20000, retrain: true }, current.mile[0])).toBe("else")
	})

	it("reads stronger from the tag, with or without a target", () => {
		const goal = makeStronger(current, ace, current, book)
		expect(goal.mile[0]).toMatchObject({ trained_uma: 11, retrain: true })
		// Clearing her target leaves her stronger (she counts her evaluation, teamTrialsLineup.test.ts).
		expect(goalMode(setTargets(goal, ace, { target_score: null }).mile[0], current.mile[0])).toBe("stronger")
		// Her own veteran with a target but no tag is not the same as now, and not stronger.
		expect(goalMode({ ...current.mile[0]!, target_score: 20000 }, current.mile[0])).toBe("else")
	})

	it("goes back to the same as now, and to empty where now is empty", () => {
		const goal = makeStronger(current, ace, current, book)
		// Switching stronger off turns the tag off and leaves her veteran linked.
		expect(makeSame(goal, ace, current, book).mile[0]).toMatchObject({ trained_uma: 11, retrain: false })
		expect(sameRaces(makeSame(goal, ace, current, book), current)).toBe(true)
		const extra = placeRunner(current, { race: "dirt", index: 1 }, newSlot(4, "end"), book)
		expect(makeSame(extra, { race: "dirt", index: 1 }, current, book).dirt[1]).toBeNull()
	})
})

describe("same team, all stronger", () => {
	it("starts every target at her evaluation, so the Goal equals the Current lineup", () => {
		const goal = allStronger(current, current, book)
		expect(goal.mile[0]).toMatchObject({ trained_uma: 11, target_score: 17611, retrain: true })
		expect(goal.mile[1]).toMatchObject({ trained_uma: 12, target_score: 18000, retrain: true })
		expect(teamRating(RULES, goal, 3, book, true)).toBe(teamRating(RULES, current, 3, book))
	})

	it("copies a runner with no evaluation as she is", () => {
		expect(allStronger(current, current, book).mile[2]).toEqual(current.mile[2])
	})

	it("keeps a plan the Goal holds, unless her character runs on the Current team", () => {
		const wish = placeRunner(current, { race: "long", index: 0 }, newSlot(4, "end"), book)
		expect(allStronger(wish, current, book).long[0]).toMatchObject({ uma: 4, trained_uma: null })
		// Uma 2 planned in Dirt on the Goal while she runs Mile today: the plan goes, so she is there once.
		const twice = { ...current, mile: [current.mile[0], null, current.mile[2]], dirt: [newSlot(2, "front"), null, null] }
		const goal = allStronger(twice, current, book)
		expect(goal.dirt[0]).toBeNull()
		expect(whereOnTeam(goal, 2, book)).toEqual({ race: "mile", index: 1 })
	})

	it("holds the owner's fifteen to the same Team Rank until a number is raised", () => {
		const { races, book: owners } = ownerLineup()
		const goal = allStronger(races, races, owners)
		expect(goalSummary(RULES, races, goal, 3, owners)).toEqual({ now: 284_204, then: 284_204, changed: 15, toTrain: 15 })
	})
})

describe("the Goal against the Current lineup", () => {
	it("counts the places that change and the veterans still to train", () => {
		let goal = makeStronger(current, ace, current, book, 19000)
		goal = placeRunner(goal, { race: "dirt", index: 0 }, { ...newSlot(4, "pace"), target_score: 15000 }, book)
		const summary = goalSummary(RULES, current, goal, 3, book)
		expect(summary.changed).toBe(2)
		expect(summary.toTrain).toBe(2)
		expect(summary.then - summary.now).toBe(19000 - 17611 + 15000)
	})

	it("says what one place changes", () => {
		let goal = makeStronger(current, ace, current, book, 19000)
		expect(goalChange(RULES, current, goal, ace, book)).toBe("+1,389")
		expect(goalChange(RULES, current, goal, { race: "mile", index: 1 }, book)).toBeNull()
		// A target under her evaluation, and one equal to it.
		goal = setTargets(goal, ace, { target_score: 17000 })
		expect(goalChange(RULES, current, goal, ace, book)).toBe("-611")
		goal = setTargets(goal, ace, { target_score: 17611 })
		expect(goalChange(RULES, current, goal, ace, book)).toBe("Changed")
	})

	it("counts a target at her letters today on the Goal", () => {
		const dirtB = makeBook(umas, [makeVeteran(11, 1, { rank_score: 17611, apt: { ...ALL_A, dirt: 6 } })])
		const now = { ...emptyRaces(), dirt: [newSlot(1, "pace", 11), null, null] }
		const place = { race: "dirt" as const, index: 0 }
		const goal = makeStronger(now, place, now, dirtB, 19000)
		// 15,849 today and 17,100 at the target, both at Dirt B (90%). There is no letter to aim for.
		expect(goalChange(RULES, now, goal, place, dirtB)).toBe("+1,251")
	})
})
