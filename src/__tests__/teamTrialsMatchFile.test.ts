import { describe, expect, it } from "vitest"
import fixture from "./fixtures/teamTrialsMatch.json"
import wonFixture from "./fixtures/teamTrialsMatchWon.json"
import { RULES } from "./fixtures/teamTrialsFixture"
import { decodeReplay } from "../utils/gameImport/teamTrialsReplay"
import { hasMatchStamp, isTeamTrialsMatch, matchFileTime, readTeamTrialsMatch, type TrialsMatch } from "../utils/gameImport/umadumpTeamTrials"

/**
 * The match parser on the owner's own match of 2026-12-11 (fixtures/
 * teamTrialsMatch.json: no account id, no name, nothing of the other side's
 * builds, and the other runners' skill events cut from the replay by
 * notes/team-trials/tools/sanitise_match.py --public). The figures asserted
 * are the ones the plan records for that match.
 */

/** The player's fifteen veterans, by the game's id. */
const OWN_KEYS = new Set(
	fixture.race_start_params_array.flatMap((start) => start.race_horse_data_array.filter((horse) => horse.team_id === 1).map((horse) => horse.trained_chara_id))
)
// The game's score lines for a skill firing: white 57, gold 56, evolved 97, a unique by level 26 to 55.
const isSkillLine = (id: number) => id === 56 || id === 57 || id === 97 || (id >= 26 && id <= 55)
const STRONG_START = 25
const POSITION = { mid: 58, late: 59 }

async function read(): Promise<TrialsMatch> {
	const result = await readTeamTrialsMatch(fixture, OWN_KEYS, 0, RULES)
	if (!result.ok) throw new Error(result.error)
	return result.match
}

describe("recognising a match file", () => {
	it("goes by shape", () => {
		expect(isTeamTrialsMatch(fixture)).toBe(true)
		expect(isTeamTrialsMatch([])).toBe(false)
		expect(isTeamTrialsMatch({ race_result_array: [] })).toBe(false)
		// A CM replay has neither array.
		expect(isTeamTrialsMatch({ raceType: "Champions", raceHorse: [] })).toBe(false)
	})

	it("reads when it was played from the stamp in the file's name, on the player's own clock", () => {
		expect(matchFileTime("TT-20261211_013507_344.json", 5)).toBe(new Date(2026, 11, 11, 1, 35, 7).getTime())
		expect(matchFileTime("my match.json", 5)).toBe(5)
	})

	it("tells a name with umadump's stamp from one without, for reading many at once", () => {
		expect(hasMatchStamp("TT-20261211_013507_344.json")).toBe(true)
		expect(hasMatchStamp("my match.json")).toBe(false)
		expect(hasMatchStamp("TT-2026-12-11.json")).toBe(false)
	})

	it("refuses a match none of whose runners are in the Collection", async () => {
		const result = await readTeamTrialsMatch(fixture, new Set([1, 2, 3]), 0, RULES)
		// Marked as another player's, so a batch counts it apart from files that are no match at all.
		expect(result).toEqual({ ok: false, notTheirs: true, error: "None of this match's runners are in your Collection. Import your veterans first, then read the match." })
	})

	it("refuses a match of another game account by its own side's id, though the numbers fit, and goes by them alone without one", async () => {
		const own = fixture.race_start_params_array[0].race_horse_data_array.find((horse) => horse.team_id === 1)?.viewer_id as number
		expect((await readTeamTrialsMatch(fixture, OWN_KEYS, 0, RULES, own)).ok).toBe(true)
		expect(await readTeamTrialsMatch(fixture, OWN_KEYS, 0, RULES, own + 1000)).toMatchObject({ ok: false, otherAccount: true })
		const without = JSON.parse(JSON.stringify(fixture).replace(/"viewer_id":\d+/g, '"viewer_id":0')) as typeof fixture
		expect((await readTeamTrialsMatch(without, OWN_KEYS, 0, RULES, own)).ok).toBe(true)
	})

	it("refuses a file that is not a match", async () => {
		expect(await readTeamTrialsMatch({ hello: 1 }, OWN_KEYS, 0, RULES)).toEqual({ ok: false, error: "That isn't a Team Trials match file." })
	})
})

