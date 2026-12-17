/**
 * The Goal lineup's extra piece of a runner's column on her race's page (RacePage.tsx).
 *
 * A Goal slot is one of three things against the Current lineup's slot in the
 * same place. The middle one is the common case: the same uma, trained again
 * and stronger. Her veteran stays linked (`retrain`), and a target evaluation
 * counts in her place on the Goal only.
 *
 * There used to be three "letters to aim for" below it. They are gone
 * (notes/team-trials-plan-2.md, PR 5): a target counts at her letters today.
 */

import type { GoalMode } from "../../utils/teamTrialsLineup"
import { useTrialsGuest } from "./trialsGuest"

const MODES: Array<{ key: GoalMode; label: string }> = [
	{ key: "same", label: "Same as now" },
	{ key: "stronger", label: "Same uma, stronger" },
	{ key: "else", label: "Someone else" },
]

export function GoalChoice({ mode, hasCurrent, hasVeteran, onChoose }: {
	mode: GoalMode
	/** The Current lineup holds someone in this place, and she is a linked veteran. */
	hasCurrent: boolean
	hasVeteran: boolean
	onChoose: (mode: GoalMode) => void
}) {
	// A guest has no veterans, so "stronger" could never be chosen: it is left out, not greyed.
	const guest = useTrialsGuest()
	const offered = (key: GoalMode) => key === "else" || (key === "same" ? hasCurrent : hasVeteran)
	return (
		<>
			<h3 className="g-sub">In the goal</h3>
			<div className="g-seg g-seg--fill" role="group" aria-label="In the goal">
				{MODES.filter(({ key }) => !(guest && key === "stronger")).map(({ key, label }) => (
					<button key={key} type="button" aria-pressed={mode === key} disabled={!offered(key)} onClick={() => onChoose(key)}>
						{label}
					</button>
				))}
			</div>
		</>
	)
}
