/**
 * A runner's figures over many stored matches (notes/team-trials-plan-2.md,
 * "Statistics over many matches"): how she did in one race across every
 * match the account stored.
 *
 * KEYED BY VETERAN AND RACE, NEVER BY SLOT. A lineup changes, and "Dirt 2"
 * next month is someone else. The key is the game's own id for the veteran and
 * her outfit (`runnerKey`, utils/trainedUmaKeys.ts: a number alone is reused on
 * another game account, and matches stay when the Collection is overwritten
 * with one), so a re-import that brings her back as a new Collection row
 * keeps her figures, and a veteran who has left the lineup keeps hers too (the
 * race page lists "umas who ran it before"). A runner the file named no
 * veteran for (`import_key` null) belongs to nobody and is left out.
 *
 * Worked example, one veteran in the Mile over four matches, her points as the
 * game shows them 40,000 / 52,000 / 46,000 / 61,000:
 *
 *   matches 4, average 49,750, median 49,000 (the middle two, 46,000 and
 *   52,000, halved), best 61,000, lowest 40,000
 *
 * PERCENTILES (the 25th and 75th) are read off her sorted scores with the
 * usual straight-line rule: the p-th sits (count - 1) x p of the way up the
 * list, between the two scores either side. The 50th is the median, so the
 * four figures read as one ladder. Six matches, 40,000 / 42,000 / 46,000 /
 * 52,000 / 55,000 / 61,000:
 *
 *   25th: 1.25 places up, 42,000 + 0.25 x 4,000 = 43,000
 *   75th: 3.75 places up, 52,000 + 0.75 x 3,000 = 54,250
 *
 * Under PERCENTILE_FLOOR matches they are null and the page shows a dash:
 * with four or fewer, the quarter points are made of one or two of her
 * scores and say nothing her lowest, median and best do not.
 *
 * "Top of her three" (`topOfThree`, "Your top scorer" on the race page)
 * compares points BEFORE bonuses (`base`), because the Ace's own bonus would
 * otherwise hand her the top almost every time. A tie for the top counts for
 * each runner in it.
 *
 * Pure: no React, no fetch, no clock.
 */

import type { CatalogueSkill } from "../types/pvpTeam"
import type { StoredMatch, StoredRunner, TrialsRaceKey, TrialsRaces, TrialsSkillTally, TrialsSlot, TrialsStyle } from "../types/teamTrials"
import type { TrainedUma } from "../types/trainedUma"
import { TRIALS_RACES, formatPoints, type TrialsRace } from "./teamTrialsRating"
import { runnerKey } from "./trainedUmaKeys"
import { isUniqueSkill } from "./trainedUmas"

export interface RunnerStats {
	/** Who she is over every match (`runnerKey`). */
	key: string
	importKey: number
	race: TrialsRaceKey
	matches: number
	/** Her points as the game shows them. Rounded to whole points. */
	average: number
	median: number
	/** Her 25th and 75th percentiles; null under PERCENTILE_FLOOR matches. */
	p25: number | null
	p75: number | null
	best: number
	lowest: number
	/** Her finishing place, averaged, to one decimal. */
	averagePlace: number
	/** Matches where her points before bonuses were the most of her race's runners. */
	topOfThree: number
	/** The newest match she ran here, as its ISO moment. */
	lastPlayed: string
}

/** The fewest matches that show her percentiles (the header comment). */
export const PERCENTILE_FLOOR = 5

/** The map key for one veteran (`runnerKey`) in one race. */
export const statsKey = (runner: string, race: TrialsRaceKey): string => `${runner}:${race}`

function median(sorted: number[]): number {
	const middle = Math.floor(sorted.length / 2)
	return sorted.length % 2 === 1 ? sorted[middle] : Math.round((sorted[middle - 1] + sorted[middle]) / 2)
}

/** The p-th percentile (0 to 1) of ascending `sorted`, rounded to whole points (the header comment). */
export function percentile(sorted: number[], p: number): number {
	const at = (sorted.length - 1) * p
	const below = Math.floor(at)
	const above = Math.min(below + 1, sorted.length - 1)
	return Math.round(sorted[below] + (sorted[above] - sorted[below]) * (at - below))
}

