/**
 * One place on the board: her round portrait with its pins, her name, what
 * she adds to Team Rank here, and her three letters for this race.
 *
 * What the figure row says, by what the slot is:
 *
 *   a veteran            her rating; "of 17,611" beside it when a letter costs her
 *   a veteran, no score  "No score" (a hand entry): she counts 0, like a plan
 *   a plan, current      0, and "target 19,500" when she has one
 *   a plan or stronger,  her target's rating, since the Goal counts targets;
 *   goal                 a stronger runner with no target counts her evaluation
 *
 * With the board's "Match averages" switch on, the row says instead what
 * she scored here on average over the account's stored matches, as one line
 * of a receipt: how many matches on the left ("4 matches"), her average on the
 * right ("49,750"), so the column's averages and the sum in its foot share one
 * right edge (TrialsBoard.tsx, teamTrials.css "Match averages: the receipt").
 * A runner with no matches reads "No matches" with nothing on the right. The
 * figures come in as `average`, looked up by the planner; the slot only draws
 * them. While averages show, the Goal's change ("+1,200") is left off the row:
 * it is a change in rating, which would read as a change in her average, and
 * the slot's green tint still marks it.
 *
 * The row and the letters keep their height when empty, so the five columns
 * stay level whatever each slot holds.
 */

import type { TeamTrialsRules, TrialsSlot as Slot } from "../../types/teamTrials"
import { slotRating, slotSubject, type TrialsBook } from "../../utils/teamTrialsLineup"
import { formatPoints, styleLabel, type TrialsRace } from "../../utils/teamTrialsRating"
import type { RunnerStats } from "../../utils/teamTrialsStats"
import { gradeLabel } from "../../utils/veteranGrade"
import { AptitudeRow } from "./gamePieces"
import { EmptyPortrait, RoundPortrait } from "./RoundPortrait"
import { useTrialsGuest } from "./trialsGuest"

export function TrialsSlot({ rules, book, race, index, slot, goal, shared, change, average, onOpen }: {
	rules: TeamTrialsRules
	book: TrialsBook
	race: TrialsRace
	index: number
	slot: Slot | null
	/** The Goal lineup is showing: targets count. */
	goal: boolean
	/** Another of this race's runners is on her strategy. */
	shared: boolean
	/** On the Goal: what this slot changes against the Current lineup's ("+1,200", "Changed"), or null. */
	change?: string | null
	/** With match averages on: her figures in this race, or null for none. Undefined draws her usual figure. */
	average?: RunnerStats | null
	onOpen: () => void
}) {
	// A guest has no veterans, so an empty place asks for a runner.
	const guest = useTrialsGuest()
	if (!slot) {
		return (
			<li>
				<button type="button" className="g-slot" aria-label={`${race.label} slot ${index + 1}, empty`} onClick={onOpen}>
					<EmptyPortrait ace={index === 0} />
					<span className="g-name">{guest ? "Add a runner" : "Add a veteran"}</span>
					<span className="g-figrow" />
					<span className="g-apts" />
				</button>
			</li>
		)
	}

	const subject = slotSubject(slot, book)
	const name = subject.uma?.name ?? "Unknown uma"
	const counted = slotRating(rules, slot, race, book, goal)
	const showsTarget = goal && subject.kind !== "veteran"

	let figure: React.ReactNode
	let beside: React.ReactNode = null
	// "No target yet": a plan without one, or a stronger runner with neither a
	// target nor an evaluation to fall back on (subject.goalScore).
	if (subject.kind === "plan" ? subject.target == null : showsTarget && subject.goalScore == null) {
		figure = <small>No target yet</small>
	} else if (subject.kind !== "plan" && subject.score == null && !showsTarget) {
		figure = <small>No score</small>
	} else {
		figure = <b>{formatPoints(counted)}</b>
		if (subject.kind === "plan" && !goal) beside = <small>target {formatPoints(subject.target ?? 0)}</small>
		else if (!showsTarget && subject.score != null && counted < subject.score) beside = <small>of {formatPoints(subject.score)}</small>
	}

	return (
		<li>
			<button
				type="button"
				className="g-slot"
				data-changed={change ? "" : undefined}
				aria-label={`${race.label} slot ${index + 1}: ${name}, ${styleLabel(slot.style)}`}
				onClick={onOpen}
			>
				<RoundPortrait
					src={subject.uma?.portrait ?? subject.uma?.image}
					trained={subject.uma?.trained_icon}
					ace={index === 0}
					grade={subject.veteran ? gradeLabel(subject.veteran.rank_grade) : null}
					style={slot.style}
					tag={subject.kind === "plan" ? "planned" : subject.kind === "stronger" ? "stronger" : undefined}
					plan={subject.kind === "plan"}
					shared={shared}
				/>
				<span className="g-name" title={name}>
					{name}
				</span>
				{average !== undefined ? (
					// The receipt's line: the count first, the average last, pushed apart to the
					// row's two edges. With no matches the empty <b> keeps the line's two-part
					// shape, so the narrower widths' rules (count under, count hidden) place
					// "No matches" where a count would sit. The rating change is left off (header).
					<span className="g-figrow" data-average="">
						{average ? (
							<>
								<small>{average.matches === 1 ? "1 match" : `${average.matches} matches`}</small>
								<b>{formatPoints(average.average)}</b>
							</>
						) : (
							<>
								<small data-none="">No matches</small>
								<b aria-hidden="true" />
							</>
						)}
					</span>
				) : (
					<span className="g-figrow">
						<span className="g-fig">
							{figure}
							{(beside || change) && (
								<span className="g-fig__x">
									{beside}
									{change && <em className={change.startsWith("-") ? "g-down" : "g-up"}>{change}</em>}
								</span>
							)}
						</span>
					</span>
				)}
				<AptitudeRow apt={subject.apt} race={race} style={slot.style} />
			</button>
		</li>
	)
}
