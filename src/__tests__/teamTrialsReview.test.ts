import { describe, expect, it } from "vitest"
import fixture from "./fixtures/teamTrialsMatch.json"
import rarities from "./fixtures/teamTrialsMatchSkills.json"
import { RULES, makeUma, makeVeteran } from "./fixtures/teamTrialsFixture"
import type { CatalogueSkill } from "../types/pvpTeam"
import type { TrainedUma } from "../types/trainedUma"
import { readTeamTrialsMatch, type TrialsMatch } from "../utils/gameImport/umadumpTeamTrials"
import { basePoints, knownRunners, lastMatchLine, lineupFromMatch, makeMatchBook, matchForAce, matchPost, ordinal } from "../utils/teamTrialsMatch"
import { AVERAGE_FROM, matchReview, reviewCards, topScorer, type ReviewBook, type ReviewRow } from "../utils/teamTrialsReview"
import { runnerStats } from "../utils/teamTrialsStats"
import type { StoredMatch } from "../types/teamTrials"

/**
 * The match review and the match's other uses, on the owner's match of
 * 2026-12-11. The catalogue here is made up to fit it: every outfit that ran
 * is an uma whose site id is its place in the match (1 to 15), every skill
 * keeps the game's own rarity (fixtures/teamTrialsMatchSkills.json) under a
 * made-up name, and a veteran's id is her uma's.
 */

const OWN = fixture.race_start_params_array.flatMap((start) =>
	start.race_horse_data_array.filter((horse) => horse.team_id === 1).sort((a, b) => a.team_member_id - b.team_member_id)
)
const UMAS = OWN.map((horse, at) => makeUma(at + 1, { name: `Uma ${horse.card_id}`, game_id: horse.card_id }))
const VETERANS = OWN.map((horse, at) => makeVeteran(at + 1, at + 1, { import_key: horse.trained_chara_id }))
const SKILLS: CatalogueSkill[] = Object.entries(rarities).map(([gameId, rarity]) => ({
	id: Number(gameId), game_id: Number(gameId), name: `Skill ${gameId}`, description: "", image: null, rarity, tier: null, group_id: null, cost: null,
}))

const book = (veterans = VETERANS): ReviewBook => ({
	...makeMatchBook(UMAS, veterans),
	rules: RULES,
	skillsByGameId: new Map(SKILLS.map((skill) => [skill.game_id as number, skill])),
})

async function read(): Promise<TrialsMatch> {
	const result = await readTeamTrialsMatch(fixture, new Set(OWN.map((horse) => horse.trained_chara_id)), new Date(2026, 11, 11, 1, 35, 7).getTime(), RULES)
	if (!result.ok) throw new Error(result.error)
	return result.match
}

describe("the match review", () => {
	it("lists all fifteen, the lowest scorer first", async () => {
		const rows = matchReview(await read(), book())
		expect(rows).toHaveLength(15)
		expect(rows.map((row) => row.runner.total)).toEqual([...rows.map((row) => row.runner.total)].sort((a, b) => a - b))
		expect(rows[0].runner.total).toBe(40778)
		expect(rows[14].runner.total).toBe(67740)
	})

	it("names one MVP, the top scorer: the last of a tie, and nobody when nobody scored", async () => {
		const rows = matchReview(await read(), book())
		expect(topScorer(rows)).toBe(rows[14])
		expect(topScorer(rows)?.runner.total).toBe(67740)

		const scoring = (row: ReviewRow, total: number): ReviewRow => ({ ...row, runner: { ...row.runner, total } })
		const tied = [scoring(rows[0], 500), scoring(rows[1], 900), scoring(rows[2], 900)]
		expect(topScorer(tied)).toBe(tied[2])
		expect(topScorer([scoring(rows[0], 0), scoring(rows[1], 0)])).toBeNull()
		expect(topScorer([])).toBeNull()
	})

	it("says what the lowest scorer did not take: the plan's worked example", async () => {
		// Oguri Cap (Christmas), Dirt, 3rd, 40,778: her unique fired, two gold and four white
		// skills did not, no Strong Start (0.061 s), neither Good Positioning line.
		const [oguri] = matchReview(await read(), book())
		expect(oguri).toMatchObject({ index: 0, fired: 11, owned: 17 })
		expect(oguri.race.key).toBe("dirt")
		expect(oguri.left.map((line) => [line.kind, line.title, line.points])).toEqual([
			["gold", "2 gold skills did not fire", 2400],
			["white", "4 white skills did not fire", 2000],
			["position", "No Good Positioning, mid-race", 1000],
			["position", "No Good Positioning, late-race", 1000],
			["start", "No Strong Start", 1000],
		])
		expect(oguri.left[0].note.split(" · ")).toHaveLength(2)
		expect(oguri.left[2].note).toBe("Behind a Pace runner who isn't yours")
		expect(oguri.left[4].note).toBe("Left the gate 0.061 s late")
	})

	it("splits her base points into three piles that add up to her sheet", async () => {
		const match = await read()
		for (const row of matchReview(match, book())) {
			expect(row.placing + row.skills + row.startAndPosition).toBe(basePoints(row.runner))
		}
	})

	it("names the team-mate who led her, and a unique that did not fire", async () => {
		const rows = matchReview(await read(), book())
		// Long: two of the player's own ran End. The one behind is told which of hers was ahead.
		const behind = rows.find((row) => row.runner.card === 102101)!
		expect(behind.left.find((line) => line.kind === "position")?.note).toBe("Behind Uma 100701, your own End runner")
		// Sakura Bakushin O's unique did not fire (the plan's example): a unique line with its own points.
		const silent = rows.flatMap((row) => row.left).filter((line) => line.kind === "unique")
		expect(silent.length).toBeGreaterThan(0)
		expect(silent.every((line) => /^Her unique, level \d$/.test(line.note) && line.points >= 1500)).toBe(true)
	})

	it("leaves nothing for a runner who took everything on offer", async () => {
		const rows = matchReview(await read(), book())
		// The Mile Ace fired 16 of 16; all she missed was a start and a position line.
		const top = rows[14]
		expect(top).toMatchObject({ fired: 16, owned: 16 })
		expect(top.left.every((line) => line.kind === "position" || line.kind === "start")).toBe(true)
	})

	it("says nothing about skills for a race whose replay could not be read", async () => {
		const match = await read()
		match.races[0].replay = false
		const rows = matchReview(match, book()).filter((row) => row.race.key === match.races[0].key)
		expect(rows.every((row) => row.fired === null)).toBe(true)
		expect(rows.flatMap((row) => row.left).every((line) => line.kind === "position" || line.kind === "start")).toBe(true)
	})
})