/** Every veteran's figures in every race she ran, by `statsKey`. */
export function runnerStats(matches: StoredMatch[]): Map<string, RunnerStats> {
	const runs = new Map<string, { runner: string; importKey: number; race: TrialsRaceKey; scores: number[]; places: number[]; tops: number; last: string }>()
	for (const match of matches) {
		// Each race's highest base, for "top of her three".
		const topBase = new Map<TrialsRaceKey, number>()
		for (const runner of match.runners) topBase.set(runner.race, Math.max(topBase.get(runner.race) ?? 0, runner.base))
		for (const runner of match.runners) {
			if (runner.import_key == null) continue
			const who = runnerKey(runner.import_key, runner.card)
			const key = statsKey(who, runner.race)
			const run = runs.get(key) ?? { runner: who, importKey: runner.import_key, race: runner.race, scores: [], places: [], tops: 0, last: match.played_at }
			run.scores.push(runner.score)
			run.places.push(runner.place)
			if (runner.base === topBase.get(runner.race)) run.tops += 1
			if (match.played_at > run.last) run.last = match.played_at
			runs.set(key, run)
		}
	}
	const stats = new Map<string, RunnerStats>()
	for (const [key, run] of runs) {
		const sorted = [...run.scores].sort((a, b) => a - b)
		const total = sorted.reduce((sum, score) => sum + score, 0)
		stats.set(key, {
			key: run.runner,
			importKey: run.importKey,
			race: run.race,
			matches: sorted.length,
			average: Math.round(total / sorted.length),
			median: median(sorted),
			p25: sorted.length >= PERCENTILE_FLOOR ? percentile(sorted, 0.25) : null,
			p75: sorted.length >= PERCENTILE_FLOOR ? percentile(sorted, 0.75) : null,
			best: sorted[sorted.length - 1],
			lowest: sorted[0],
			averagePlace: Math.round((run.places.reduce((sum, place) => sum + place, 0) / run.places.length) * 10) / 10,
			topOfThree: run.tops,
			lastPlayed: run.last,
		})
	}
	return stats
}

/** What the board's "Match averages" switch adds up (the "receipt" on the board). */
export interface AverageSums {
	/** Each race's runners' averages added up, by race: the figure in that column's foot. */
	columns: Record<TrialsRaceKey, number>
	/** The five columns' sums added up: the figure in the pill beside the Team Rank. */
	team: number
}

/**
 * The board's sums with "Match averages" on: each column's runners' averages
 * added up, and the five columns added up for the team.
 *
 * It adds the ROUNDED averages, the ones the slots show, so a column's total
 * is always the three figures above it added up, to the point. Adding the
 * unrounded means could put the total one point off what a player adds by eye.
 *
 * Only the first `perRace` places count (a stored lineup can hold places the
 * account's class doesn't show), and a runner with no matches, or an empty
 * place, adds nothing.
 *
 * Worked example, the Long column of the 2026-12-16 canvas: Kitasan Black
 * 60,956, Tamamo Cross no matches, Gold Ship 58,957: 60,956 + 0 + 58,957 = 119,913.
 */
export function averageSums(
	races: TrialsRaces,
	perRace: number,
	averageOf: (slot: TrialsSlot, race: TrialsRace) => RunnerStats | null
): AverageSums {
	const columns = {} as Record<TrialsRaceKey, number>
	let team = 0
	for (const race of TRIALS_RACES) {
		let sum = 0
		for (const slot of races[race.key].slice(0, perRace)) {
			if (slot) sum += averageOf(slot, race)?.average ?? 0
		}
		columns[race.key] = sum
		team += sum
	}
	return { columns, team }
}

/** One of those sums as the board prints it: a dash when nobody in it has a match (a quiet week), since "0" reads as a score. */
export const sumText = (sum: number): string => (sum > 0 ? formatPoints(sum) : "–")

/** A veteran who ran a race before and is not one of its runners now: the race page's "Ran it before". */
export interface PastRunner {
	stats: RunnerStats
	/** Her row in the Collection, found by the game's id; null when she is no longer in it. */
	veteran: TrainedUma | null
	/** Her outfit, from her veteran, else from the newest stored match she ran (null if the site has no such uma). */
	uma: number | null
	/** The strategy she ran here in her newest stored match; null when that match's file didn't say. */
	style: TrialsStyle | null
}

/**
 * Everyone with figures in `race` who is not one of its runners now, best
 * average first (the list is there to compare, so the strongest leads); a tie
 * goes to the one who ran it most recently.
 *
 * `active` is the race's runners on the board's lineup, by `runnerKey`. A
 * veteran running ANOTHER race now still counts as having run this one.
 *
 * Her name and art come from her Collection row when she still has one, else
 * from the stored match (a veteran deleted from the Collection keeps her
 * figures, so she is still listed; the page just has no deck or parents for
 * her). Matches arrive newest first, so the first runner seen is the newest.
 */
