/**
 * What the Team Trials share picture says beyond the lineup itself
 * (share/LineupPicture.tsx; notes/team-trials-plan-3.md, T6): the figures from
 * the account's stored matches, and how last week ended.
 *
 * WHY FIGURES (Daptrius, 2026-12-19): a picture is posted to get advice, to
 * give it, or to gloat, and a lineup alone says nothing about how it does. So
 * the picture carries each runner's average in her race, each race's averages
 * added up, and the five races added up for the team: the board's "Match
 * averages" sums (teamTrialsStats.ts, `averageSums`), so the picture and the
 * board agree to the point.
 *
 * A FIGURE ONLY WHERE THE DATA EXISTS. The picture travels without the board's
 * context, so it never shows a sum it can't stand behind:
 *
 *   - a runner shows her average when her veteran has stored matches in that
 *     race. On the Goal only a veteran run as she is counts: a planned runner
 *     has no matches, and a Stronger one is a new career her old matches
 *     don't speak for.
 *   - a race shows its total only when every runner in it has an average. One
 *     without would make the total a part of the race passed off as all of it.
 *   - the team shows its total only when all five races have one.
 *
 * Worked example, Mile with three runners at 76,527, 61,204 and 58,950: the
 * total is 196,681. Swap the third for a planned runner and Mile shows the
 * first two's averages and no total, and the team shows none either.
 *
 * THE MATCH COUNT is said once, on the team's line: the number of matches
 * most runners' averages are over (a tie goes to the larger). A runner whose
 * average is over a different number says hers under her figure, since "the
 * average" means something else for her. A label appears once per view
 * (copy.md), so the common count is never repeated under each runner.
 *
 *   Fourteen runners over 11 matches and one, swapped in on Thursday, over 4:
 *   the team's line says "11 match average", and only the newcomer carries
 *   "4 match average". Seven over 11 and seven over 4, plus one over 2: the
 *   tie goes to 11, and the eight others each say their own.
 *
 * Pure: no React, no fetch, no clock (the caller passes the picture's date).
 */

import type { TrialsRaceKey, TrialsRaces, TrialsSlot, TrialsWeek, TrialsWeekEnd } from "../types/teamTrials"
import { slotSubject, type TrialsBook } from "./teamTrialsLineup"
import { TRIALS_RACES } from "./teamTrialsRating"
import { averageSums, statsKey, type RunnerStats } from "./teamTrialsStats"
import { classNumber, weekStart } from "./teamTrialsWeeks"
import { addUtcDays } from "./utcDates"

/** One runner's figure: her average in her race and the matches it is over. */
export interface PictureRunner {
	average: number
	matches: number
}

export interface PictureFigures {
	/** Each runner's figure by place (`placeKey`); a place with none is absent. */
	runners: Map<string, PictureRunner>
	/** Each race's averages added up, for a race whose every runner has one. */
	races: Partial<Record<TrialsRaceKey, number>>
	/** The five races added up, when all five have a total; else null. */
	team: number | null
	/**
	 * The match count most runners' averages are over (a tie: the larger), said
	 * once on the team's line; a runner whose `matches` differs says her own.
	 */
	matches: number
}

/** A place's key in `PictureFigures.runners`: "mile:0" is Mile's Ace. */
export const placeKey = (race: TrialsRaceKey, index: number): string => `${race}:${index}`

/**
 * The picture's figures for one lineup, or null when no runner in it has any
 * (a player with no stored matches gets the picture without figures).
 * `stats` is `runnerStats` over the account's stored matches.
 */
export function pictureFigures({ races, perRace, goal, book, stats }: {
	races: TrialsRaces
	perRace: number
	/** The Goal lineup: only veterans run as they are have figures (the header). */
	goal: boolean
	book: TrialsBook
	stats: ReadonlyMap<string, RunnerStats>
}): PictureFigures | null {
	const statsOf = (slot: TrialsSlot, race: TrialsRaceKey): RunnerStats | null => {
		const subject = slotSubject(slot, book)
		if (!subject.veteran || (goal && subject.kind !== "veteran")) return null
		const key = subject.veteran.import_key
		return key != null ? stats.get(statsKey(key, race)) ?? null : null
	}

	const runners = new Map<string, PictureRunner>()
	const complete = new Set<TrialsRaceKey>()
	for (const race of TRIALS_RACES) {
		const filled = races[race.key].slice(0, perRace).flatMap((slot, index) => (slot ? [{ slot, index }] : []))
		let all = filled.length > 0
		for (const { slot, index } of filled) {
			const found = statsOf(slot, race.key)
			if (found) runners.set(placeKey(race.key, index), { average: found.average, matches: found.matches })
			else all = false
		}
		if (all) complete.add(race.key)
	}
	if (runners.size === 0) return null

	// The board's own sums, so the two agree to the point (rounded averages added up).
	const sums = averageSums(races, perRace, (slot, race) => statsOf(slot, race.key))
	const raceTotals: Partial<Record<TrialsRaceKey, number>> = {}
	for (const race of complete) raceTotals[race] = sums.columns[race]
	return {
		runners,
		races: raceTotals,
		team: complete.size === TRIALS_RACES.length ? sums.team : null,
		matches: commonCount(runners.values()),
	}
}

/** The match count most runners share; a tie goes to the larger count (the header). */
function commonCount(runners: Iterable<PictureRunner>): number {
	const tally = new Map<number, number>()
	for (const { matches } of runners) tally.set(matches, (tally.get(matches) ?? 0) + 1)
	let best = 0
	let most = 0
	for (const [matches, n] of tally) {
		if (n > most || (n === most && matches > best)) {
			best = matches
			most = n
		}
	}
	return best
}

/**
 * How the player's last finished week ended, for the game's end-of-week banner
 * on the picture, or null to show none.
 *
 * Shown only when it is true for the picture: the week is the one right
 * before the week `now` falls in (an older result is not "last week" any more),
 * the player logged how it ended, and the class it ended in is the class the
 * picture shows (the class the week was played in, moved up or down a step).
 *
 * Worked example: the picture made on Sat 2026-12-19, this week opened Mon
 * 2026-12-14, so last week is "2026-12-07". Its row says Class 5, "up": it
 * ended in Class 6, so a Class 6 picture gets CLASS PROMOTION! and a Class 5
 * one gets nothing.
 */
export function lastWeekEnd(weeks: readonly TrialsWeek[], className: string | null, now: Date): Exclude<TrialsWeekEnd, ""> | null {
	const shown = classNumber(className)
	if (shown == null) return null
	const [year, month, day] = weekStart(now).split("-").map(Number)
	const last = addUtcDays(new Date(Date.UTC(year, month - 1, day)), -7).toISOString().slice(0, 10)
	const week = weeks.find((entry) => entry.week_start === last)
	if (!week || !week.ended) return null
	const played = classNumber(week.class_name)
	if (played == null) return null
	const endedIn = played + (week.ended === "up" ? 1 : week.ended === "down" ? -1 : 0)
	return endedIn === shown ? week.ended : null
}
