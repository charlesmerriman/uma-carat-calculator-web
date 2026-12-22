import { describe, expect, it } from "vitest"
import type { StoredMatch } from "../types/teamTrials"
import { weekStart } from "../utils/teamTrialsWeeks"
import { TRIALS_WINDOWS, matchesSince, windowSince, type TrialsWindow } from "../utils/teamTrialsWindow"

/** Which stored matches each choice keeps (utils/teamTrialsWindow.ts), the running week being 2026-12-14's. */
const THIS_WEEK = "2026-12-14"

/** A stored match as the API sends it: `week_start` comes from when it was played, by the week's one rule. */
const played = (played_at: string): StoredMatch => ({
	id: Date.parse(played_at), played_at, week_start: weekStart(new Date(played_at)), score: 1, victory: 0,
	races_won: 0, won_races: [], support: 0, class_name: "", runners: [],
})
const kept = (window: TrialsWindow, matches: StoredMatch[]) => matchesSince(matches, windowSince(window, THIS_WEEK)).map((match) => match.played_at)

describe("the choice of recent matches", () => {
	it("is All matches, Last 4 weeks, Last 2 weeks and This week, the running week counted", () => {
		expect(TRIALS_WINDOWS.map(({ value, label }) => [label, windowSince(value, THIS_WEEK)])).toEqual([
			["All matches", null],
			["Last 4 weeks", "2026-11-23"],
			["Last 2 weeks", "2026-12-07"],
			["This week", "2026-12-14"],
		])
	})

	it("counts back across a year's end", () => {
		expect(windowSince("weeks4", "2027-01-11")).toBe("2026-12-21")
	})

	it("turns the week on Monday at 15:00 UTC, for each choice", () => {
		const newest = "2026-12-16T09:00:00Z"
		const edges: Array<[TrialsWindow, string]> = [["week", "2026-12-14"], ["weeks2", "2026-12-07"], ["weeks4", "2026-11-23"]]
		for (const [window, monday] of edges) {
			const opens = `${monday}T15:00:00Z`
			// A minute before the reset is still the week before, though it is the same Monday.
			expect(kept(window, [played(newest), played(opens), played(`${monday}T14:59:00Z`)])).toEqual([newest, opens])
		}
	})

	it("keeps every match, in the order it came, for All matches", () => {
		const all = ["2026-12-16T09:00:00Z", "2026-10-01T09:00:00Z", "2024-01-01T09:00:00Z"]
		expect(kept("all", all.map(played))).toEqual(all)
	})

	it("is empty for a week with nothing in it", () => {
		expect(kept("week", [played("2026-12-10T09:00:00Z")])).toEqual([])
		expect(kept("weeks2", [])).toEqual([])
	})
})
