import { describe, expect, it } from "vitest"
import type { StoredMatch, StoredRunner, TrialsRaceKey } from "../types/teamTrials"
import { runnerStats, statsKey } from "../utils/teamTrialsStats"

/**
 * A runner's figures over many stored matches (utils/teamTrialsStats.ts),
 * on hand-made matches: only the fields the figures read are real.
 */

let nextId = 1

/** One runner; `base` defaults to her score (no bonuses). */
const runner = (race: TrialsRaceKey, position: number, importKey: number | null, score: number, extra: Partial<StoredRunner> = {}): StoredRunner => ({
	race, position, card: 100000 + position, uma: null, trained_uma: null, import_key: importKey, style: "pace", place: position, score, base: score, ...extra,
})

const match = (playedAt: string, runners: StoredRunner[]): StoredMatch => ({
	id: nextId++, played_at: playedAt, week_start: "2026-12-07", score: 0, victory: 0, races_won: 0, won_races: [], support: 0, class_name: "Class 6", runners,
})

describe("runnerStats", () => {
	it("works the module's example: four Mile matches, average 49,750, median 49,000", () => {
		const scores = [40000, 52000, 46000, 61000]
		const places = [3, 1, 2, 1]
		const matches = scores.map((score, at) => match(`2026-12-1${at}T10:00:00Z`, [runner("mile", 1, 7001, score, { place: places[at] })]))
		const stats = runnerStats(matches).get(statsKey(7001, "mile"))
		expect(stats).toEqual({
			importKey: 7001,
			race: "mile",
			matches: 4,
			average: 49750,
			median: 49000,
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
		const stats = runnerStats(matches).get(statsKey(7002, "long"))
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
		expect(stats.get(statsKey(1, "sprint"))?.topOfThree).toBe(1)
		expect(stats.get(statsKey(2, "sprint"))?.topOfThree).toBe(1)
		expect(stats.get(statsKey(3, "sprint"))?.topOfThree).toBe(0)
	})

	it("keeps a veteran's figures by the game's id across a re-import", () => {
		// Before and after a re-import her Collection row changed (trained_uma 5, then 9); the game's id did not.
		const matches = [
			match("2026-12-10T10:00:00Z", [runner("dirt", 1, 7003, 40000, { trained_uma: 5 })]),
			match("2026-12-11T10:00:00Z", [runner("dirt", 1, 7003, 50000, { trained_uma: 9 })]),
		]
		const stats = runnerStats(matches)
		expect(stats.size).toBe(1)
		expect(stats.get(statsKey(7003, "dirt"))).toMatchObject({ matches: 2, average: 45000, lastPlayed: "2026-12-11T10:00:00Z" })
	})

	it("keeps one veteran's races apart", () => {
		const stats = runnerStats([match("2026-12-10T10:00:00Z", [runner("dirt", 1, 7004, 40000), runner("mile", 2, 7004, 30000)])])
		expect(stats.get(statsKey(7004, "dirt"))?.average).toBe(40000)
		expect(stats.get(statsKey(7004, "mile"))?.average).toBe(30000)
	})

	it("leaves out a runner the file named no veteran for", () => {
		const stats = runnerStats([match("2026-12-10T10:00:00Z", [runner("medium", 1, null, 60000), runner("medium", 2, 7005, 40000)])])
		expect([...stats.keys()]).toEqual([statsKey(7005, "medium")])
		// She still counts as a team-mate: the nameless runner's points beat hers.
		expect(stats.get(statsKey(7005, "medium"))?.topOfThree).toBe(0)
	})
})
