import { describe, expect, it } from "vitest"
import type { TeamTrialsRankingsPayload, TrialsRankingsRace } from "../types/rankingsTabs"
import {
	mostRun,
	needsLine,
	needsOf,
	scoresOf,
	sitewideOf,
	styleShares,
	topAces,
	topScorers,
	topStyle,
	trainingOf,
	whereSheRuns,
} from "../utils/teamTrialsRankings"

/** The Team Trials tab's helpers (utils/teamTrialsRankings.ts), on a payload shaped like the server's. */

const race = (key: TrialsRankingsRace["race"], extra: Partial<TrialsRankingsRace> = {}): TrialsRankingsRace => ({
	race: key, needs: 0, umas: [], aces: [], styles: { front: 0.4, pace: 0.3, late: 0.2, end: 0.1 }, spread: 0.5, ...extra,
})

const PAYLOAD: TeamTrialsRankingsPayload = {
	generated_at: "2026-12-15T00:00:00Z",
	floor: 30,
	needs: 0,
	umas: [{ uma: 1, share: 0.63 }, { uma: 2, share: 0.4 }],
	by_race: [
		race("sprint", { umas: [{ uma: 2, share: 0.5 }, { uma: 1, share: 0.05 }], aces: [{ uma: 2, share: 0.3 }] }),
		race("mile", { umas: [{ uma: 1, share: 0.2 }] }),
		race("medium", { umas: [{ uma: 1, share: 0.1 }] }),
		race("long", { umas: [{ uma: 1, share: 0.58 }, { uma: 2, share: 0.1 }], aces: [{ uma: 1, share: 0.38 }, { uma: 2, share: 0.02 }] }),
		// Under the floor: the server sends nothing but how many lineups it waits for.
		race("dirt", { needs: 4, styles: {}, spread: null }),
	],
	previous: { generated_at: "2026-12-08T00:00:00Z", umas: [2, 1], long: [1] },
}

describe("the Team Trials rankings helpers", () => {
	it("gives each view its own list and last week's order of it", () => {
		expect(mostRun(PAYLOAD, "all")).toEqual({ rows: PAYLOAD.umas, previous: [2, 1] })
		expect(mostRun(PAYLOAD, "long").rows[0]).toEqual({ uma: 1, share: 0.58 })
		expect(mostRun(PAYLOAD, "long").previous).toEqual([1])
		expect(mostRun(PAYLOAD, "sprint").previous).toBeUndefined()
	})

	it("says where the most-run uma runs, largest first, with her Ace share", () => {
		expect(whereSheRuns(PAYLOAD, 1)).toEqual([
			{ race: "long", share: 0.58, ace: 0.38 },
			{ race: "mile", share: 0.2, ace: null },
			{ race: "medium", share: 0.1, ace: null },
		])
		expect(whereSheRuns(PAYLOAD, 99)).toEqual([])
	})

	it("counts down to the floor: the whole tab first, then one race", () => {
		expect(needsOf(PAYLOAD, "all")).toBe(0)
		expect(needsOf(PAYLOAD, "dirt")).toBe(4)
		expect(needsLine(PAYLOAD, "dirt")).toBe("Opens at 30 lineups with a Dirt runner. 4 to go.")
		// While the whole tab waits, every view says the same thing.
		const waiting = { ...PAYLOAD, needs: 12 }
		expect(needsOf(waiting, "long")).toBe(12)
		expect(needsLine(waiting, "long")).toBe("Opens at 30 saved lineups. 12 to go.")
	})

	it("lists a race's four strategies in the game's order, and its largest", () => {
		expect(styleShares(PAYLOAD.by_race[0]).map((entry) => [entry.label, entry.share])).toEqual([["Front", 0.4], ["Pace", 0.3], ["Late", 0.2], ["End", 0.1]])
		expect(topStyle(PAYLOAD.by_race[0])?.label).toBe("Front")
		// A strategy nobody runs is a zero, and a race under the floor has no largest.
		expect(styleShares(race("mile", { styles: { pace: 1 } })).map((entry) => entry.share)).toEqual([0, 1, 0, 0])
		expect(topStyle(PAYLOAD.by_race[4])).toBeNull()
	})

	it("names each listed race's most common Ace", () => {
		expect(topAces(PAYLOAD)).toEqual([
			{ race: "sprint", uma: 2, share: 0.3 },
			{ race: "long", uma: 1, share: 0.38 },
		])
	})

	it("reads the figures across every player for a view, and copes with a payload that has none", () => {
		const scored = {
			...PAYLOAD,
			skills: [{ skill: 7, rate: 0.5, carried: 0.2 }],
			by_race: [
				race("sprint", {
					scores: [{ uma: 2, average: 9000, marks: 2, ranked: true }, { uma: 1, average: 9900, marks: 1, ranked: false }],
					cards: [{ card: 3, share: 0.4 }],
				}),
				race("mile"),
				race("dirt", { needs: 4, scores: [{ uma: 1, average: 7000, marks: 1, ranked: false }] }),
			],
			by_uma: [{ uma: 2, cards: [{ card: 3, share: 1 }], parents: [] }],
		}
		expect(sitewideOf(scored, "all")).toEqual({ skills: [{ skill: 7, rate: 0.5, carried: 0.2 }], cards: [], parents: [] })
		expect(sitewideOf(scored, "sprint").cards).toEqual([{ card: 3, share: 0.4 }])
		expect(sitewideOf(PAYLOAD, "long")).toEqual({ skills: [], cards: [], parents: [] })
		// A thin row with a higher average stays under the ranked one.
		expect(scoresOf(scored, "sprint")).toEqual({
			ranked: [{ uma: 2, average: 9000, marks: 2, ranked: true }],
			thin: [{ uma: 1, average: 9900, marks: 1, ranked: false }],
		})
		// One row a race that has any, even under the lineups' floor.
		expect(topScorers(scored).map((entry) => [entry.race, entry.row.uma])).toEqual([["sprint", 2], ["dirt", 1]])
		expect(trainingOf(scored, 2)?.cards).toEqual([{ card: 3, share: 1 }])
		expect(trainingOf(scored, 1)).toBeUndefined()
	})
})