/**
 * The Victory line. fixtures/teamTrialsMatchWon.json is a team-mate's 5-0
 * match of 2026-12-15 cut down to its score lines (no ids, no outfits, no
 * builds, no replay; notes/team-trials/tools/score_lines_only.py). It is the
 * one match whose total in the game is known: 1,125,827.
 */
describe("the Victory line of a won match", () => {
	// The fixture's runners are renumbered 1 to 15.
	const WON_KEYS = new Set([1])
	const readWon = async (json: unknown = wonFixture) => {
		const result = await readTeamTrialsMatch(json, WON_KEYS, 0, RULES)
		if (!result.ok) throw new Error(result.error)
		return result.match
	}

	it("brings the match to the game's own total, to the point", async () => {
		const match = await readWon()
		// The five races alone, which is what the site used to show.
		expect(match.races.reduce((sum, race) => sum + race.total, 0)).toBe(1098998)
		// Victory's 10,000 plus the opponent bonus every 1st place line carries (16,829). No support, no streak.
		expect(match.victory).toBe(26829)
		expect(match.total).toBe(1125827)
	})

	it("is the same rule on the owner's 4-1 match", async () => {
		const match = await read()
		// Every 1st place there reads base 10,000, opponent bonus 14,774.
		expect(match.victory).toBe(10000 + 14774)
	})

	it("adds nothing when the match was not won", async () => {
		const lost = structuredClone(wonFixture)
		// Three of the five races lost.
		lost.race_result_array.slice(0, 3).forEach((race) => (race.win_type = 2))
		const match = await readWon(lost)
		expect(match.won).toBe(2)
		expect(match.victory).toBe(0)
		expect(match.total).toBe(1098998)
	})

	it("works from smaller lines when no line has Victory's own base", async () => {
		const trimmed = structuredClone(wonFixture)
		// Drop every 10,000 point line (the 1st places); the remaining lines still pin the rate.
		for (const race of trimmed.race_result_array) {
			for (const runner of race.chara_result_array) {
				runner.score_array = runner.score_array.filter((line) => line.score - line.bonus_array.reduce((sum, each) => sum + each.bonus_score, 0) !== 10000)
			}
		}
		const match = await readWon(trimmed)
		expect(match.victory).toBe(26829)
	})
})

