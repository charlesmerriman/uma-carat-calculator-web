import { describe, expect, it } from "vitest"
import { ALL_A, RULES, makeBook, makeUma, makeVeteran, ownerLineup } from "./fixtures/teamTrialsFixture"
import {
	allStronger, emptyRaces, goalChange, goalMode, goalSummary, makeActive, makeSame, makeStronger, newSlot, placeRunner, sameRaces,
	setTargets, slotRating, slotSubject, strongerStart, teamRating, whereOnTeam,
} from "../utils/teamTrialsLineup"
import { heldBy, newPlan, planSlot, plansByKey } from "../utils/teamTrialsPlans"
import { trialsRace } from "../utils/teamTrialsRating"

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

/**
 * "Make active" (plan-3 item 8): a plan the player has trained, swapped for
 * the veteran she became in one edit: her place on the Current lineup, and
 * the Goal only where it held her.
 */
describe("a trained plan made active", () => {
	// Umas 5 and 6 are two outfits of one character; 7 and 8 stand alone.
	const pool = [makeUma(5, { character_id: 2005 }), makeUma(6, { character_id: 2005 }), makeUma(7), makeUma(8)]
	const vets = [
		makeVeteran(51, 5, { rank_score: 16000 }),
		// The veteran she became: the one "Make active" links.
		makeVeteran(52, 5, { rank_score: 21000 }),
		makeVeteran(57, 7, { rank_score: 17000 }),
		makeVeteran(58, 8, { rank_score: 15000 }),
		makeVeteran(56, 6, { rank_score: 14000 }),
	]
	const plans = [newPlan([], { key: "p5", race: "mile", uma: 5, style: "late", target_score: 22000 })]
	const lib = { ...makeBook(pool, vets), plansByKey: plansByKey(plans) }
	const first = { race: "mile" as const, index: 0 }
	const born = { id: 52, uma: 5 }

	it("links her on the Current lineup, where a plan counted nothing, and makes the Goal the same", () => {
		// The Current place runs her plan (counts nothing); the Goal reads it too.
		const now = { ...emptyRaces(), mile: [planSlot(plans[0]), newSlot(7, "pace", 57), null] }
		const goal = { ...emptyRaces(), mile: [planSlot(plans[0]), newSlot(8, "front", 58), null] }
		const mile = trialsRace("mile")
		expect(slotRating(RULES, now.mile[0], mile, lib)).toBe(0)
		const out = makeActive(now, goal, "current", first, born, lib)
		expect(out.current.mile[0]).toEqual({ uma: 5, style: "late", trained_uma: 52, target_score: null, retrain: false, planned_runner: null })
		expect(slotSubject(out.current.mile[0]!, lib).kind).toBe("veteran")
		expect(slotRating(RULES, out.current.mile[0], mile, lib)).toBe(21000)
		expect(goalMode(out.goal.mile[0], out.current.mile[0])).toBe("same")
		// The rest of both lineups is as it was.
		expect(out.current.mile[1]).toBe(now.mile[1])
		expect(out.goal.mile[1]).toBe(goal.mile[1])
	})

	it("swaps a Goal's stronger runner and her old veteran on the Current lineup for the new one", () => {
		const now = { ...emptyRaces(), mile: [newSlot(5, "pace", 51), null, null] }
		// Her retrain, with a plan for the new deck.
		const goal = { ...emptyRaces(), mile: [{ ...newSlot(5, "pace", 51), retrain: true, planned_runner: "p5" }, null, null] }
		const out = makeActive(now, goal, "goal", first, born, lib)
		expect(out.current.mile[0]).toMatchObject({ uma: 5, trained_uma: 52, retrain: false, planned_runner: null })
		expect(out.goal.mile[0]).toEqual(out.current.mile[0])
		expect(goalMode(out.goal.mile[0], out.current.mile[0])).toBe("same")
		expect(slotSubject(out.goal.mile[0]!, lib).kind).toBe("veteran")
	})

	it("leaves her plan on the list: no slot holds it, so it is on the race's bench", () => {
		const now = { ...emptyRaces(), mile: [planSlot(plans[0]), null, null] }
		const out = makeActive(now, now, "current", first, born, lib)
		expect(heldBy(out.current, "p5")).toBeNull()
		expect(heldBy(out.goal, "p5")).toBeNull()
		// The list itself is the caller's: nothing here takes a plan off it.
		expect(lib.plansByKey.get("p5")).toBe(plans[0])
	})

	it("writes nothing to an empty Goal, which reads as the Current lineup, from either lineup's page", () => {
		const now = { ...emptyRaces(), mile: [planSlot(plans[0]), null, null] }
		const goal = emptyRaces()
		for (const from of ["current", "goal"] as const) {
			const out = makeActive(now, goal, from, first, born, lib)
			expect(out.goal).toBe(goal)
			expect(out.current.mile[0]).toMatchObject({ trained_uma: 52 })
		}
	})

	it("moves her if her character runs elsewhere, and the two trade; the Goal changes only where it held her plan", () => {
		// Pressed on the Goal's plan. Another outfit of her character runs in Long on the Current lineup.
		const now = { ...emptyRaces(), mile: [newSlot(7, "pace", 57), null, null], long: [newSlot(6, "end", 56), null, null] }
		const goal = { ...emptyRaces(), mile: [planSlot(plans[0]), null, null], long: [newSlot(8, "end", 58), null, null] }
		const out = makeActive(now, goal, "goal", first, born, lib)
		expect(out.current.mile[0]).toMatchObject({ uma: 5, trained_uma: 52 })
		// Whoever stood in Mile takes her old place in Long, so one character is on the team once.
		expect(out.current.long[0]).toMatchObject({ uma: 7, trained_uma: 57 })
		expect(whereOnTeam(out.current, 6, lib)).toEqual(first)
		expect(out.goal.mile[0]).toEqual(out.current.mile[0])
		expect(out.goal.long[0]).toBe(goal.long[0])
	})

	it("leaves the Goal untouched when it holds an unrelated runner in her place", () => {
		// Pressed on the Current lineup's plan; the Goal planned someone else there and holds her nowhere.
		const now = { ...emptyRaces(), mile: [planSlot(plans[0]), null, null] }
		const goal = { ...emptyRaces(), mile: [newSlot(8, "front", 58), null, null] }
		const out = makeActive(now, goal, "current", first, born, lib)
		expect(out.current.mile[0]).toMatchObject({ uma: 5, trained_uma: 52 })
		// The same object, so the planner does not write it.
		expect(out.goal).toBe(goal)
	})

	it("changes the Goal where it runs the same plan, even in another place of the race", () => {
		const now = { ...emptyRaces(), mile: [planSlot(plans[0]), null, null] }
		const goal = { ...emptyRaces(), mile: [newSlot(8, "front", 58), null, { ...planSlot(plans[0]), style: "end" as const }] }
		const out = makeActive(now, goal, "current", first, born, lib)
		// Her veteran as she is, on the strategy the Goal gave her there.
		expect(out.goal.mile[2]).toEqual({ uma: 5, style: "end", trained_uma: 52, target_score: null, retrain: false, planned_runner: null })
		expect(out.goal.mile[0]).toBe(goal.mile[0])
	})

	it("matches a bare plan (no record) on the Goal by her outfit, and never another outfit of her character", () => {
		const bare = { ...newSlot(5, "late"), target_score: 20000 }
		const now = { ...emptyRaces(), mile: [bare, null, null] }
		const copied = makeActive(now, { ...emptyRaces(), mile: [{ ...bare }, null, null] }, "current", first, born, lib)
		expect(goalMode(copied.goal.mile[0], copied.current.mile[0])).toBe("same")
		const other = { ...emptyRaces(), mile: [{ ...newSlot(6, "late"), target_score: 20000 }, null, null] }
		expect(makeActive(now, other, "current", first, born, lib).goal).toBe(other)
	})

	it("never mutates either lineup it was given", () => {
		const now = { ...emptyRaces(), mile: [planSlot(plans[0]), null, null] }
		const goal = { ...emptyRaces(), mile: [planSlot(plans[0]), null, null] }
		const before = JSON.stringify({ now, goal })
		makeActive(now, goal, "current", first, born, lib)
		makeActive(now, goal, "goal", first, born, lib)
		expect(JSON.stringify({ now, goal })).toBe(before)
	})
})