describe("what else a match becomes", () => {
	it("fills the Current lineup: each race's runners in order, on the strategy they ran", async () => {
		const { races, plans } = lineupFromMatch(await read(), book())
		expect(plans).toBe(0)
		// The fixture's first race is Medium: uma 1 (the Ace, Front), 2 (Late), 3 (Pace).
		expect(races.medium).toEqual([
			expect.objectContaining({ uma: 1, style: "front", trained_uma: 1 }),
			expect.objectContaining({ uma: 2, style: "late", trained_uma: 2 }),
			expect.objectContaining({ uma: 3, style: "pace", trained_uma: 3 }),
		])
		expect(Object.values(races).flat().filter(Boolean)).toHaveLength(15)
	})

	it("places a runner who is not in the Collection as a plan", async () => {
		const match = await read()
		const some = book(VETERANS.slice(0, 11))
		const { races, plans } = lineupFromMatch(match, some)
		expect(plans).toBe(4)
		expect(knownRunners(match, some)).toBe(11)
		expect(Object.values(races).flat().filter((slot) => slot && slot.trained_uma == null)).toHaveLength(4)
	})

	it("becomes the match the account stores: game ids, places by order, both points", async () => {
		const match = await read()
		const post = matchPost(match, "Class 6", false)
		expect(post).toMatchObject({
			played_at: new Date(2026, 11, 11, 1, 35, 7).toISOString(),
			score: 905945,
			victory: match.victory,
			races_won: 4,
			support: 1229,
			class_name: "Class 6",
			counted: false,
		})
		// The Dirt race was lost; the other four were won, in the match's own race order.
		expect(post.won_races).toEqual(match.races.filter((race) => race.key !== "dirt").map((race) => race.key))
		expect(post.won_races).not.toContain("dirt")
		// Fifteen runners, each race's three numbered by their order in the file (1 is the Ace).
		expect(post.runners).toHaveLength(15)
		for (const race of match.races) {
			const posted = post.runners.filter((runner) => runner.race === race.key)
			expect(posted.map((runner) => runner.position)).toEqual([1, 2, 3])
			race.runners.forEach((runner, at) => {
				expect(posted[at]).toMatchObject({ card: runner.card, import_key: runner.trainedCharaId, place: runner.place, score: runner.total })
				// Before bonuses: the sum of her score lines' bases.
				expect(posted[at].base).toBe(runner.lines.reduce((sum, line) => sum + line.base, 0))
			})
		}
		// The Dirt runner who scored least: 40,778 shown.
		expect(post.runners.find((runner) => runner.race === "dirt" && runner.score === 40778)).toBeDefined()
		// `counted` is passed straight through.
		expect(matchPost(match, "Class 6", true).counted).toBe(true)
	})

	it("feeds the Ace note each runner's base points by veteran, Ace first", async () => {
		const match = await read()
		const forAce = matchForAce(match, book(), "2026/12/11")
		expect(forAce.playedText).toBe("2026/12/11")
		expect(forAce.races[0]).toEqual({
			race: "medium",
			runners: match.races[0].runners.map((runner, at) => ({ veteran: at + 1, base: basePoints(runner) })),
		})
	})

	it("takes the current veteran where one kept for a logged run has her number, and none in another outfit", async () => {
		const match = await read()
		const { import_key, uma } = VETERANS[0]
		const kept = (id: number) => makeVeteran(id, 9, { import_key, missing_from_import: true })
		const linked = (veterans: TrainedUma[]) => lineupFromMatch(match, makeMatchBook(UMAS, veterans)).races.medium[0]?.trained_uma
		// Kept ones on either side of her in the list: the order never decides.
		expect(linked([kept(800), makeVeteran(801, uma, { import_key }), kept(802)])).toBe(801)
		expect(linked([kept(800)])).toBeNull()
	})

	it("says what a veteran did in it, for the compare window", async () => {
		const umasById = new Map(UMAS.map((uma) => [uma.id, uma]))
		const match = await read()
		expect(lastMatchLine(match, VETERANS[3], umasById)).toBe("3rd, 40,778 points")
		expect(lastMatchLine(match, makeVeteran(99, 1, { import_key: 99 }), umasById)).toBe("Did not run")
		// Another game account's uma of the same number: she never ran it.
		expect(lastMatchLine(match, makeVeteran(98, 1, { import_key: VETERANS[3].import_key }), umasById)).toBe("Did not run")
	})

	it("counts places the way people say them", () => {
		expect([1, 2, 3, 4, 11, 12, 13, 21, 22].map(ordinal)).toEqual(["1st", "2nd", "3rd", "4th", "11th", "12th", "13th", "21st", "22nd"])
	})
})