describe("the player's side of the match", () => {
	it("adds up to the game's own totals", async () => {
		const match = await read()
		// The five races are 881,171; the match was won 4 to 1, so Victory goes on top (see the next block).
		expect(match.total).toBe(881171 + 24774)
		expect(match.won).toBe(4)
		expect(match.support).toBe(1229)
		expect(match.races.map((race) => [race.key, race.won, race.total])).toEqual([
			["medium", true, 175696], ["dirt", false, 164303], ["sprint", true, 170415], ["mile", true, 188549], ["long", true, 182208],
		])
	})

	it("has three runners a race, Ace first, each with her own score sheet", async () => {
		const match = await read()
		expect(match.races.every((race) => race.runners.length === 3 && race.replay)).toBe(true)
		const [bourbon] = match.races[0].runners
		expect(bourbon).toMatchObject({ card: 102602, trainedCharaId: 2427, style: "front", place: 4, total: 53472 })
		// Three runners' lines plus the team's own line are the race's total, exactly (165,294 + 10,402).
		expect(match.races[0].runners.reduce((sum, runner) => sum + runner.total, 0)).toBe(165294)
	})

	it("holds the replay's fired skills to the game's own skill lines, for all fifteen", async () => {
		const match = await read()
		const runners = match.races.flatMap((race) => race.runners)
		expect(runners).toHaveLength(15)
		for (const runner of runners) {
			const scored = runner.lines.filter((line) => isSkillLine(line.id)).reduce((sum, line) => sum + line.count, 0)
			const owned = new Set(runner.skills.map((skill) => skill.id))
			// Every skill that fired is one she carries, none twice, and the count is the score sheet's.
			expect(runner.fired.every((id) => owned.has(id))).toBe(true)
			expect(new Set(runner.fired).size).toBe(runner.fired.length)
			expect(runner.fired.length).toBe(scored)
		}
		// Mihono Bourbon fired 14 of her 17.
		expect(match.races[0].runners[0].fired).toHaveLength(14)
		expect(match.races[0].runners[0].skills).toHaveLength(17)
	})

	it("says who was ahead at each Good Positioning mark, and agrees with the lines she took, 30 of 30", async () => {
		const match = await read()
		for (const runner of match.races.flatMap((race) => race.runners)) {
			for (const phase of ["mid", "late"] as const) {
				const took = runner.lines.some((line) => line.id === POSITION[phase])
				// Nobody ahead of her on her strategy is exactly when she took the line.
				expect(runner.ahead[phase] === null).toBe(took)
			}
		}
		// Long: two of the player's own ran End, and the one behind is told which team-mate led her.
		const long = match.races.find((race) => race.key === "long")!
		expect(long.runners[1]).toMatchObject({ card: 102101, style: "end", ahead: { mid: 100701, late: 100701 } })
		// Dirt: Oguri Cap, alone of her team on Pace, was behind a runner who is not the player's.
		const dirt = match.races.find((race) => race.key === "dirt")!
		expect(dirt.runners[0]).toMatchObject({ card: 100602, place: 3, total: 40778, ahead: { mid: "other", late: "other" } })
	})

	it("reads each start delay: Strong Start went to the four at 0.016 s or less", async () => {
		const match = await read()
		const runners = match.races.flatMap((race) => race.runners)
		const strong = runners.filter((runner) => runner.lines.some((line) => line.id === STRONG_START))
		expect(strong).toHaveLength(4)
		expect(Math.max(...strong.map((runner) => runner.startDelay ?? 1))).toBeLessThanOrEqual(0.016)
		expect(Math.min(...runners.filter((runner) => !strong.includes(runner)).map((runner) => runner.startDelay ?? 0))).toBeGreaterThanOrEqual(0.026)
		expect(match.races.find((race) => race.key === "dirt")!.runners[0].startDelay).toBeCloseTo(0.061, 3)
	})

	it("keeps nothing of anyone else", async () => {
		const text = JSON.stringify(await read())
		// Only the player's fifteen outfits appear, and no account id, name or evaluation field exists to copy.
		expect(text).not.toMatch(/viewer|trainer|opponent|evaluate/)
		const cards = new Set((await read()).races.flatMap((race) => race.runners.map((runner) => runner.card)))
		expect(cards.size).toBe(15)
	})
})

describe("the replay", () => {
	it("is null for anything that does not unpack", async () => {
		expect(await decodeReplay("")).toBeNull()
		expect(await decodeReplay("not base64 at all !!")).toBeNull()
		expect(await decodeReplay(btoa("plain text, not gzip"))).toBeNull()
		expect(await decodeReplay(42)).toBeNull()
	})

	it("still reads the score sheets when a race's replay is missing", async () => {
		const broken = structuredClone(fixture)
		broken.race_result_array[0].race_scenario = ""
		const result = await readTeamTrialsMatch(broken, OWN_KEYS, 0, RULES)
		if (!result.ok) throw new Error(result.error)
		expect(result.match.total).toBe(881171 + 24774)
		expect(result.match.races[0]).toMatchObject({ replay: false })
		expect(result.match.races[0].runners[0]).toMatchObject({ fired: [], startDelay: null, ahead: { mid: null, late: null } })
	})
})
