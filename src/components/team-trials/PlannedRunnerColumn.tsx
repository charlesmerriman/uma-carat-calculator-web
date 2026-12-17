/**
 * A planned runner on the race page's bench (notes/team-trials-plan-2.md,
 * PR 5.4): an uma the player means to train for this race, on no slot of the
 * lineup on the board. A column like a runner's, beside the active ones, so
 * the two read side by side: who she is, her target, what that target would
 * add to Team Rank on each strategy, then her deck and her two parents (PR
 * 5.5, `PlanKit`, which a runner's column draws too for a plan she runs).
 *
 * Also home to the three pieces a runner's column shares with it: the target
 * box, the sum behind what she adds, and the four strategy buttons.
 */

import { useMemo, useState } from "react"
import { CircleAlert, Plus, Trash2 } from "lucide-react"
import { useRoster } from "../../services/rosterQueries"
import { useVeteran } from "../../services/trainedUmaQueries"
import type { CatalogueSkill, CatalogueSupportCard, CatalogueUma } from "../../types/pvpTeam"
import type { TeamTrialsRules, TrialsPlannedParent, TrialsPlannedRunner, TrialsStyle } from "../../types/teamTrials"
import { cardBlockReason } from "../../utils/pvpTeams"
import { ownedForPicker } from "../../utils/roster"
import { TARGET_SCORE_MAX, type TrialsBook } from "../../utils/teamTrialsLineup"
import { BORROW_SLOT, DECK_SLOTS, inheritedStars, withCard, withParent } from "../../utils/teamTrialsPlans"
import { TRIALS_STYLES, formatPoints, ratingOf, slotRates, styleLabel, type Aptitudes, type TrialsRace } from "../../utils/teamTrialsRating"
import { legacyOf, readVeteranGame } from "../../utils/veteranGameData"
import { gradeLabel } from "../../utils/veteranGrade"
import { FramedCard } from "../FramedCard"
import { PvpCardPicker } from "../pvp/PvpCardPicker"
import { Chip, GameButton, Letter, StyleMark } from "./gamePieces"
import { EmptyPortrait, RoundPortrait } from "./RoundPortrait"
import { ParentPicker } from "./TrialsPicker"

/** The catalogue's support cards, for a plan's deck: the picker's list and the deck rules' lookup. */
export interface DeckCatalogue {
	list: CatalogueSupportCard[]
	byId: Map<number, CatalogueSupportCard>
}

/** A plan edit, from her plan as it is to her plan as it should be. The page decides which plan (and makes one for a bare slot). */
export type PlanEdit = (plan: TrialsPlannedRunner) => TrialsPlannedRunner

export function PlannedRunnerColumn({ shown, rules, book, race, plan, heldElsewhere, cards, skillsById, refusal, onTarget, onStyle, onPlanEdit, onDelete }: {
	shown: boolean
	rules: TeamTrialsRules
	book: TrialsBook
	race: TrialsRace
	plan: TrialsPlannedRunner
	/** The other lineup runs her ("On your goal lineup"): she can't be deleted until she is taken off. */
	heldElsewhere: string | null
	cards: DeckCatalogue
	skillsById: Map<number, CatalogueSkill>
	/** The server's sentence for her last save, when it turned her down. */
	refusal: string | null
	onTarget: (target: number | null) => void
	onStyle: (style: TrialsStyle) => void
	onPlanEdit: (edit: PlanEdit) => void
	onDelete: () => void
}) {
	const uma = book.umasById.get(plan.uma)
	const name = uma?.name ?? "Unknown uma"
	// A plan has no veteran: every figure reads the letters she starts with.
	const apt = uma?.apt
	const [confirming, setConfirming] = useState(false)
	return (
		<section className="g-lane" data-plan="" data-shown={shown ? "" : undefined} aria-label={`${name}, planned for ${race.label}`}>
			{/* The band says she is planned; her portrait wears the plan's dashed ring, not a second "Planned". */}
			<header className="g-lane__head" data-tone="plan">
				<h2>Planned</h2>
			</header>
			<div className="g-lane__body">
				<div className="g-who">
					<RoundPortrait size="md" src={uma?.portrait ?? uma?.image} trained={uma?.trained_icon} style={plan.style} plan />
					<div>
						<h3>{name}</h3>
						<p>
							<Chip>{styleLabel(plan.style)}</Chip>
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
				{/* With no target there is nothing to add up: no "0". */}
				{apt && plan.target_score != null && (
					<p className="g-total">
						Would add to Team Rank
						<b>{formatPoints(ratingOf(rules, plan.target_score, apt, race, plan.style))}</b>
					</p>
				)}
				<h3 className="g-sub">Strategy</h3>
				{apt && <StyleButtons rules={rules} score={plan.target_score} apt={apt} race={race} value={plan.style} onChange={onStyle} />}
				{uma && <PlanKit book={book} runner={uma} plan={plan} cards={cards} skillsById={skillsById} refusal={refusal} onEdit={onPlanEdit} />}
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
					<>
						{/* Why Delete is off, said in the foot, where a phone can read it (a title can't be tapped). */}
						{heldElsewhere && <Chip tone="info">{heldElsewhere}</Chip>}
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
					</>
				)}
			</footer>
		</section>
	)
}

