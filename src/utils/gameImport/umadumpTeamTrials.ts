/**
 * Reads umadump's Team Trials match files in the browser
 * (`race_replays/team_stadium/TT-<date>_<time>.json`), the sibling of
 * umadumpReplays.ts (notes/team-trials-plan.md, PR 9).
 *
 * WHAT IS READ, AND WHAT NEVER LEAVES THE FILE
 * --------------------------------------------
 * A match holds five races of twelve: the player's three, the other team's
 * three and six fill-ins, with the other trainers' names, account ids and
 * builds. This reads the PLAYER'S SIDE and nothing else of anyone:
 *
 *   per one of the player's runners   card_id (the outfit), trained_chara_id
 *                                     (the Collection import's import_key),
 *                                     running_style, her skills, her place,
 *                                     every score line, the skills the replay
 *                                     says she fired, her start delay
 *   per race                          which race it is, won or lost, the
 *                                     team's points
 *   the match                         the support bonus
 *
 * Of the other nine runners exactly one thing is used and none is kept: where
 * each was at the two Good Positioning marks, to say whether someone on the
 * same strategy was ahead of ours. What comes out says "a team-mate" (by her
 * outfit) or "another team's runner", never who. No name, no account id, no
 * build, and not `opponent_evaluate`: nothing here compares the player to the
 * other team (owner, 2026-12-11).
 *
 * RECOGNISED BY SHAPE, never by the file's name. The player's side is the
 * one team the game wrote score lines for, and it must also be the player's:
 * at least one of its runners has to be in their Collection by `import_key`,
 * so another player's file is refused. A veteran's number can be the same on
 * two game accounts, so that side's own account id (`viewer_id`) must be the
 * Collection's too, where both are known (gameAccount.ts). It is compared here
 * and goes no further. A file with no id is judged by the veterans alone.
 *
 * WHAT THE OWNER'S MATCH SHOWED (2026-12-11): `distance_type` 1 to 5 is
 * Sprint, Mile, Medium, Long, Dirt; `running_style` 1 to 4 is Front, Pace,
 * Late, End; `team_member_id` 1 is the Ace; `finish_order` counts from 1;
 * `win_type` 1 is a win; a race's `team_total_score` is the three runners'
 * lines plus the team's own line, exactly.
 *
 * VICTORY IS NOT IN ANY RACE (found 2026-12-16 on a team-mate's 5-0 match,
 * whose game total was known: 1,125,827 against a race sum of 1,098,998).
 * A won match adds the score table's Victory line on top of the five races,
 * and that line takes the Opponent Rating Bonus ONLY: no support bonus, no
 * streak. The file never writes the line, so `victoryOf` rebuilds it from the
 * opponent bonus the file's other lines carry.
 */

import type { TeamTrialsRules, TrialsRaceKey, TrialsStyle } from "../../types/teamTrials"
import { saysAnother } from "./gameAccount"
import { courseLength, crossingTime, decodeReplay } from "./teamTrialsReplay"

const RACE_KEYS: Record<number, TrialsRaceKey> = { 1: "sprint", 2: "mile", 3: "medium", 4: "long", 5: "dirt" }
const STYLES: Record<number, TrialsStyle> = { 1: "front", 2: "pace", 3: "late", 4: "end" }
const WIN = 1
/** The Victory line's `condition_type` in the score table (`TrialsScoreLine`). */
const LINE_VICTORY = 10
/** The Opponent Rating Bonus's `condition_type`, as every bonus entry in the file carries it. */
const BONUS_OPPONENT = 3

/** One line of a runner's score sheet. `base` is the line before its bonuses. */
export interface MatchLine {
	/** The game's score line (`TrialsScoreLine.id`). */
	id: number
	/** How many times it was taken: for a skill line, how many skills fired. */
	count: number
	base: number
	score: number
}

/**
 * Who was ahead of her at a Good Positioning mark, of the runners on her own
 * strategy: nobody (null), a team-mate (her outfit's game id), or a runner
 * who is not the player's ("other"; which one is never recorded).
 */
