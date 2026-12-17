/**
 * A runner's figures over many stored matches (notes/team-trials-plan-2.md,
 * "Statistics over many matches"): how she did in one race across every
 * match the account stored.
 *
 * KEYED BY VETERAN AND RACE, NEVER BY SLOT. A lineup changes, and "Dirt 2"
 * next month is someone else. The key is the game's own id for the veteran
 * (`import_key`), so a re-import that brings her back as a new Collection row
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
 * "Top of her three" compares points BEFORE bonuses (`base`), because the
 * Ace's own bonus would otherwise hand her the top almost every time. A tie
 * for the top counts for each runner in it.
 *
 * Pure: no React, no fetch, no clock.
 */

import type { StoredMatch, TrialsRaceKey } from "../types/teamTrials"

export interface RunnerStats {
	importKey: number
	race: TrialsRaceKey
	matches: number
	/** Her points as the game shows them. Rounded to whole points. */
	average: number
	median: number
	best: number
	lowest: number
	/** Her finishing place, averaged, to one decimal. */
	averagePlace: number
	/** Matches where her points before bonuses were the most of her race's runners. */
	topOfThree: number
	/** The newest match she ran here, as its ISO moment. */
	lastPlayed: string
}

/** The map key for one veteran in one race. */
export const statsKey = (importKey: number, race: TrialsRaceKey): string => `${importKey}:${race}`

function median(sorted: number[]): number {
	const middle = Math.floor(sorted.length / 2)
	return sorted.length % 2 === 1 ? sorted[middle] : Math.round((sorted[middle - 1] + sorted[middle]) / 2)
}

/** Every veteran's figures in every race she ran, by `statsKey`. */
export function runnerStats(matches: StoredMatch[]): Map<string, RunnerStats> {
	const runs = new Map<string, { importKey: number; race: TrialsRaceKey; scores: number[]; places: number[]; tops: number; last: string }>()
	for (const match of matches) {
		// Each race's highest base, for "top of her three".
		const topBase = new Map<TrialsRaceKey, number>()
		for (const runner of match.runners) topBase.set(runner.race, Math.max(topBase.get(runner.race) ?? 0, runner.base))
		for (const runner of match.runners) {
			if (runner.import_key == null) continue
			const key = statsKey(runner.import_key, runner.race)
			const run = runs.get(key) ?? { importKey: runner.import_key, race: runner.race, scores: [], places: [], tops: 0, last: match.played_at }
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
			importKey: run.importKey,
			race: run.race,
			matches: sorted.length,
			average: Math.round(total / sorted.length),
			median: median(sorted),
			best: sorted[sorted.length - 1],
			lowest: sorted[0],
			averagePlace: Math.round((run.places.reduce((sum, place) => sum + place, 0) / run.places.length) * 10) / 10,
			topOfThree: run.tops,
			lastPlayed: run.last,
		})
	}
	return stats
}
