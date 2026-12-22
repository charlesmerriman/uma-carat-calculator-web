/**
 * The Weekly log's rules: which week a moment belongs to, and what adding a
 * match does to a week's row.
 *
 * A Team Trials week turns on MONDAY AT 15:00 UTC, and the log names a week
 * by that Monday's date. Worked examples (the same ones the API's helper is
 * tested with, backend team_trials_weeks.py):
 *
 *   Wed 2026-12-16 12:00 UTC  ->  "2026-12-14"   (two days into the week)
 *   Mon 2026-12-14 15:00 UTC  ->  "2026-12-14"   (the reset itself opens it)
 *   Mon 2026-12-14 14:59 UTC  ->  "2026-12-07"   (a minute early: last week still)
 *   Sun 2026-12-20 23:00 UTC  ->  "2026-12-14"
 *
 * A row holds a week's BEST match, because only the best counts toward the
 * class. So adding a match always counts it, and replaces the row's figures
 * only when it beat them.
 */

import type { TeamTrialsRules, TrialsWeek, TrialsWeekEnd, TrialsWeekInput } from "../types/teamTrials"
import { addUtcDays, startOfUtcDay } from "./utcDates"

const RESET_HOUR_UTC = 15
const MS_PER_HOUR = 3_600_000
/** A match is five races. */
export const RACES_PER_MATCH = 5
/** The API's ceilings (models/team_trials.py). */
export const MATCH_SCORE_MAX = 9_999_999
const WEEK_MATCHES_MAX = 999

const pad = (value: number) => String(value).padStart(2, "0")
const isoDay = (date: Date) => `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`

/** The Monday ("2026-12-14") whose 15:00 UTC reset opened the week `moment` falls in. */
export function weekStart(moment: Date): string {
	// Slide the clock back by the reset hour, so the week turns at midnight
	// and plain calendar arithmetic is right: Monday 14:59 becomes Sunday.
	const day = startOfUtcDay(new Date(moment.getTime() - RESET_HOUR_UTC * MS_PER_HOUR))
	// getUTCDay(): Sunday 0, Monday 1 ... Saturday 6. Days since Monday:
	const sinceMonday = (day.getUTCDay() + 6) % 7
	return isoDay(addUtcDays(day, -sinceMonday))
}

/** `count` weeks ending with `thisWeek`, newest first: what "Add a match" offers. */
export function recentWeeks(thisWeek: string, count: number): string[] {
	const [year, month, day] = thisWeek.split("-").map(Number)
	const monday = new Date(Date.UTC(year, month - 1, day))
	return Array.from({ length: count }, (_, back) => isoDay(addUtcDays(monday, -7 * back)))
}

/** One match as the player (or a match file) reports it. */
export interface LoggedMatch {
	score: number
	racesWon: number | null
	topUma: number | null
	topScore: number | null
	/** The class it was played in. Kept only when the week has none yet. */
	className: string
}

/**
 * The week's row after one more match. `week` is the row as it stands, or
 * null for a week with nothing logged.
 *
 * A match that ties the best changes nothing but the count: the first match
 * to reach a score keeps the row.
 */
export function addMatch(week: TrialsWeek | null, match: LoggedMatch): TrialsWeekInput {
	const fromMatch = { best_score: match.score, races_won: match.racesWon, top_uma: match.topUma, top_score: match.topScore }
	if (!week) return { ...fromMatch, class_name: match.className, matches: 1, ended: "" }
	const best = match.score > week.best_score
		? fromMatch
		: { best_score: week.best_score, races_won: week.races_won, top_uma: week.top_uma, top_score: week.top_score }
	return {
		...best,
		class_name: week.class_name || match.className,
		matches: Math.min(WEEK_MATCHES_MAX, week.matches + 1),
		ended: week.ended,
	}
}

/**
 * A row as a save sends it: itself, bar the two fields the server owns, and
 * bar its note. A save without the note keeps the stored one, so how the week
 * ended can be picked while its note is still being typed (and saved on its
 * own) without one save undoing the other. The note's own save, and Undo,
 * add it back.
 */
export function weekInput(week: TrialsWeek): TrialsWeekInput {
	return {
		class_name: week.class_name,
		best_score: week.best_score,
		races_won: week.races_won,
		matches: week.matches,
		top_uma: week.top_uma,
		top_score: week.top_score,
		ended: week.ended,
	}
}

/** The class's number ("Class 6" is 6; the calculator's "Class 5.5" is 5). Null when there is none. */
export function classNumber(className: string | null | undefined): number | null {
	const match = className ? /(\d+)/.exec(className) : null
	return match ? Number(match[1]) : null
}

/**
 * The account's class by the GAME's name, picked from the game's own classes
 * (`classNames`, "Class 1" ... "Class 6"): the calculator's "Class 5.5" is
 * Class 5 here. "" when the account has none.
 */
export function gameClassName(className: string | null | undefined, classNames: string[]): string {
	const own = classNumber(className)
	return own != null ? classNames.find((name) => classNumber(name) === own) ?? "" : ""
}

/** The game's classes by name, lowest first: "Class 1" ... "Class 6". */
export function gameClassNames(rules: Pick<TeamTrialsRules, "classes">): string[] {
	return rules.classes.map((entry) => entry.team_class).sort((a, b) => a - b).map((number) => `Class ${number}`)
}

/** The class the account plays in, by the calculator's name ("Class 5.5"); null when none is set. */
export function accountClassName(ranks: ReadonlyArray<{ id: number; name: string }>, stats: { team_trials_rank: number | null } | null): string | null {
	return ranks.find((rank) => rank.id === stats?.team_trials_rank)?.name ?? null
}

/**
 * How a week ended, in words: "Stayed in Class 6", "Up to Class 6", "Down to
 * Class 5". `class_name` is the class the week was PLAYED in, so a move names
 * the class next to it. Without a class the move is told on its own.
 */
export function weekEndText(end: Exclude<TrialsWeekEnd, "">, className: string): string {
	const played = classNumber(className)
	if (played == null) return { up: "Moved up", stayed: "Stayed", down: "Moved down" }[end]
	if (end === "stayed") return `Stayed in Class ${played}`
	return end === "up" ? `Up to Class ${played + 1}` : `Down to Class ${played - 1}`
}

/**
 * The ways a week in `className` can have ended. The top class cannot move
 * up and the bottom one cannot move down; `top` is the game's highest class.
 */
export function weekEndChoices(className: string, top: number): Array<Exclude<TrialsWeekEnd, "">> {
	const played = classNumber(className)
	const choices: Array<Exclude<TrialsWeekEnd, "">> = []
	if (played == null || played < top) choices.push("up")
	choices.push("stayed")
	if (played == null || played > 1) choices.push("down")
	return choices
}

/** The list with one row saved into it, still newest first. */
export function withWeek(weeks: TrialsWeek[], saved: TrialsWeek): TrialsWeek[] {
	return [...weeks.filter((week) => week.week_start !== saved.week_start), saved].sort((a, b) => b.week_start.localeCompare(a.week_start))
}
