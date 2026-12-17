/**
 * One runner's figures over the account's stored matches, in one race
 * (utils/teamTrialsStats.ts): matches, average, median, best, lowest, her
 * average place, and how often her points before bonuses topped her race.
 *
 * Self-contained on purpose. It sat in the slot window first and moved, as it
 * was, to each runner's column on the race page per distance (RacePage.tsx;
 * notes/team-trials-plan-2.md, PR 4) when that page replaced the window. It reads
 * nothing but its one prop: the caller looks her figures up by the game's id
 * for the veteran and the race, never by slot.
 */

import type { RunnerStats } from "../../utils/teamTrialsStats"
import { formatPoints } from "../../utils/teamTrialsRating"

function Line({ name, value }: { name: string; value: string }) {
	return (
		<li>
			<span className="g-lines__text">
				<b>{name}</b>
			</span>
			<em>{value}</em>
		</li>
	)
}

export function RunnerStatsLines({ stats }: {
	/** Her figures in this race; null when no stored match has her in it. */
	stats: RunnerStats | null
}) {
	return (
		<>
			{/* The count is the heading ("8 matches"), so no line repeats it. */}
			<h3 className="g-sub">{stats ? (stats.matches === 1 ? "1 match" : `${stats.matches} matches`) : "No matches"}</h3>
			{stats && (
				<ul className="g-lines g-lines--offer">
					<Line name="Average" value={formatPoints(stats.average)} />
					<Line name="Median" value={formatPoints(stats.median)} />
					<Line name="Best" value={formatPoints(stats.best)} />
					<Line name="Lowest" value={formatPoints(stats.lowest)} />
					<Line name="Average place" value={String(stats.averagePlace)} />
					<Line name="Top of race" value={`${stats.topOfThree} of ${stats.matches}`} />
				</ul>
			)}
		</>
	)
}