/** Which of the kit's two windows is open. */
type KitWindow = { kind: "card"; slot: number } | { kind: "parent"; position: 1 | 2 } | null

const NO_PICKS = new Set<number>()

/**
 * A plan's deck and parents, editable (PR 5.5): six card slots (the sixth
 * borrowed), each opening the team builder's card picker in the game's skin;
 * two parents, each opening the parent window; and under them the blue and
 * pink stars she would inherit, with no predicted letter.
 *
 * Drawn on a bench plan's column and on a runner's column whose slot runs a
 * plan (or is a bare plan slot, whose first edit here makes her one: the
 * page's `onEdit` does that). Every edit goes out as a function of the plan,
 * so the page applies it to whichever plan she turns out to be.
 *
 * The picker blocks what the deck rules refuse (PvP's own cardBlockReason:
 * a card twice, her own card, two of one uma), and the parent window leaves
 * out what the parent rules refuse. What the server still turns down comes
 * back as `refusal` and shows here, under what was edited.
 */
export function PlanKit({ book, runner, plan, cards, skillsById, refusal, onEdit }: {
	book: TrialsBook
	runner: CatalogueUma
	/** Her plan, or a bare plan slot's empty start. */
	plan: Pick<TrialsPlannedRunner, "uma" | "style" | "cards" | "parents">
	cards: DeckCatalogue
	skillsById: Map<number, CatalogueSkill>
	refusal: string | null
	onEdit: (edit: PlanEdit) => void
}) {
	const [open, setOpen] = useState<KitWindow>(null)
	// The Collection's cards, for the picker's Owned filter and limit breaks. Fetched once a card window opens.
	const roster = useRoster(open?.kind === "card")
	const parentAt = (position: 1 | 2) => plan.parents.find((parent) => parent.position === position)
	const cardAt = (slot: number) => plan.cards.find((card) => card.slot === slot)?.support_card ?? null
	const slotName = (slot: number) => (slot === BORROW_SLOT ? "Borrowed card" : `Card ${slot}`)
	const edit = (change: PlanEdit) => {
		onEdit(change)
		setOpen(null)
	}

	return (
		<>
			<h3 className="g-sub">Deck</h3>
			<ul className="g-deck">
				{DECK_SLOTS.map((slot) => {
					const id = cardAt(slot)
					const card = id != null ? cards.byId.get(id) : undefined
					return (
						<li key={slot}>
							<button
								type="button"
								className="g-deck__slot"
								aria-label={card ? `${slotName(slot)}: ${card.name}${card.title ? ` (${card.title})` : ""}` : `Add ${slotName(slot).toLowerCase()}`}
								title={card ? card.name : undefined}
								onClick={() => setOpen({ kind: "card", slot })}
							>
								{card ? (
									<FramedCard card={card} className="w-full" />
								) : (
									<span className="g-deck__empty">
										<Plus aria-hidden="true" />
									</span>
								)}
							</button>
							{slot === BORROW_SLOT && <small>Borrowed</small>}
						</li>
					)
				})}
			</ul>

			<h3 className="g-sub">Parents</h3>
			<div className="g-parents">
				{([1, 2] as const).map((position) => (
					<ParentButton key={position} book={book} position={position} parent={parentAt(position)} onClick={() => setOpen({ kind: "parent", position })} />
				))}
			</div>
			<InheritedStars parents={plan.parents} book={book} />
			{refusal && (
				<p className="g-refused" role="alert">
					<CircleAlert aria-hidden="true" />
					{refusal}
				</p>
			)}

			{open?.kind === "card" && (
				<PvpCardPicker
					pool="support"
					items={cards.list}
					owned={ownedForPicker(roster.data, "support")}
					place={open.slot === BORROW_SLOT ? "borrow" : "card"}
					title={`${slotName(open.slot)} for ${runner.name}`}
					skillsById={skillsById}
					// Read only for an uma's letters; a support card has none.
					event={{ surface_type: "", distance: "", length: "" }}
					style={null}
					recommended={NO_PICKS}
					// The deck rules a PvP team's deck follows (the server checks the same: pvp_teams.check_deck).
					blockReason={(id) =>
						cardBlockReason({ position: 0, uma: plan.uma, style: plan.style, cards: plan.cards }, open.slot, id, { umasById: book.umasById, cardsById: cards.byId })
					}
					selectedId={cardAt(open.slot)}
					onPick={(id) => edit((next) => withCard(next, open.slot, id))}
					onRemove={cardAt(open.slot) != null ? () => edit((next) => withCard(next, open.slot, null)) : undefined}
					skin="g-cards"
					onClose={() => setOpen(null)}
				/>
			)}
			{open?.kind === "parent" && (
				<ParentPicker
					book={book}
					runner={runner}
					position={open.position}
					current={parentAt(open.position)}
					otherVeteran={parentAt(open.position === 1 ? 2 : 1)?.trained_uma ?? null}
					onPick={(parent) => edit((next) => withParent(next, open.position, parent))}
					onRemove={() => edit((next) => withParent(next, open.position, null))}
					onClose={() => setOpen(null)}
				/>
			)}
		</>
	)
}

