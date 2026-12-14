import { describe, expect, it } from "vitest"
import { ALL_A, BLANK, OWNER_TEAM_RANK, RULES, ownerLineup } from "./fixtures/teamTrialsFixture"
import { teamRating } from "../utils/teamTrialsLineup"
import {
	TRIALS_RACES, bestStyle, rankOf, ratingIsCeiling, ratingOf, runnersPerRace, runnersText, slotRates, trialsRace,
} from "../utils/teamTrialsRating"

/**
 * Team Rank (utils/teamTrialsRating.ts), held to the game's own figure for the
 * owner's team and to each hand-entry state the plan names
 * (notes/team-trials-plan.md, "A veteran typed in by hand, and an empty
 * Collection").
 */

const dirt = trialsRace("dirt")
const medium = trialsRace("medium")

describe("the owner's team", () => {
	it("gives the game's Team Rank to the point", () => {
		const { races, book } = ownerLineup()
		expect(teamRating(RULES, races, 3, book)).toBe(OWNER_TEAM_RANK)
	})

	it("lands on SS3, 796 short of SS4", () => {
		const rank = rankOf(RULES, OWNER_TEAM_RANK)
		expect(rank.step?.name).toBe("SS3")
		expect(rank.next?.name).toBe("SS4")
		expect(rank.toNext).toBe(796)
		expect(rank.step?.group).toBe(8)
	})

	it("floors each runner, not the sum", () => {
		// 19,412 × 102% = 19,800.24 and 24,089 × 102% = 24,570.78. Rounding
		// the second gives 24,571, one more than the game counts.
		expect(ratingOf(RULES, 19412, { ...ALL_A, medium: 8 }, medium, "pace")).toBe(19800)
		expect(ratingOf(RULES, 24089, { ...ALL_A, pace: 8 }, medium, "pace")).toBe(24570)
	})
})

describe("ratingOf", () => {
	it("costs a tenth for a B on the surface", () => {
		// Oguri Cap on Dirt: 17,611 × 100% × 90% × 100% = 15,849.9.
		expect(ratingOf(RULES, 17611, { ...ALL_A, dirt: 6 }, dirt, "pace")).toBe(15849)
	})

	it("reads the Dirt race's distance as a Mile", () => {
		expect(dirt.distance).toBe("mile")
		expect(ratingOf(RULES, 10000, { ...ALL_A, mile: 1 }, dirt, "pace")).toBe(3000)
		expect(ratingOf(RULES, 10000, { ...ALL_A, medium: 1 }, dirt, "pace")).toBe(10000)
	})

	it("multiplies the three rates", () => {
		// Distance B 90%, surface C 70%, strategy B 95% of 20,000 = 11,970.
		expect(ratingOf(RULES, 20000, { ...ALL_A, medium: 6, turf: 5, late: 6 }, medium, "late")).toBe(11970)
	})

	it("goes easier on a strategy letter than on a distance or surface one", () => {
		const rates = slotRates(RULES, { ...ALL_A, medium: 1, turf: 1, end: 1 }, medium, "end")
		expect(rates).toEqual({ distance: 0.3, surface: 0.3, style: 0.7 })
	})

	it("counts nothing for a veteran with no score", () => {
		expect(ratingOf(RULES, null, ALL_A, medium, "pace")).toBe(0)
	})

	it("leaves a blank letter's rate out, and says the figure is a ceiling", () => {
		const apt = { ...ALL_A, medium: null, turf: 6 }
		expect(ratingOf(RULES, 10000, apt, medium, "pace")).toBe(9000)
		expect(ratingIsCeiling(apt, medium, "pace")).toBe(true)
		expect(ratingIsCeiling(ALL_A, medium, "pace")).toBe(false)
	})

	it("is exact where floats are not", () => {
		// 3 × 0.7 is 2.0999999999999996 in floating point; the game's 2.1 floors to 2 either way,
		// but 10 × 0.7 × 1.0 × 1.0 must be 7, never 6.
		expect(ratingOf(RULES, 10, { ...ALL_A, pace: 1 }, medium, "pace")).toBe(7)
	})
})

describe("bestStyle", () => {
	it("keeps the strategy she was trained on when it is as good as her best", () => {
		expect(bestStyle({ ...ALL_A }, 3)).toBe("late")
	})

	it("leaves a trained strategy that is worse than her best letter", () => {
		expect(bestStyle({ ...ALL_A, end: 8, late: 5 }, 3)).toBe("end")
	})

	it("starts a hand entry on her best letter, Front first on a tie", () => {
		expect(bestStyle({ ...ALL_A, front: 5, pace: 7, late: 7, end: 3 }, null)).toBe("pace")
		expect(bestStyle(ALL_A, null)).toBe("front")
	})

	it("falls back to her uma's own letters when all four are blank", () => {
		expect(bestStyle(BLANK, null, { ...ALL_A, late: 8 })).toBe("late")
	})
})

describe("rankOf", () => {
	it("has no step under the first one, and none after the last", () => {
		expect(rankOf(RULES, 0).step).toBeNull()
		expect(rankOf(RULES, 0).next?.name).toBe("F")
		const top = rankOf(RULES, 700_000)
		expect(top.step?.name).toBe("UD9")
		expect(top.next).toBeNull()
		expect(top.toNext).toBe(0)
	})

	it("starts a step on its first point", () => {
		expect(rankOf(RULES, 285_000).step?.name).toBe("SS4")
		expect(rankOf(RULES, 284_999).step?.name).toBe("SS3")
	})
})

describe("runnersPerRace", () => {
	it("reads the class number out of the account's class name", () => {
		expect(runnersPerRace(RULES, "Class 1")).toBe(1)
		expect(runnersPerRace(RULES, "Class 2")).toBe(2)
		expect(runnersPerRace(RULES, "Class 3")).toBe(3)
		expect(runnersPerRace(RULES, "Class 5.5")).toBe(3)
		expect(runnersPerRace(RULES, "Class 6")).toBe(3)
	})

	it("gives three for a guest and for a name it cannot read", () => {
		expect(runnersPerRace(RULES, null)).toBe(3)
		expect(runnersPerRace(RULES, "Open League")).toBe(3)
		expect(runnersPerRace(RULES, "Class 9")).toBe(3)
	})

	it("words the count for the bar", () => {
		expect(runnersText(1)).toBe("one runner a race")
		expect(runnersText(3)).toBe("three runners a race")
	})
})

it("has the five races in the game's order", () => {
	expect(TRIALS_RACES.map((race) => race.key)).toEqual(["sprint", "mile", "medium", "long", "dirt"])
})
