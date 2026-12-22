import { describe, expect, it } from "vitest"
import type { TrialsRaceKey, TrialsRaces } from "../types/teamTrials"
import { TRIALS_RACES } from "../utils/teamTrialsRating"
import { pictureFigures, placeKey } from "../utils/teamTrialsShare"
import { statsKey, type RunnerStats } from "../utils/teamTrialsStats"
import { runnerKey } from "../utils/trainedUmaKeys"
import { ownerLineup } from "./fixtures/teamTrialsFixture"

/**
 * The share picture's figures (utils/teamTrialsShare.ts).
 * The owner's team from the fixture: veteran N is uma N and has game id N, so
 * her stats key is `statsKey(runnerKey(N, N), race)`.
 */

const { races, book } = ownerLineup()

/** Her figures in one race: only `average` and `matches` are read. */
const stat = (importKey: number, race: TrialsRaceKey, average: number, matches: number): RunnerStats => ({
	key: runnerKey(importKey, importKey), importKey, race, matches, average, median: average, p25: null, p75: null, best: average, lowest: average, averagePlace: 2, topOfThree: 0, lastPlayed: "2026-12-18T10:00:00Z",
})

/** Every runner of `lineup` with figures: her average is 50,000 plus her place in the board's order, over `matches`. */
function statsFor(lineup: TrialsRaces, matches: (key: number) => number = () => 11) {
	const stats = new Map<string, RunnerStats>()
	let n = 0
	for (const race of TRIALS_RACES) {
		for (const slot of lineup[race.key]) {
			if (!slot?.trained_uma) continue
			const key = slot.trained_uma
			stats.set(statsKey(runnerKey(key, key), race.key), stat(key, race.key, 50000 + n * 1000, matches(key)))
			n += 1
		}
	}
	return stats
}

describe("pictureFigures", () => {
	it("adds up a full lineup the way the board does: each race, then the five races, with the one match count", () => {
		const figures = pictureFigures({ races, perRace: 3, goal: false, book, stats: statsFor(races) })
		expect(figures?.runners.size).toBe(15)
		expect(figures?.runners.get(placeKey("sprint", 0))).toEqual({ average: 50000, matches: 11 })
		// Sprint is the first three: 50,000 + 51,000 + 52,000. Dirt the last: 62,000 + 63,000 + 64,000.
		expect(figures?.races.sprint).toBe(153000)
		expect(figures?.races.dirt).toBe(189000)
		// Fifteen runners, 50,000 to 64,000: 15 x 57,000.
		expect(figures?.team).toBe(855000)
		expect(figures?.matches).toBe(11)
	})

	it("names the count most runners share when they differ, and keeps the odd one's own", () => {
		const figures = pictureFigures({ races, perRace: 3, goal: false, book, stats: statsFor(races, (key) => (key === 15 ? 4 : 11)) })
		expect(figures?.matches).toBe(11)
		expect(figures?.runners.get(placeKey("dirt", 2))?.matches).toBe(4)
		// The totals still stand: every runner has an average.
		expect(figures?.team).toBe(855000)
	})

	it("gives a tie for the most common count to the larger count", () => {
		// Seven over 4 (met first), seven over 11, one over 2.
		const figures = pictureFigures({ races, perRace: 3, goal: false, book, stats: statsFor(races, (key) => (key <= 7 ? 4 : key <= 14 ? 11 : 2)) })
		expect(figures?.matches).toBe(11)
	})

	it("on the Goal, leaves a planned runner and a Stronger one without figures, and their races and the team without totals", () => {
		const [ace, second] = races.mile
		const [sprintAce, ...sprintRest] = races.sprint
		if (!ace || !second || !sprintAce) throw new Error("the fixture's lineup is full")
		const goal: TrialsRaces = {
			...races,
			// Mile's third is an uma not trained yet; Sprint's Ace is the same veteran trained again.
			mile: [ace, second, { ...second, uma: 99, trained_uma: null }],
			sprint: [{ ...sprintAce, retrain: true, target_score: 21000 }, ...sprintRest],
		}
		const stats = statsFor(races)
		const figures = pictureFigures({ races: goal, perRace: 3, goal: true, book, stats })
		expect(figures?.runners.has(placeKey("mile", 2))).toBe(false)
		expect(figures?.runners.has(placeKey("sprint", 0))).toBe(false)
		expect(figures?.runners.has(placeKey("sprint", 1))).toBe(true)
		expect(figures?.races.mile).toBeUndefined()
		expect(figures?.races.sprint).toBeUndefined()
		expect(figures?.races.medium).toBe(56000 + 57000 + 58000)
		expect(figures?.team).toBeNull()
		expect(figures?.matches).toBe(11)

		// The same Stronger slot on the Current lineup is her veteran today: her matches are hers.
		const current = pictureFigures({ races: { ...races, sprint: goal.sprint }, perRace: 3, goal: false, book, stats })
		expect(current?.runners.get(placeKey("sprint", 0))?.average).toBe(50000)
	})

	it("adds up only the places the class runs, and a race with an empty place counts the rest", () => {
		const partBuilt: TrialsRaces = { ...races, long: [races.long[0], null, races.long[2]] }
		const figures = pictureFigures({ races: partBuilt, perRace: 3, goal: false, book, stats: statsFor(races) })
		// Long's runners are the 10th and 12th on the board: 59,000 + 61,000.
		expect(figures?.races.long).toBe(120000)

		// Two a race: the third places are not counted.
		const two = pictureFigures({ races, perRace: 2, goal: false, book, stats: statsFor(races) })
		expect(two?.runners.size).toBe(10)
		expect(two?.races.sprint).toBe(101000)
	})

	it("is null when no runner has a match", () => {
		expect(pictureFigures({ races, perRace: 3, goal: false, book, stats: new Map() })).toBeNull()
	})
})
