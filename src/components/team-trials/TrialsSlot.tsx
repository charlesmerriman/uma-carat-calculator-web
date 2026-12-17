/**
 * One place on the board: her round portrait with its pins, her name, what
 * she adds to Team Rank here, and her three letters for this race.
 *
 * What the figure row says, by what the slot is:
 *
 *   a veteran            her rating; "of 17,611" beside it when a letter costs her
 *   a veteran, no score  "No score" (a hand entry): she counts 0, like a plan
 *   a plan, current      0, and "target 19,500" when she has one
 *   a plan or stronger,  her target's rating, since the Goal counts targets
 *   goal
 *
 * With the board's "Match averages" switch on, the row says instead what
 * she scored here on average over the account's stored matches, with how many
 * ("49,750", "4 matches"), or "No matches". The figures come in as `average`,
 * looked up by the planner; the slot only draws them. While averages show, the
 * Goal's change ("+1,200") is left off the row: it is a change in rating, which
 * would read as a change in her average, and the slot's green tint still marks
 * it. The count then sits beside the figure in the row's flow instead of
 * hanging past it (teamTrials.css, "the average and its count").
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

export function TrialsSlot({ rules, book, race, index, slot, goal, shared, pressed, change, average, onOpen }: {
	rules: TeamTrialsRules
	book: TrialsBook
	race: TrialsRace
	index: number
	slot: Slot | null
	/** The Goal lineup is showing: targets count. */
	goal: boolean
	/** Another of this race's runners is on her strategy. */
	shared: boolean
	/** Her window is open. */
	pressed: boolean
	/** On the Goal: what this slot changes against the Current lineup's ("+1,200", "Changed"), or null. */
	change?: string | null
	/** With match averages on: her figures in this race, or null for none. Undefined draws her usual figure. */
	average?: RunnerStats | null
	onOpen: () => void
}) {
	if (!slot) {
		return (
			<li>
				<button type="button" className="g-slot" aria-pressed={pressed} aria-label={`${race.label} slot ${index + 1}, empty`} onClick={onOpen}>
					<EmptyPortrait ace={index === 0} />
					<span className="g-name">Add a veteran</span>
					<span className="g-figrow" />
					<span className="g-apts" />
				</button>
			</li>
		)
	}

	const subject = slotSubject(slot, race, book)
	const name = subject.uma?.name ?? "Unknown uma"
	const counted = slotRating(rules, slot, race, book, goal)
	const showsTarget = goal && subject.kind !== "veteran"

	const averages = average !== undefined
	// The rating change has no place beside an average; see the header.
	const shownChange = averages ? null : change
	let figure: React.ReactNode
	let beside: React.ReactNode = null
	if (averages) {
		if (average) {
			figure = <b>{formatPoints(average.average)}</b>
			beside = <small>{average.matches === 1 ? "1 match" : `${average.matches} matches`}</small>
		} else {
			figure = <small>No matches</small>
		}
	} else if (subject.kind === "plan" && subject.target == null) {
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
				aria-pressed={pressed}
				aria-label={`${race.label} slot ${index + 1}: ${name}, ${styleLabel(slot.style)}`}
				onClick={onOpen}
			>
				<RoundPortrait
					src={subject.uma?.portrait ?? subject.uma?.image}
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
				<span className="g-figrow" data-average={averages ? "" : undefined}>
					<span className="g-fig">
						{figure}
						{(beside || shownChange) && (
							<span className="g-fig__x">
								{beside}
								{shownChange && <em className={shownChange.startsWith("-") ? "g-down" : "g-up"}>{shownChange}</em>}
							</span>
						)}
					</span>
				</span>
				<AptitudeRow apt={showsTarget ? subject.goalApt : subject.apt} race={race} style={slot.style} />
			</button>
		</li>
	)
}