export type AheadOfHer = number | "other" | null

export interface MatchRunner {
	/** The outfit (our Uma.game_id). */
	card: number
	/** The veteran's id in the game: the Collection import's `import_key`. */
	trainedCharaId: number | null
	style: TrialsStyle | null
	/** 1 to 12. */
	place: number
	/** Her points, bonuses included. */
	total: number
	lines: MatchLine[]
	/** Every skill she carried, by the game's id, with its level (a unique's level counts). */
	skills: Array<{ id: number; level: number }>
	/** The skills the replay says fired, by the game's id. Empty when the replay could not be read. */
	fired: number[]
	/** Seconds late out of the gate, or null without a replay. */
	startDelay: number | null
	ahead: { mid: AheadOfHer; late: AheadOfHer }
}

export interface MatchRace {
	key: TrialsRaceKey
	won: boolean
	/** The team's points in this race: its runners' lines plus the team's own line. */
	total: number
	/** The player's runners, Ace first. */
	runners: MatchRunner[]
	/** Whether the replay decoded. Without it there are no fired skills, start delays or positions. */
	replay: boolean
}

export interface TrialsMatch {
	/** When it was played, ms since 1970 (the stamp in the file's name, else the file's own time). */
	playedAt: number
	/** The match's points as the game shows them: the five races and, on a win, `victory`. */
	total: number
	/** The Victory line with its opponent bonus. 0 when the match was not won. */
	victory: number
	won: number
	/** The support bonus as the game writes it, in hundredths of a percent (1229 is 12.29%). */
	support: number
	races: MatchRace[]
}

/**
 * A refusal's `notTheirs` marks a real match file with none of the player's
 * veterans in it, `otherAccount` one their other game account played (a batch
 * counts each apart).
 */
export type MatchFileResult = { ok: true; match: TrialsMatch } | { ok: false; error: string; notTheirs?: boolean; otherAccount?: boolean }

type Json = Record<string, unknown>

const isObject = (value: unknown): value is Json => typeof value === "object" && value !== null && !Array.isArray(value)
const list = (value: unknown): Json[] => (Array.isArray(value) ? value.filter(isObject) : [])
const whole = (value: unknown): number | null => (typeof value === "number" && Number.isFinite(value) ? Math.trunc(value) : null)

/** Whether a parsed JSON file is a Team Trials match, by its shape. */
export function isTeamTrialsMatch(json: unknown): boolean {
	if (!isObject(json)) return false
	const [start] = list(json.race_start_params_array)
	const [result] = list(json.race_result_array)
	return Boolean(start && result && Array.isArray(start.race_horse_data_array) && Array.isArray(result.chara_result_array) && "team_total_score" in result)
}

/** umadump's stamp in a match file's name: YYYYMMDD_HHMMSS. */
const STAMP = /(\d{4})(\d{2})(\d{2})_(\d{2})(\d{2})(\d{2})/

/**
 * Whether a file's name carries umadump's stamp. Reading many files at once
 * skips the ones without it: `played_at` is a match's address on the account
 * (the same match read in another browser must land on the same row), and a
 * file's modified time changes when it is copied, so only the stamp is stable.
 */
export function hasMatchStamp(name: string): boolean {
	return STAMP.test(name)
}

/**
 * When a match was played, from the stamp umadump puts in the file's name
 * ("TT-20261211_013507_344.json" is 11 December 2026, 01:35:07 on the
 * player's own clock), else the file's modified time.
 */
export function matchFileTime(name: string, modified: number): number {
	const stamp = STAMP.exec(name)
	if (!stamp) return modified
	const [year, month, day, hour, minute, second] = stamp.slice(1).map(Number)
	const time = new Date(year, month - 1, day, hour, minute, second).getTime()
	return Number.isNaN(time) ? modified : time
}

