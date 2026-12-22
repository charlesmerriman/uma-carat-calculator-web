/**
 * Which stored matches the page's figures are over: all of them, or the last
 * few Team Trials weeks (notes/team-trials-plan-4.md, U5; the team,
 * 2026-12-21: a runner's form shifts as the team around her changes, and
 * deleting old weeks was the only way to see her recent figures alone).
 *
 * WEEKS, NOT DAYS. "This week" is the Team Trials week running now, "Last 2
 * weeks" that one and the one before, and so on. A week turns on Monday at
 * 15:00 UTC and is named by that Monday (utils/teamTrialsWeeks.ts, the one
 * rule); every stored match arrives with its own `week_start`. Worked
 * example, the running week being "2026-12-14":
 *
 *   This week      from 2026-12-14
 *   Last 2 weeks   from 2026-12-07
 *   Last 4 weeks   from 2026-11-23
 *   All matches    no start (null)
 *
 * ONE START FOR BOTH FIGURES. The averages are worked out here, from the
 * narrowed list; how often a skill fired is the server's tally, which takes
 * the same start as `?since=`. The planner works it out once and gives it to
 * both, so the two are always over the same matches.
 *
 * Pure: no React, no storage (services/trialsWindowStore.ts), no clock.
 */

import type { StoredMatch } from "../types/teamTrials"
import { recentWeeks } from "./teamTrialsWeeks"

export type TrialsWindow = "all" | "weeks4" | "weeks2" | "week"

/** The choices as the page offers them, widest first. `weeks` counts the running one; null is every match. */
export const TRIALS_WINDOWS: ReadonlyArray<{ value: TrialsWindow; label: string; weeks: number | null }> = [
	{ value: "all", label: "All matches", weeks: null },
	{ value: "weeks4", label: "Last 4 weeks", weeks: 4 },
	{ value: "weeks2", label: "Last 2 weeks", weeks: 2 },
	{ value: "week", label: "This week", weeks: 1 },
]

/** The Monday ("2026-12-07") of the first week the choice covers, or null for every match. */
export function windowSince(window: TrialsWindow, thisWeek: string): string | null {
	const weeks = TRIALS_WINDOWS.find((choice) => choice.value === window)?.weeks
	return weeks ? recentWeeks(thisWeek, weeks)[weeks - 1] : null
}

/** The matches of the weeks from `since` on, in the order they came; all of them for null. */
export function matchesSince(matches: StoredMatch[], since: string | null): StoredMatch[] {
	// Both are "YYYY-MM-DD", which sorts as text the way it sorts as a date.
	return since === null ? matches : matches.filter((match) => match.week_start >= since)
}