/** One parent: her portrait and name, and whether she is the player's own veteran; or an empty place to add one. */
function ParentButton({ book, position, parent, onClick }: { book: TrialsBook; position: 1 | 2; parent: TrialsPlannedParent | undefined; onClick: () => void }) {
	const uma = parent ? book.umasById.get(parent.uma) : undefined
	const veteran = parent?.trained_uma != null ? book.veteransById.get(parent.trained_uma) : undefined
	const line = !parent ? `Parent ${position}` : veteran ? veteran.label || veteran.memo || "Your veteran" : "Outfit only"
	return (
		<button type="button" className="g-parent" aria-label={parent ? `Parent ${position}: ${uma?.name ?? "Unknown uma"}` : `Add parent ${position}`} onClick={onClick}>
			{parent ? (
				<RoundPortrait size="sm" src={uma?.portrait ?? uma?.image} trained={uma?.trained_icon} grade={veteran ? gradeLabel(veteran.rank_grade) : null} />
			) : (
				<EmptyPortrait size="sm" />
			)}
			<span className="g-parent__text">
				<b>{parent ? (uma?.name ?? "Unknown uma") : "Add a parent"}</b>
				<small>{line}</small>
			</span>
		</button>
	)
}

/** What one linked parent passes on (legacyOf), once her record is in; null for a bare outfit or a hand entry. */
function useParentLegacy(parent: TrialsPlannedParent | undefined, book: TrialsBook) {
	const veteran = parent?.trained_uma != null ? book.veteransById.get(parent.trained_uma) : undefined
	const detail = useVeteran(veteran?.has_game_data ? veteran.id : null)
	return useMemo(() => {
		const game = detail.data ? readVeteranGame(detail.data.game_data, detail.data.sparks) : null
		return game ? legacyOf(game) : null
	}, [detail.data])
}

/**
 * The blue and pink stars from her two parents, summed (inheritedStars). A
 * bare outfit has no sparks on record, so with no linked parent (or none
 * loaded yet) nothing is drawn.
 */
function InheritedStars({ parents, book }: { parents: TrialsPlannedParent[]; book: TrialsBook }) {
	// One hook per position, so the count never changes between renders.
	const first = useParentLegacy(parents.find((parent) => parent.position === 1), book)
	const second = useParentLegacy(parents.find((parent) => parent.position === 2), book)
	const stars = inheritedStars([first, second].flatMap((legacy) => (legacy ? [legacy] : [])))
	if (stars.length === 0) return null
	return (
		<ul className="g-stars" aria-label="Stars from her parents">
			{stars.map((total) => (
				<li key={`${total.kind}:${total.name}`} data-spark={total.kind}>
					{total.name}
					<b>{total.stars}★</b>
				</li>
			))}
		</ul>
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