/** A score sheet's lines, each with its bonuses taken back off for `base`. */
function linesOf(sheet: unknown): MatchLine[] {
	return list(sheet).flatMap((line) => {
		const id = whole(line.raw_score_id)
		const score = whole(line.score)
		if (id == null || score == null) return []
		const bonus = list(line.bonus_array).reduce((sum, each) => sum + (whole(each.bonus_score) ?? 0), 0)
		return [{ id, count: whole(line.num) ?? 1, base: score - bonus, score }]
	})
}

/** One sighting of the Opponent Rating Bonus: a line's points before bonuses, and the bonus it took. */
interface OpponentBonus {
	base: number
	bonus: number
}

/** Every opponent bonus on a score sheet (a runner's, or the team's own line). */
function opponentBonuses(sheet: unknown): OpponentBonus[] {
	return list(sheet).flatMap((line) => {
		const score = whole(line.score)
		if (score == null) return []
		const bonuses = list(line.bonus_array)
		const base = score - bonuses.reduce((sum, each) => sum + (whole(each.bonus_score) ?? 0), 0)
		const opponent = bonuses.find((each) => whole(each.condition_type) === BONUS_OPPONENT)
		const bonus = opponent ? whole(opponent.bonus_score) : null
		return base > 0 && bonus != null ? [{ base, bonus }] : []
	})
}

/**
 * The Victory line of a won match: its points (`base`, from the score table)
 * plus its opponent bonus.
 *
 * The file doesn't hold the opponent's rate, only what it came to on each
 * line: bonus = base x rate, ROUNDED UP. So each line caps the rate at
 * bonus / base, and caps Victory's bonus at base x bonus / line base, rounded
 * up. The tightest cap is the answer. A line whose base equals Victory's (a
 * 1st place is 10,000 too) gives it exactly, and a won match nearly always
 * has one; without one the figure can sit a point or two high.
 *
 * Worked example, the 5-0 match: every 1st place line reads base 10,000,
 * opponent bonus 16,829. Victory is 10,000 + 16,829 = 26,829, which is the
 * whole gap between the race sum (1,098,998) and the game's total (1,125,827).
 */
function victoryOf(base: number, seen: OpponentBonus[]): number {
	if (seen.length === 0) return base
	return base + Math.min(...seen.map((line) => Math.ceil((base * line.bonus) / line.base)))
}

/**
 * The player's side of one match. `importKeys` are the Collection's
 * (`TrainedUma.import_key`); `playedAt` is `matchFileTime` of the file;
 * `rules` is the game's score table (the Victory line's points come from it).
 * `account` is the game account the Collection holds, null while unknown.
 */
