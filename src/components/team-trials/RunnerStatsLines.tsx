/**
 * One runner's figures over the account's stored matches, in one race
 * (utils/teamTrialsStats.ts): her match count (the heading), average, best, 75th percentile,
 * median, 25th percentile, lowest (a ladder, top down), her average place, how
 * often her points before bonuses topped her race, and how often each of her
 * skills fired ("4 of 6", over the matches with a replay she carried it in).
 * A runner carries 13 to 15 skills, which pushed her deck a screen down on a
 * phone, so the list shows the FIRES_SHOWN most often fired and folds the
 * rest behind "+9", which opens them in place.
 *
 * A percentile under PERCENTILE_FLOOR matches is a dash: the line stays, so
 * the runners' columns keep their lines level, and a dash says "not yet"
 * without a sentence.
 *
 * Self-contained on purpose. It sat in the slot window first and moved, as it
 * was, to each runner's column on the race page per distance (RacePage.tsx;
 * notes/team-trials-plan-2.md, PR 4) when that page replaced the window. It reads
 * nothing but its props: the caller looks her figures up by the game's id
 * for the veteran and the race, never by slot.
 */

import { useState } from "react"
import type { RunnerStats, SkillFire } from "../../utils/teamTrialsStats"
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

/** The skills shown before the fold. A fold of one would save nothing, so up to one more shows whole. */
const FIRES_SHOWN = 5

/** A figure, or the en dash an empty cell gets (copy.md). */
const pointsOr = (points: number | null) => (points == null ? "–" : formatPoints(points))

export function RunnerStatsLines({ stats, fires }: {
	/** Her figures in this race; null when no stored match has her in it. */
	stats: RunnerStats | null
	/** Her skills, most often fired first; null while they load or with no replay of hers. */
	fires: SkillFire[] | null
}) {
	const [open, setOpen] = useState(false)
	// Most often fired first (skillFires), so the fold keeps the top of the list.
	const folded = !open && fires != null && fires.length > FIRES_SHOWN + 1
	const shown = fires && folded ? fires.slice(0, FIRES_SHOWN) : fires
	return (
		<>
			{/* The count is the heading ("8 matches"), so no line repeats it. */}
			<h3 className="g-sub">{stats ? (stats.matches === 1 ? "1 match" : `${stats.matches} matches`) : "No matches"}</h3>
			{stats && (
				<ul className="g-lines g-lines--offer">
					<Line name="Average" value={formatPoints(stats.average)} />
					<Line name="Best" value={formatPoints(stats.best)} />
					<Line name="75th percentile" value={pointsOr(stats.p75)} />
					<Line name="Median" value={formatPoints(stats.median)} />
					<Line name="25th percentile" value={pointsOr(stats.p25)} />
					<Line name="Lowest" value={formatPoints(stats.lowest)} />
					<Line name="Average place" value={String(stats.averagePlace)} />
					<Line name="Top of race" value={`${stats.topOfThree} of ${stats.matches}`} />
				</ul>
			)}
			{stats && fires && fires.length > 0 && (
				<>
					<h3 className="g-sub">Skills fired</h3>
					<ul className="g-lines g-lines--offer">
						{shown?.map((row) => (
							<Line key={row.skill.id} name={row.skill.name} value={`${row.fired} of ${row.of}`} />
						))}
						{folded && (
							<li className="g-lines__more">
								<button type="button" aria-label={`+${fires.length - FIRES_SHOWN} more skills`} onClick={() => setOpen(true)}>
									+{fires.length - FIRES_SHOWN}
								</button>
							</li>
						)}
					</ul>
				</>
			)}
		</>
	)
}
