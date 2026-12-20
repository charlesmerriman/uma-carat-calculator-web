import { describe, expect, it } from "vitest"
import type { TrialsRaceKey, TrialsRaces, TrialsWeek } from "../types/teamTrials"
import { TRIALS_RACES } from "../utils/teamTrialsRating"
import { lastWeekEnd, pictureFigures, placeKey } from "../utils/teamTrialsShare"
import { statsKey, type RunnerStats } from "../utils/teamTrialsStats"
import { ownerLineup } from "./fixtures/teamTrialsFixture"

/**
 * The share picture's figures and its end-of-week banner (utils/teamTrialsShare.ts).
 * The owner's team from the fixture: veteran N is uma N and has game id N, so
 * her stats key is `statsKey(N, race)`.
 */

const { races, book } = ownerLineup()

/** Her figures in one race: only `average` and `matches` are read. */
const stat = (importKey: number, race: TrialsRaceKey, average: number, matches: number): RunnerStats => ({
	importKey, race, matches, average, median: average, p25: null, p75: null, best: average, lowest: average, averagePlace: 2, topOfThree: 0, lastPlayed: "2026-12-18T10:00:00Z",
})

/** Every runner of `lineup` with figures: her average is 50,000 plus her place in the board's order, over `matches`. */
function statsFor(lineup: TrialsRaces, matches: (key: number) => number = () => 11) {
	const stats = new Map<string, RunnerStats>()
	let n = 0
	for (const race of TRIALS_RACES) {
		for (const slot of lineup[race.key]) {
			if (!slot?.trained_uma) continue
			const key = slot.trained_uma
			stats.set(statsKey(key, race.key), stat(key, race.key, 50000 + n * 1000, matches(key)))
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

describe("lastWeekEnd", () => {
	// Sat 2026-12-19: this week opened Mon 2026-12-14, so last week is "2026-12-07".
	const NOW = new Date("2026-12-19T18:00:00Z")
	const week = (week_start: string, class_name: string, ended: TrialsWeek["ended"]): TrialsWeek => ({
		week_start, class_name, ended, best_score: 1_000_000, races_won: 4, matches: 9, top_uma: null, top_score: null, updated_at: "",
	})

	it("works the module's example: Class 5 moved up is a promotion on a Class 6 picture, and nothing on a Class 5 one", () => {
		const weeks = [week("2026-12-07", "Class 5", "up")]
		expect(lastWeekEnd(weeks, "Class 6", NOW)).toBe("up")
		expect(lastWeekEnd(weeks, "Class 5", NOW)).toBeNull()
	})

	it("reads a stay and a move down against the class shown, the calculator's Class 5.5 being the game's Class 5", () => {
		expect(lastWeekEnd([week("2026-12-07", "Class 6", "stayed")], "Class 6", NOW)).toBe("stayed")
		expect(lastWeekEnd([week("2026-12-07", "Class 6", "down")], "Class 5.5", NOW)).toBe("down")
	})

	it("shows nothing for an older week, an unlogged ending, this week's row or no class", () => {
		expect(lastWeekEnd([week("2026-11-30", "Class 6", "stayed")], "Class 6", NOW)).toBeNull()
		expect(lastWeekEnd([week("2026-12-07", "Class 6", "")], "Class 6", NOW)).toBeNull()
		expect(lastWeekEnd([week("2026-12-14", "Class 6", "stayed")], "Class 6", NOW)).toBeNull()
		expect(lastWeekEnd([week("2026-12-07", "Class 6", "stayed")], null, NOW)).toBeNull()
	})

	it("turns the week at Monday 15:00 UTC: a minute before, last week is the one before", () => {
		const weeks = [week("2026-11-30", "Class 6", "stayed")]
		expect(lastWeekEnd(weeks, "Class 6", new Date("2026-12-14T14:59:00Z"))).toBe("stayed")
		expect(lastWeekEnd(weeks, "Class 6", new Date("2026-12-14T15:00:00Z"))).toBeNull()
	})
})