export async function readTeamTrialsMatch(
	json: unknown,
	importKeys: ReadonlySet<number>,
	playedAt: number,
	rules: Pick<TeamTrialsRules, "scores">,
	account: number | null = null
): Promise<MatchFileResult> {
	if (!isTeamTrialsMatch(json) || !isObject(json)) return { ok: false, error: "That isn't a Team Trials match file." }
	const starts = list(json.race_start_params_array)
	const results = list(json.race_result_array)

	// The player's side is the only one the game writes score lines for.
	const scored = new Set<number>()
	for (const result of results) {
		for (const runner of list(result.chara_result_array)) {
			const team = whole(runner.team_id)
			if (team != null && list(runner.score_array).length > 0) scored.add(team)
		}
	}
	if (scored.size !== 1) return { ok: false, error: "That match file has no score lines to read." }
	const [own] = scored

	// Whose side that is, before anything heavy: both tables name the account on each of its runners.
	const ownSide = [...starts.flatMap((start) => list(start.race_horse_data_array)), ...results.flatMap((result) => list(result.chara_result_array))]
	if (saysAnother(ownSide.filter((runner) => whole(runner.team_id) === own).map((runner) => runner.viewer_id), account)) {
		return { ok: false, otherAccount: true, error: "That match is from a different game account than your Collection." }
	}

	const races: MatchRace[] = []
	// Every opponent bonus on the player's lines, for the Victory line (`victoryOf`).
	const opponentSeen: OpponentBonus[] = []
	for (const result of results) {
		const key = RACE_KEYS[whole(result.distance_type) ?? 0]
		const start = starts.find((each) => whole(each.round) === whole(result.round))
		if (!key || !start) continue
		const field = list(start.race_horse_data_array)
		const sheets = new Map(list(result.chara_result_array).map((sheet) => [whole(sheet.frame_order), sheet]))
		const replay = await decodeReplay(result.race_scenario)
		// The two Good Positioning marks: into mid-race (1/6 of the way) and into late-race (2/3).
		const length = replay ? courseLength(replay) : 0
		const marks = { mid: length / 6, late: (length * 2) / 3 }

		const runners: MatchRunner[] = []
		const mine = field.filter((horse) => whole(horse.team_id) === own).sort((a, b) => (whole(a.team_member_id) ?? 0) - (whole(b.team_member_id) ?? 0))
		for (const horse of mine) {
			const gate = whole(horse.frame_order)
			const sheet = gate != null ? sheets.get(gate) : undefined
			const card = whole(horse.card_id)
			if (gate == null || !sheet || card == null) continue
			const index = gate - 1
			const lines = linesOf(sheet.score_array)
			opponentSeen.push(...opponentBonuses(sheet.score_array))

			const ahead = (mark: number): AheadOfHer => {
				if (!replay) return null
				const hers = crossingTime(replay, index, mark)
				// Everyone on her strategy contests the line: team-mates, the other team and the fill-ins.
				const leaders = field.filter((other) => {
					const otherGate = whole(other.frame_order)
					return other !== horse && otherGate != null && whole(other.running_style) === whole(horse.running_style) && crossingTime(replay, otherGate - 1, mark) < hers
				})
				if (leaders.length === 0) return null
				// A team-mate is named (she is the player's own). Anyone else is only "another runner".
				const mate = leaders.find((other) => whole(other.team_id) === own)
				return mate ? whole(mate.card_id) ?? "other" : "other"
			}

			runners.push({
				card,
				trainedCharaId: whole(horse.trained_chara_id) || null,
				style: STYLES[whole(horse.running_style) ?? 0] ?? null,
				place: whole(sheet.finish_order) ?? 0,
				total: lines.reduce((sum, line) => sum + line.score, 0),
				lines,
				skills: list(horse.skill_array).flatMap((skill) => {
					const id = whole(skill.skill_id)
					return id == null ? [] : [{ id, level: whole(skill.level) ?? 1 }]
				}),
				fired: replay ? replay.skills.filter((event) => event.runner === index).map((event) => event.skill) : [],
				startDelay: replay ? replay.startDelay[index] ?? null : null,
				ahead: { mid: ahead(marks.mid), late: ahead(marks.late) },
			})
		}
		if (runners.length === 0) continue
		opponentSeen.push(...opponentBonuses(result.team_score_array))
		races.push({ key, won: whole(result.win_type) === WIN, total: whole(result.team_total_score) ?? 0, runners, replay: replay !== null })
	}
	if (races.length === 0) return { ok: false, error: "That match file has no races to read." }

	// Another player's file is refused: at least one runner has to be the player's own veteran.
	const known = races.some((race) => race.runners.some((runner) => runner.trainedCharaId != null && importKeys.has(runner.trainedCharaId)))
	if (!known) {
		return { ok: false, notTheirs: true, error: "None of this match's runners are in your Collection. Import your veterans first, then read the match." }
	}

	// "Getting more wins than your opponent" (the Victory line's own description).
	const won = races.filter((race) => race.won).length
	const victoryBase = rules.scores.find((line) => line.condition_type === LINE_VICTORY)?.score ?? 0
	const victory = won * 2 > races.length && victoryBase > 0 ? victoryOf(victoryBase, opponentSeen) : 0

	return {
		ok: true,
		match: {
			playedAt,
			total: races.reduce((sum, race) => sum + race.total, 0) + victory,
			victory,
			won,
			support: whole(json.support_card_bonus) ?? 0,
			races,
		},
	}
}
