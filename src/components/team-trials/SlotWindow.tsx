/**
 * A slot's window: who is in the place, the sum that makes her Team Rank
 * figure (evaluation × distance × surface × strategy), the four strategies
 * each with her letter and what she would add on it, and the three moves
 * (change her, make her the Ace, remove her).
 *
 * It FLOATS and pushes nothing (owner's rule for side panels): fixed at the
 * side away from her column, a bottom sheet under 768px (teamTrials.css).
 * Not modal: the board stays usable behind it, and picking another slot
 * moves the window to it.
 */

import { useState, type ReactNode } from "react"
import { createPortal } from "react-dom"
import { ArrowLeftRight, Crown, Trash2 } from "lucide-react"
import type { TeamTrialsRules, TrialsPlace, TrialsSlot, TrialsStyle } from "../../types/teamTrials"
import { TARGET_SCORE_MAX, slotSubject, type TrialsBook } from "../../utils/teamTrialsLineup"
import {
	TRIALS_STYLES, formatPoints, ratingIsCeiling, ratingOf, slotRates, styleLabel, trialsRace,
} from "../../utils/teamTrialsRating"
import { gradeLabel } from "../../utils/veteranGrade"
import { GAME_ROOT, useEscape } from "./gameArt"
import { Chip, CloseButton, GameButton, Letter, StyleMark } from "./gamePieces"
import { RoundPortrait } from "./RoundPortrait"
import { useTrialsGuest } from "./trialsGuest"

const percent = (rate: number | null) => (rate === null ? "?" : `${Math.round(rate * 100)}%`)

export function SlotWindow({ rules, book, place, slot, goal, goalChoice, afterTarget, extra, onStyle, onTarget, onChange, onAce, onRemove, onClose }: {
	rules: TeamTrialsRules
	book: TrialsBook
	place: TrialsPlace
	slot: TrialsSlot
	/** The Goal lineup is showing: a target counts. */
	goal: boolean
	/** The Goal's three-way choice, drawn under her name. */
	goalChoice?: ReactNode
	/** What follows the target evaluation: the Goal's letters to aim for. */
	afterTarget?: ReactNode
	/** What follows the strategies: her skills' points on offer here. */
	extra?: ReactNode
	onStyle: (style: TrialsStyle) => void
	onTarget: (score: number | null) => void
	onChange: () => void
	onAce: () => void
	onRemove: () => void
	onClose: () => void
}) {
	// A guest has no veteran to link: the button only swaps the uma.
	const guest = useTrialsGuest()
	useEscape(onClose)
	const race = trialsRace(place.race)
	const subject = slotSubject(slot, race, book)
	const name = subject.uma?.name ?? "Unknown uma"
	// What the sum starts from: her evaluation, or the target where a target counts.
	const usesTarget = subject.kind === "plan" || (goal && subject.kind === "stronger")
	const score = usesTarget ? subject.target : subject.score
	const apt = usesTarget ? subject.goalApt : subject.apt
	const rates = slotRates(rules, apt, race, slot.style)
	const title = `${race.label} · Slot ${place.index + 1}${place.index === 0 ? " · Ace" : ""}`

	return createPortal(
		<div className={GAME_ROOT}>
			{/* Her column is at the right for Long and Dirt, so the window takes the left there. */}
			<aside className="g-dialog g-float" data-side={place.race === "long" || place.race === "dirt" ? "left" : "right"} aria-label={title}>
				<header className="g-dialog__head">
					<h2>{title}</h2>
					<CloseButton onClose={onClose} />
				</header>
				<div className="g-dialog__body">
					<div className="g-who">
						<RoundPortrait
							size="lg"
							src={subject.uma?.portrait ?? subject.uma?.image}
							ace={place.index === 0}
							grade={subject.veteran ? gradeLabel(subject.veteran.rank_grade) : null}
							style={slot.style}
							tag={subject.kind === "plan" ? "planned" : subject.kind === "stronger" ? "stronger" : undefined}
							plan={subject.kind === "plan"}
						/>
						<div>
							<h3>{name}</h3>
							<p>
								{subject.kind === "plan" ? (
									<Chip tone="plan">Planned</Chip>
								) : subject.score != null ? (
									<span className="g-fig">
										<b>{formatPoints(subject.score)}</b>
										<small>evaluation</small>
									</span>
								) : (
									<Chip>No score</Chip>
								)}
								{subject.kind === "stronger" && <Chip tone="good">Stronger</Chip>}
								<Chip>{styleLabel(slot.style)}</Chip>
							</p>
						</div>
					</div>

					{goalChoice}

					{usesTarget && (
						<TargetField
							// Keyed by the place, so another slot's window never shows this one's half-typed number.
							key={`${place.race}:${place.index}:${slot.uma}`}
							value={subject.target}
							now={subject.kind === "stronger" ? subject.score : null}
							onChange={onTarget}
						/>
					)}
					{afterTarget}

					<h3 className="g-sub">
						How {usesTarget ? "her target would count" : "she counts"} in {race.label}
					</h3>
					<div className="g-eq">
						<div className="g-box">
							<small>{usesTarget ? "Target" : "Evaluation"}</small>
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
								{styleLabel(slot.style)} <Letter value={apt[slot.style]} />
							</small>
							<b>{percent(rates.style)}</b>
						</div>
					</div>
					<p className="g-total">
						{subject.kind === "plan" && !goal ? "Would add to Team Rank" : "Adds to Team Rank"}
						<b>{formatPoints(ratingOf(rules, score, apt, race, slot.style))}</b>
					</p>
					{score != null && ratingIsCeiling(apt, race, slot.style) && (
						<p className="g-names">A letter is blank, so this is the most she can count.</p>
					)}

					<h3 className="g-sub">Strategy</h3>
					<div className="g-styles">
						{TRIALS_STYLES.map((style) => (
							<button key={style.key} type="button" className="g-style" aria-pressed={style.key === slot.style} onClick={() => onStyle(style.key)}>
								<span className="g-style__top">
									<StyleMark style={style.key} />
									<span>{style.label}</span>
									<Letter value={apt[style.key]} />
								</span>
								{/* A non-breaking space keeps the four buttons one height when there is no figure. */}
								<span className="g-style__fig">{score != null ? formatPoints(ratingOf(rules, score, apt, race, style.key)) : " "}</span>
							</button>
						))}
					</div>

					{extra}
				</div>
				<footer className="g-dialog__foot">
					<GameButton icon={ArrowLeftRight} go small onClick={onChange}>
						{guest ? "Change uma" : subject.kind === "plan" ? "Link a veteran" : "Change veteran"}
					</GameButton>
					{place.index > 0 && (
						<GameButton icon={Crown} small onClick={onAce}>
							Make her the Ace
						</GameButton>
					)}
					<GameButton icon={Trash2} small onClick={onRemove}>
						Remove
					</GameButton>
				</footer>
			</aside>
		</div>,
		document.body
	)
}

/**
 * The target evaluation. Typed as text so an emptied box is empty, not 0;
 * every keystroke that reads as a number is saved, and an empty box clears
 * the target.
 */
function TargetField({ value, now, onChange }: { value: number | null; now: number | null; onChange: (score: number | null) => void }) {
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
