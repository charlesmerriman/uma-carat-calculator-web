/**
 * The Goal lineup's two extra pieces of a runner's column on her race's page (RacePage.tsx).
 *
 * `GoalChoice`: a Goal slot is one of three things against the Current
 * lineup's slot in the same place. The middle one is the common case: the
 * same uma, trained again and stronger. Her veteran stays linked, and a
 * target evaluation counts in her place on the Goal only.
 *
 * `TargetLetters`: the three letters this race reads, to aim for. A letter
 * left at what she has today is no target at all, so it is saved as none.
 */

import type { GoalMode } from "../../utils/teamTrialsLineup"
import { aptitudeLetter, styleLabel, type Aptitudes, type TrialsRace } from "../../utils/teamTrialsRating"
import type { TrialsSlot, TrialsStyle } from "../../types/teamTrials"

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
	const offered = (key: GoalMode) => key === "else" || (key === "same" ? hasCurrent : hasVeteran)
	return (
		<>
			<h3 className="g-sub">In the goal</h3>
			<div className="g-seg g-seg--fill" role="group" aria-label="In the goal">
				{MODES.map(({ key, label }) => (
					<button key={key} type="button" aria-pressed={mode === key} disabled={!offered(key)} onClick={() => onChoose(key)}>
						{label}
					</button>
				))}
			</div>
		</>
	)
}

type LetterTargets = Partial<Pick<TrialsSlot, "target_distance" | "target_surface" | "target_style">>

/** S down to the letter she has today (G when it is blank): nobody aims lower than now. */
function lettersFrom(own: number | null): number[] {
	const out: number[] = []
	for (let letter = 8; letter >= Math.min(own ?? 1, 8); letter--) out.push(letter)
	return out
}

export function TargetLetters({ apt, goalApt, race, style, onChange }: {
	/** Her letters today, and with the slot's targets applied. */
	apt: Aptitudes
	goalApt: Aptitudes
	race: TrialsRace
	style: TrialsStyle
	onChange: (targets: LetterTargets) => void
}) {
	const fields: Array<{ label: string; key: keyof Aptitudes; target: keyof LetterTargets }> = [
		{ label: race.surfaceName, key: race.surface, target: "target_surface" },
		{ label: race.distanceName, key: race.distance, target: "target_distance" },
		{ label: styleLabel(style), key: style, target: "target_style" },
	]
	return (
		<div className="g-field">
			Letters to aim for
			<span className="g-field__set">
				{fields.map(({ label, key, target }) => (
					<label key={target}>
						{label}
						<select
							className="g-input"
							aria-label={`${label} letter to aim for`}
							value={goalApt[key] ?? ""}
							onChange={(change) => {
								const letter = Number(change.target.value)
								onChange({ [target]: letter === apt[key] ? null : letter })
							}}
						>
							{apt[key] == null && <option value="">?</option>}
							{lettersFrom(apt[key]).map((letter) => (
								<option key={letter} value={letter}>
									{aptitudeLetter(letter)}
								</option>
							))}
						</select>
					</label>
				))}
			</span>
		</div>
	)
}