/**
 * The review's cards lead with each runner's match average over the stored
 * matches (`reviewCards`, on the board's `runnerStats`), and are ordered by it.
 */
describe("the review's match averages", () => {
	/** A match as GET /team-trials/matches gives it back, with her points in it changed where `scores` says (by the game's veteran id). */
	function stored(match: TrialsMatch, id: number, scores: Record<number, number> = {}): StoredMatch {
		const post = matchPost(match, "Class 6", false)
		return {
			...post, id, week_start: "2026-12-07",
			played_at: new Date(Date.parse(post.played_at) - id * 3_600_000).toISOString(),
			runners: post.runners.map((runner) => ({
				...runner, style: runner.style ?? "", uma: null, trained_uma: null,
				score: runner.import_key != null && runner.import_key in scores ? scores[runner.import_key] : runner.score,
			})),
		}
	}

	it("reads this match alone with no stored matches (not loaded, or the read failed)", async () => {
		const rows = matchReview(await read(), book())
		const cards = reviewCards(rows, null)
		expect(cards.map((card) => card.row)).toEqual(rows)
		expect(cards.every((card) => card.stats === null && card.points === card.row.runner.total)).toBe(true)
	})

	it("reads this match alone over one stored match: one match is that match", async () => {
		const match = await read()
		const rows = matchReview(match, book())
		const cards = reviewCards(rows, runnerStats([stored(match, 1)]))
		expect(AVERAGE_FROM).toBe(2)
		expect(cards.map((card) => card.row)).toEqual(rows)
		expect(cards.every((card) => card.stats === null && card.points === card.row.runner.total)).toBe(true)
	})

	it("leads with her average over several matches, and orders by it", async () => {
		const match = await read()
		const rows = matchReview(match, book())
		// This match's lowest scorer (40,778 on Dirt) scored 70,000 in two other matches.
		const lowest = rows[0]
		const key = lowest.runner.trainedCharaId as number
		const others = rows.filter((row) => row !== lowest)
		const cards = reviewCards(rows, runnerStats([stored(match, 1), stored(match, 2, { [key]: 70000 }), stored(match, 3, { [key]: 70000 })]))

		const hers = cards.find((card) => card.row === lowest)!
		// (40,778 + 70,000 + 70,000) / 3 = 60,259.3, rounded as the board rounds.
		expect(hers.points).toBe(60259)
		expect(hers.stats).toMatchObject({ matches: 3, average: 60259 })
		// One bad match no longer puts her first: everyone under 60,259 on average comes before her.
		expect(cards[0].row).not.toBe(lowest)
		expect(cards.indexOf(hers)).toBe(others.filter((row) => row.runner.total < 60259).length)
		// The others ran the same three matches at the same points: their average is this match's points.
		for (const card of cards.filter((each) => each !== hers)) {
			expect(card.points).toBe(card.row.runner.total)
			expect(card.stats?.matches).toBe(3)
		}
		expect(cards.map((card) => card.points)).toEqual([...cards.map((card) => card.points)].sort((a, b) => a - b))
	})

	it("reads this match for a runner with no average of her own, beside ones who have", async () => {
		const match = await read()
		const rows = matchReview(match, book())
		const lowest = rows[0]
		const key = lowest.runner.trainedCharaId as number
		// Two older matches that hold everyone but her.
		const without = (id: number): StoredMatch => {
			const each = stored(match, id)
			return { ...each, runners: each.runners.filter((runner) => runner.import_key !== key) }
		}
		const cards = reviewCards(rows, runnerStats([stored(match, 1), without(2), without(3)]))
		const hers = cards.find((card) => card.row === lowest)!
		expect(hers.stats).toBeNull()
		expect(hers.points).toBe(40778)
		expect(cards[0]).toBe(hers)
	})
})