export function pastRunners(
	stats: ReadonlyMap<string, RunnerStats>,
	matches: StoredMatch[],
	race: TrialsRaceKey,
	active: ReadonlySet<string>,
	/** The Collection's veterans by `runnerKey`. */
	veterans: ReadonlyMap<string, TrainedUma>
): PastRunner[] {
	const newest = new Map<string, StoredRunner>()
	for (const match of matches) {
		for (const runner of match.runners) {
			if (runner.race !== race || runner.import_key == null) continue
			const key = runnerKey(runner.import_key, runner.card)
			if (!newest.has(key)) newest.set(key, runner)
		}
	}
	const past: PastRunner[] = []
	for (const entry of stats.values()) {
		if (entry.race !== race || active.has(entry.key)) continue
		const veteran = veterans.get(entry.key) ?? null
		const last = newest.get(entry.key)
		past.push({ stats: entry, veteran, uma: veteran?.uma ?? last?.uma ?? null, style: last?.style || null })
	}
	return past.sort((a, b) => b.stats.average - a.stats.average || b.stats.lastPlayed.localeCompare(a.stats.lastPlayed))
}

/** One of her skills and how often it fired: "fired in 4 of 6". */
export interface SkillFire {
	skill: CatalogueSkill
	fired: number
	/** The stored matches with a replay she carried it in. */
	of: number
}

/**
 * Under this share of her matches a skill's line in "Skills fired" is red
 * (the team, 2026-12-19, notes/team-trials-plan-3.md item 15: colour by
 * percentile steps of 75, 50 and 25, or simply red for a skill that fires
 * in under half the matches). Percent. The three steps
 * were drawn first and did not read cleanly: between the game's brown and a
 * red that keeps 4.5:1 on the cream rows there is room for one clear colour,
 * not three, and neighbouring steps looked alike, day and night.
 */
const FIRES_LOW_UNDER = 50

/**
 * Whether a skill fires less than FIRES_LOW_UNDER percent of the matches she
 * carried it in. Exactly half is not low (10 of 20). Compared by
 * cross-multiplying, as `skillFires` sorts, so no division rounds the edge the
 * wrong way. Under PERCENTILE_FLOOR such matches it is never low: 1 of 2 is noise.
 */
export function firesLow({ fired, of }: Pick<SkillFire, "fired" | "of">): boolean {
	return of >= PERCENTILE_FLOOR && fired * 100 < FIRES_LOW_UNDER * of
}

/**
 * Sorts her own unique above every other skill; 0 between two that are both or
 * neither, so the caller's order decides. The unique is worth the most points,
 * so it keeps one place in every list, fired or not (the team, 2026-12-26).
 * By rarity: the copy of another uma's unique she inherited is a white skill
 * (rarity 1) and stays in the ordinary order, though it has the same name.
 */
export const uniqueFirst = (a: Pick<SkillFire, "skill">, b: Pick<SkillFire, "skill">): number =>
	Number(isUniqueSkill(b.skill)) - Number(isUniqueSkill(a.skill))

/**
 * Each veteran's skills with how often they fired, by `statsKey`, from the
 * server's tally (GET /team-trials/matches/skills). Her unique first
 * (`uniqueFirst`), then most often fired first, by share (4 of 6 above 5 of
 * 8); a tie keeps the order she carries them in. The tally lists every skill
 * she carried, so one that never fired is a row with 0. A skill the catalogue
 * does not know cannot be named and is left out, like the match review's.
 */
export function skillFires(tally: TrialsSkillTally, skillsByGameId: ReadonlyMap<number, CatalogueSkill>): Map<string, SkillFire[]> {
	const fires = new Map<string, SkillFire[]>()
	for (const entry of tally.runners) {
		const rows = entry.skills.flatMap(([id, fired, of]) => {
			const skill = skillsByGameId.get(id)
			return skill && of > 0 ? [{ skill, fired, of }] : []
		})
		// Array.sort is stable, so equal shares keep her order. Shares compared by cross-multiplying, no division.
		rows.sort((a, b) => uniqueFirst(a, b) || b.fired * a.of - a.fired * b.of)
		fires.set(statsKey(runnerKey(entry.import_key, entry.card), entry.race), rows)
	}
	return fires
}
