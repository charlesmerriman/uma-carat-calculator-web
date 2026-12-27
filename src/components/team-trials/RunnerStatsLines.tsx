/**
 * One runner's figures over the account's stored matches, in one race
 * (utils/teamTrialsStats.ts): her match count (the heading), average, best, 75th percentile,
 * median, 25th percentile, lowest (a ladder, top down), her average place, how
 * often her points before bonuses were the most of the player's runners in
 * the race ("Your top scorer"; a tester couldn't tell what "Top of race"
 * meant, 2026-12-19), and how often each of her skills fired ("4 of 6", over
 * the matches with a replay she carried it in).
 * A runner carries 13 to 15 skills, which pushed her deck a screen down on a
 * phone, so the list shows its first FIRES_SHOWN lines and folds the
 * rest behind "+9", which opens them in place.
 *
 * HER OWN UNIQUE IS THE FIRST LINE, always, even at "0 of 8" (the team,
 * 2026-12-26: it matters most to her score). The rest are most often fired
 * first (`skillFires`).
 *
 * A SKILL THAT FIRES IN UNDER HALF her matches is red, its name and its "N
 * of M" (the team, 2026-12-19; `firesLow` says why one colour and not the
 * suggested 75/50/25 steps). Text only, never a fill. Under PERCENTILE_FLOOR matches
 * nothing is red: 1 of 2 is noise.
 *
 * THE FOLD NEVER HIDES A RED LINE (owner, 2026-12-20): the list keeps its
 * order, the first FIRES_SHOWN show, every red line after them shows, and
 * "+N" stands where the rest were, folding only those. Below her unique the
 * list is most fired first, so the red lines are its tail and "+N" sits
 * between the top and them. When nothing (or one line) would fold, there is no "+N".
 *
 * A percentile under PERCENTILE_FLOOR matches is a dash: the line stays, so
 * the runners' columns keep their lines level, and a dash says "not yet"
 * without a sentence.
 *
 * TWO ROWS OF THE COLUMN'S GRID: the figures (`g-lane__runs`) and the skills
 * (`g-lane__fired`), so in a row of columns the three "N matches" start on one
 * line and so do the skill lists (RacePage.tsx, KitRows).
 *
 * Self-contained on purpose. It sat in the slot window first and moved, as it
 * was, to each runner's column on the race page per distance (RacePage.tsx;
 * notes/team-trials-plan-2.md, PR 4) when that page replaced the window. It reads
 * nothing but its props: the caller looks her figures up by the game's id
 * for the veteran and the race, never by slot.
 */

import { useState } from "react"
import { firesLow, type RunnerStats, type SkillFire } from "../../utils/teamTrialsStats"
import { formatPoints } from "../../utils/teamTrialsRating"

function Line({ name, value, low }: { name: string; value: string; low?: boolean }) {
	return (
		<li data-fire={low ? "low" : undefined}>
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
	/** Her skills, her unique first and then the most often fired; null while they load or with no replay of hers. */
	fires: SkillFire[] | null
}) {
	const [open, setOpen] = useState(false)
	// Her unique, then most often fired first (skillFires), so the fold keeps the top of the list;
	// past it, only the lines that are not red fold away.
	const hidden = fires ? fires.filter((row, index) => index >= FIRES_SHOWN && !firesLow(row)) : []
	const folded = !open && hidden.length > 1
	const hiddenIds = new Set(folded ? hidden.map((row) => row.skill.id) : [])
	// "+N" takes the place of the first folded line, so opening it fills the gap where it stood.
	const moreAt = folded && fires ? fires.indexOf(hidden[0]) : -1
	return (
		<>
			<div className="g-lane__runs">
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
						<Line name="Your top scorer" value={`${stats.topOfThree} of ${stats.matches}`} />
					</ul>
				)}
			</div>
			{stats && fires && fires.length > 0 && (
				<div className="g-lane__fired">
					<h3 className="g-sub">Skills fired</h3>
					<ul className="g-lines g-lines--offer">
						{fires.map((row, index) =>
							!hiddenIds.has(row.skill.id) ? (
								<Line key={row.skill.id} name={row.skill.name} value={`${row.fired} of ${row.of}`} low={firesLow(row)} />
							) : index === moreAt ? (
								<li key="more" className="g-lines__more">
									<button type="button" aria-label={`+${hidden.length} more skills`} onClick={() => setOpen(true)}>
										+{hidden.length}
									</button>
								</li>
							) : null
						)}
					</ul>
				</div>
			)}
		</>
	)
}
