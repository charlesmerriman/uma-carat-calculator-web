/**
 * A planned runner on the race page's bench (notes/team-trials-plan-2.md,
 * PR 5.4): an uma the player means to train for this race, on no slot of the
 * lineup on the board. A column like a runner's, beside the active ones, so
 * the two read side by side: who she is, her target, what that target would
 * add to Team Rank on each strategy.
 *
 * Her deck and her two parents come in PR 5.5, under the strategies; the
 * column leaves that space and draws nothing for it yet.
 *
 * Also home to the three pieces a runner's column shares with it: the target
 * box, the sum behind what she adds, and the four strategy buttons.
 */

import { useState } from "react"
import { Trash2 } from "lucide-react"
import type { TeamTrialsRules, TrialsPlannedRunner, TrialsStyle } from "../../types/teamTrials"
import { TARGET_SCORE_MAX, type TrialsBook } from "../../utils/teamTrialsLineup"
import { TRIALS_STYLES, formatPoints, ratingOf, slotRates, styleLabel, type Aptitudes, type TrialsRace } from "../../utils/teamTrialsRating"
import { Chip, GameButton, Letter, StyleMark } from "./gamePieces"
import { RoundPortrait } from "./RoundPortrait"

export function PlannedRunnerColumn({ shown, rules, book, race, plan, heldElsewhere, onTarget, onStyle, onDelete }: {
	shown: boolean
	rules: TeamTrialsRules
	book: TrialsBook
	race: TrialsRace
	plan: TrialsPlannedRunner
	/** The other lineup runs her ("On your goal lineup"): she can't be deleted until she is taken off. */
	heldElsewhere: string | null
	onTarget: (target: number | null) => void
	onStyle: (style: TrialsStyle) => void
	onDelete: () => void
}) {
	const uma = book.umasById.get(plan.uma)
	const name = uma?.name ?? "Unknown uma"
	// A plan has no veteran: every figure reads the letters she starts with.
	const apt = uma?.apt
	const [confirming, setConfirming] = useState(false)
	return (
		<section className="g-lane" data-plan="" data-shown={shown ? "" : undefined} aria-label={`${name}, planned for ${race.label}`}>
			<header className="g-lane__head" data-tone="plan">
				<h2>Planned</h2>
			</header>
			<div className="g-lane__body">
				<div className="g-who">
					<RoundPortrait size="md" src={uma?.portrait ?? uma?.image} trained={uma?.trained_icon} style={plan.style} tag="planned" plan />
					<div>
						<h3>{name}</h3>
						<p>
							<Chip tone="plan">Planned</Chip>
							<Chip>{styleLabel(plan.style)}</Chip>
							{heldElsewhere && <Chip tone="info">{heldElsewhere}</Chip>}
						</p>
					</div>
				</div>
				<TargetField
					// Keyed by the plan, so a phone's tab switch never shows another plan's half-typed number.
					key={plan.key}
					value={plan.target_score}
					now={null}
					onChange={onTarget}
				/>
				<h3 className="g-sub">How her target would count in {race.label}</h3>
				{/* A plan has no veteran: her letters are the ones the uma starts with. */}
				{apt && <RatingSum rules={rules} race={race} apt={apt} style={plan.style} score={plan.target_score} label="Target" />}
				<p className="g-total">
					Would add to Team Rank
					<b>{apt ? formatPoints(ratingOf(rules, plan.target_score, apt, race, plan.style)) : "?"}</b>
				</p>
				<h3 className="g-sub">Strategy</h3>
				{apt && <StyleButtons rules={rules} score={plan.target_score} apt={apt} race={race} value={plan.style} onChange={onStyle} />}
				{/* PR 5.5: her deck and two parents go here. */}
			</div>
			<footer className="g-lane__foot">
				{confirming ? (
					<>
						<GameButton small onClick={() => setConfirming(false)}>
							Keep her
						</GameButton>
						<GameButton icon={Trash2} small onClick={onDelete}>
							Delete her
						</GameButton>
					</>
				) : (
					<GameButton
						icon={Trash2}
						small
						// The server refuses the same (team_trials_plans.py); its sentence is the button's title.
						disabled={heldElsewhere !== null}
						title={heldElsewhere ? "Take her off the lineup first." : undefined}
						onClick={() => setConfirming(true)}
					>
						Delete
					</GameButton>
				)}
			</footer>
		</section>
	)
}

const percent = (rate: number | null) => (rate === null ? "?" : `${Math.round(rate * 100)}%`)

/** The sum behind what a runner adds: her evaluation or target, times her distance, surface and strategy rates. */
export function RatingSum({ rules, race, apt, style, score, label }: {
	rules: TeamTrialsRules
	race: TrialsRace
	apt: Aptitudes
	style: TrialsStyle
	score: number | null
	label: string
}) {
	const rates = slotRates(rules, apt, race, style)
	return (
		<div className="g-eq">
			<div className="g-box">
				<small>{label}</small>
				<b>{score != null ? formatPoints(score) : "?"}</b>
			</div>
			<i>×</i>
			<div className="g-box">
				<small>
					{race.distanceName} <Letter value={apt[race.distance]} />
				</small>
				<b>{percent(rates.distance)}</b>
			</div>
			<i>×</i>
			<div className="g-box">
				<small>
					{race.surfaceName} <Letter value={apt[race.surface]} />
				</small>
				<b>{percent(rates.surface)}</b>
			</div>
			<i>×</i>
			<div className="g-box">
				<small>
					{styleLabel(style)} <Letter value={apt[style]} />
				</small>
				<b>{percent(rates.style)}</b>
			</div>
		</div>
	)
}

/** The four strategies, each with what she would add on it; the one she runs is pressed. */
export function StyleButtons({ rules, score, apt, race, value, onChange }: {
	rules: TeamTrialsRules
	score: number | null
	apt: Aptitudes
	race: TrialsRace
	value: TrialsStyle
	onChange: (style: TrialsStyle) => void
}) {
	return (
		<div className="g-styles">
			{TRIALS_STYLES.map((style) => (
				<button key={style.key} type="button" className="g-style" aria-pressed={style.key === value} onClick={() => onChange(style.key as TrialsStyle)}>
					<span className="g-style__top">
						<StyleMark style={style.key} />
						<span>{style.label}</span>
						<Letter value={apt[style.key]} />
					</span>
					{/* A non-breaking space keeps the four buttons one height when there is no figure. */}
					<span className="g-style__fig">{score != null ? formatPoints(ratingOf(rules, score, apt, race, style.key)) : " "}</span>
				</button>
			))}
		</div>
	)
}

/**
 * The target evaluation. Typed as text so an emptied box is empty, not 0;
 * every keystroke that reads as a number is saved, and an empty box clears
 * the target. (From the slot window, by way of the runner's column.)
 */
export function TargetField({ value, now, onChange }: { value: number | null; now: number | null; onChange: (score: number | null) => void }) {
	const [text, setText] = useState(value != null ? formatPoints(value) : "")
	return (
		<label className="g-field">
			Target evaluation
			{now != null && <small>now {formatPoints(now)}</small>}
			<input
				className="g-input"
				inputMode="numeric"
				aria-label="Target evaluation"
				value={text}
				onChange={(change) => {
					const digits = change.target.value.replace(/\D/g, "").slice(0, 5)
					setText(digits)
					onChange(digits === "" ? null : Math.min(TARGET_SCORE_MAX, Number(digits)))
				}}
				onBlur={() => setText(value != null ? formatPoints(value) : "")}
			/>
		</label>
	)
}
