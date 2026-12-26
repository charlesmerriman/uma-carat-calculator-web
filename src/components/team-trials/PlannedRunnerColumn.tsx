/**
 * A planned runner on the race page's bench (notes/team-trials-plan-2.md,
 * PR 5.4): an uma the player means to train for this race, on no slot of the
 * lineup on the board. A column like a runner's, beside the active ones, so
 * the two read side by side: who she is, her target, what that target would
 * add to Team Rank on each strategy, then her deck and her two parents (PR
 * 5.5, `PlanKit`, which a runner's column draws too for a plan she runs),
 * and the player's note on her (NoteBox.tsx). Her two buttons are under her
 * name, as every column's are (RacePage.tsx, "BUTTONS"): "Put in a slot" and
 * "Delete".
 *
 * DELETE asks first, always. A plan no lineup runs asks where the button is
 * ("Keep", "Yes, delete"). A plan the OTHER lineup runs (the bench is per lineup, so
 * the Goal may run a plan the Current bench shows) asks in a window naming
 * that lineup, the planner's own confirm (as for "Start over from current"),
 * since the change lands where the player can't see it; yes takes her off it
 * and deletes the plan in one save (RacePage.tsx, teamTrialsLineup.ts
 * `withoutPlan`). Delete used to be off for her, with an "On your goal
 * lineup" chip saying why; the chip went with the reason, and the question
 * says where she is at the one moment it matters.
 *
 * Also home to the pieces a runner's column shares with it: the target box,
 * the strategy block (what she adds and the four strategies), and the deck
 * and parents rows.
 */

import { useMemo, useState, type ReactNode } from "react"
import { ArrowLeftRight, ArrowUpToLine, CircleAlert, Loader2, Pencil, Plus, Trash2 } from "lucide-react"
import { useOshiIds } from "../../hooks/useOshiIds"
import { useRoster } from "../../services/rosterQueries"
import { useVeteran } from "../../services/trainedUmaQueries"
import type { CatalogueSkill, CatalogueSupportCard, CatalogueUma } from "../../types/pvpTeam"
import type { TeamTrialsRules, TrialsPlannedParent, TrialsPlannedRunner, TrialsStyle } from "../../types/teamTrials"
import { ownedForPicker } from "../../utils/roster"
import { TARGET_SCORE_MAX, plannedLetters, type TrialsBook } from "../../utils/teamTrialsLineup"
import { useTeamTrialsSparks } from "../../services/teamTrialsQueries"
import { BORROW_SLOT, DECK_SLOTS, inheritedStars, withCard, withParent, withParentSparks } from "../../utils/teamTrialsPlans"
import { cardGolds, goldsNeedCredit } from "../../utils/teamTrialsCards"
import { lineageParent, parentLegacy, pinkAptitude, planStartLetters, type Lineage } from "../../utils/teamTrialsLetters"
import { typedSparks, type SparkBook } from "../../utils/typedSparks"
import { TRIALS_STYLES, formatPoints, ratingIsCeiling, ratingOf, slotRates, type Aptitudes, type TrialsRace } from "../../utils/teamTrialsRating"
import { gameIdIndex, readVeteranGame, type GameIdIndex } from "../../utils/veteranGameData"
import { gradeLabel } from "../../utils/veteranGrade"
import { FramedCard } from "../FramedCard"
import { AllSparksSwitch, GroupRacesSwitch, LineageCard } from "../collection/LineageCard"
import { GameButton, GameWindow, Letter, StyleMark } from "./gamePieces"
import { LaneNote, NoteRow } from "./NoteBox"
import { PlanAffinity } from "./PlanAffinity"
import { RoundPortrait } from "./RoundPortrait"
import { SparkWindow } from "./SparkWindow"
import { CardGolds, GoldsCredit, TrialsCardPicker } from "./TrialsCardPicker"
import { ParentPicker } from "./TrialsPicker"
import { useTrialsGuest } from "./trialsGuest"
import { PUT_IN_SLOT } from "./PutInSlotWindow"

/** The catalogue's support cards, for a plan's deck: the picker's list and the deck rules' lookup. */
export interface DeckCatalogue {
	list: CatalogueSupportCard[]
	byId: Map<number, CatalogueSupportCard>
}

/** A plan edit, from her plan as it is to her plan as it should be. The page decides which plan (and makes one for a bare slot). */
export type PlanEdit = (plan: TrialsPlannedRunner) => TrialsPlannedRunner

export function PlannedRunnerColumn({ shown, rules, book, race, plan, heldOn, cards, skillsById, refusal, notesOn, onPutIn, onTarget, onStyle, onPlanEdit, onDelete }: {
	shown: boolean
	rules: TeamTrialsRules
	book: TrialsBook
	race: TrialsRace
	plan: TrialsPlannedRunner
	/** The other lineup runs her: its name in a sentence ("goal lineup"), for Delete's question. Null when no lineup does. */
	heldOn: string | null
	cards: DeckCatalogue
	skillsById: Map<number, CatalogueSkill>
	/** The server's sentence for her last save, when it turned her down. */
	refusal: string | null
	/** The API keeps notes (RacePage.tsx `notesOn`): draw her Note row's box. */
	notesOn: boolean
	/** Open the slot chooser for her (PutInSlotWindow.tsx). */
	onPutIn: () => void
	onTarget: (target: number | null) => void
	onStyle: (style: TrialsStyle) => void
	onPlanEdit: (edit: PlanEdit) => void
	/** Delete her plan, and take her off any lineup that runs her (the page does both in one commit). */
	onDelete: () => void
}) {
	const uma = book.umasById.get(plan.uma)
	const name = uma?.name ?? "Unknown uma"
	// A plan has no veteran: every figure reads the letters she starts with (her parents' pinks, once one is picked).
	const apt = uma ? plannedLetters(plan, book) : undefined
	const [confirming, setConfirming] = useState(false)
	return (
		<section className="g-lane" data-plan="" data-shown={shown ? "" : undefined} aria-label={`${name}, planned for ${race.label}`}>
			{/* The band says she is planned; her portrait wears the plan's dashed ring, not a second "Planned". */}
			<header className="g-lane__head" data-tone="plan">
				<h2>Planned</h2>
			</header>
			<div className="g-lane__who">
				<div className="g-who">
					<RoundPortrait size="md" src={uma?.portrait ?? uma?.image} trained={uma?.trained_icon} style={plan.style} plan />
					{/* Her strategy is the pressed button below; no chip repeats it. */}
					<div>
						<h3>{name}</h3>
					</div>
				</div>
			</div>
			<div className="g-lane__acts">
				{/* On no lineup, the question is asked right here; on the other one, the window below asks it (the header). */}
				{confirming && !heldOn ? (
					<>
						<GameButton small onClick={() => setConfirming(false)}>
							Keep
						</GameButton>
						<GameButton icon={Trash2} small onClick={onDelete}>
							Yes, delete
						</GameButton>
					</>
				) : (
					<>
						<GameButton icon={ArrowUpToLine} go small onClick={onPutIn}>
							{PUT_IN_SLOT}
						</GameButton>
						<GameButton icon={Trash2} small onClick={() => setConfirming(true)}>
							Delete
						</GameButton>
					</>
				)}
			</div>
			<div className="g-lane__aim">
				<TargetField
					// Keyed by the plan, so a phone's tab switch never shows another plan's half-typed number.
					key={plan.key}
					value={plan.target_score}
					now={null}
					onChange={onTarget}
				/>
			</div>
			{/* A plan has no veteran: her letters are the ones she starts with, and the target above is what the sum starts from. */}
			{apt && <StrategyBlock rules={rules} race={race} apt={apt} style={plan.style} score={plan.target_score} onChange={onStyle} />}
			{uma ? <PlanKit book={book} runner={uma} plan={plan} cards={cards} skillsById={skillsById} refusal={refusal} onEdit={onPlanEdit} /> : <KitRows />}
			<NoteRow>
				{notesOn && (
					// Every keystroke joins her plan's other edits on the lineup saver, as the target box's do.
					<LaneNote key={plan.key} value={plan.note ?? ""} onSave={(note) => onPlanEdit((next) => ({ ...next, note }))} />
				)}
			</NoteRow>
			{confirming && heldOn && (
				<GameWindow
					title={`${name} · Delete`}
					onClose={() => setConfirming(false)}
					foot={
						<>
							<GameButton onClick={() => setConfirming(false)}>Cancel</GameButton>
							{/* Her column goes with the plan, and the window with it. */}
							<GameButton icon={Trash2} go onClick={onDelete}>
								Delete
							</GameButton>
						</>
					}
				>
					<div className="g-dialog__body">
						<p className="g-confirm">She&apos;s on your {heldOn}. Delete the plan and take her off it?</p>
					</div>
				</GameWindow>
			)}
		</section>
	)
}

/**
 * A column's Deck and Parents rows (RacePage.tsx): every column on the race
 * page spans the same twelve grid rows through a subgrid, one per block
 * (head, who, buttons, aim, strategy, base score, bonuses, match figures,
 * skills fired, deck, parents, note; `.g-lane__*` in teamTrials.css places each), so
 * in a row of columns each block starts on one line, whatever each column
 * holds above it. A column with nothing to show here still draws both,
 * empty. The note row under them (NoteBox.tsx `NoteRow`) ends the column
 * and carries its bottom padding.
 */
export function KitRows({ deck, parents }: { deck?: ReactNode; parents?: ReactNode }) {
	return (
		<>
			<div className="g-lane__deck">{deck}</div>
			<div className="g-lane__kin">{parents}</div>
		</>
	)
}

/** Which of the kit's windows is open. */
type KitWindow = { kind: "card"; slot: number } | { kind: "parent"; position: 1 | 2 } | { kind: "sparks"; position: 1 | 2 } | null

/**
 * A plan's deck and parents, editable (PR 5.5): six card slots (the sixth
 * borrowed), each opening the card picker (TrialsCardPicker: the team
 * builder's in the game's skin, with each card's gold skills); a chosen
 * card carries its gold skills too (up to four), the picker's chips laid over
 * the foot of its art so the tile stays one size, each opening the skill's
 * popup; a name of UmaTL's is credited once, under the deck;
 * two parents, each the card a veteran's parent is drawn as (ParentPlace; the
 * team, 2026-12-21: a plan's parents read like a veteran's), opening the
 * parent window; on a borrowed parent (no veteran linked) the sparks the
 * player typed from the game's screen, and a button to the spark window; and
 * under the two the blue and pink stars she would inherit, each pink that
 * moves one of her letters with the letter she starts at (InheritedStars),
 * which only a plan needs. Her affinity with the two (PlanAffinity) is on the
 * Parents heading's line.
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
	/** Her plan, or a bare plan slot's empty start (no key). */
	plan: Pick<TrialsPlannedRunner, "uma" | "style" | "cards" | "parents"> & { key?: string }
	cards: DeckCatalogue
	skillsById: Map<number, CatalogueSkill>
	refusal: string | null
	onEdit: (edit: PlanEdit) => void
}) {
	const [open, setOpen] = useState<KitWindow>(null)
	// The Collection's cards, for the picker's Owned filter and limit breaks. Fetched once a card
	// window opens; never for a guest, who has no Collection (the route needs an account).
	const guest = useTrialsGuest()
	const roster = useRoster(!guest && open?.kind === "card")
	// The game's spark list names typed sparks: fetched once a parent has some, or the spark window opens.
	const typed = plan.parents.some((parent) => parent.trained_uma == null && (parent.sparks?.length ?? 0) > 0)
	const sparkList = useTeamTrialsSparks(typed || open?.kind === "sparks")
	const sparkBook = sparkList.data ?? null
	const parentAt = (position: 1 | 2) => plan.parents.find((parent) => parent.position === position)
	// A Stronger runner's plan: her copied parents are read from her veteran's file.
	const { lineage, loading: lineageLoading } = useLineage(plan.key, book)
	// Her parents' own parents are named by the game's ids. Only the umas: no card is looked up in it.
	const byGameId = useMemo(() => gameIdIndex({ umas: [...book.umasById.values()], support_cards: [] }), [book.umasById])
	const oshiIds = useOshiIds()
	// A parent whose sparks are on record: an outfit alone has none for the switches to name.
	const hasSparks = plan.parents.some((parent) => parent.trained_uma != null || parent.sparks?.length || lineageParent(parent, lineage))
	const cardAt = (slot: number) => plan.cards.find((card) => card.slot === slot)?.support_card ?? null
	// Each slot's card and its gold skills, once: the tiles draw them and the credit reads them.
	const deck = DECK_SLOTS.map((slot) => {
		const id = cardAt(slot)
		const card = id != null ? cards.byId.get(id) : undefined
		return { slot, card, golds: card ? cardGolds(card, skillsById) : [] }
	})
	const slotName = (slot: number) => (slot === BORROW_SLOT ? "Borrowed card" : `Card ${slot}`)
	const edit = (change: PlanEdit) => {
		onEdit(change)
		setOpen(null)
	}

	return (
		<KitRows
			deck={
				<>
					<h3 className="g-sub">Deck</h3>
					{/* Six card-sized slots, three to a row, empty or not: one size whatever is in it (the team, 2026-12-19). */}
					<ul className="g-deck">
						{deck.map(({ slot, card, golds }) => (
							<li key={slot}>
								{/* The chips lie over the button, not in it: each is a link of its own, which a screen reader reads after the card. */}
								<div className="g-deck__place">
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
									<CardGolds golds={golds} />
								</div>
								{slot === BORROW_SLOT && <small>Borrowed</small>}
							</li>
						))}
					</ul>
					{deck.some(({ golds }) => goldsNeedCredit(golds)) && <GoldsCredit />}
				</>
			}
			parents={
				<>
					{/* Her affinity on the heading's line, where the parents start (plan-3 item 7), not under the stars. */}
					<div className="g-sub-row">
						<h3 className="g-sub">Parents</h3>
						{hasSparks && <AllSparksSwitch className="g-toggle" />}
						<PlanAffinity runner={runner} parents={plan.parents} book={book} />
					</div>
					{hasSparks && <GroupRacesSwitch className="g-toggle g-kin__races" />}
					{/* The wrappers a veteran's parents sit in (RacePage.tsx DeckAndParents): the same colours and widths. */}
					<div className="g-kin">
						<div className="g-kin__parents">
							{([1, 2] as const).map((position) => (
								<ParentPlace
									key={position}
									book={book}
									byGameId={byGameId}
									oshiIds={oshiIds}
									position={position}
									parent={parentAt(position)}
									lineage={lineage}
									lineageLoading={lineageLoading}
									sparkBook={sparkBook}
									sparksFailed={sparkList.isError}
									onPick={() => setOpen({ kind: "parent", position })}
									onSparks={() => setOpen({ kind: "sparks", position })}
								/>
							))}
						</div>
					</div>
					<InheritedStars parents={plan.parents} book={book} sparkBook={sparkBook} lineage={lineage} apt={runner.apt} />
					{refusal && (
						<p className="g-refused" role="alert">
							<CircleAlert aria-hidden="true" />
							{refusal}
						</p>
					)}

					{open?.kind === "card" && (
						<TrialsCardPicker
							book={book}
							runner={runner}
							plan={plan}
							slot={open.slot}
							borrowed={open.slot === BORROW_SLOT}
							title={`${slotName(open.slot)} for ${runner.name}`}
							cards={cards}
							skillsById={skillsById}
							owned={ownedForPicker(roster.data, "support")}
							selectedId={cardAt(open.slot)}
							onPick={(id) => edit((next) => withCard(next, open.slot, id))}
							onRemove={cardAt(open.slot) != null ? () => edit((next) => withCard(next, open.slot, null)) : undefined}
							onClose={() => setOpen(null)}
						/>
					)}
					{open?.kind === "parent" && (
						<ParentPicker
							book={book}
							runner={runner}
							position={open.position}
							current={parentAt(open.position)}
							other={parentAt(open.position === 1 ? 2 : 1)}
							onPick={(parent) => edit((next) => withParent(next, open.position, parent))}
							onRemove={() => edit((next) => withParent(next, open.position, null))}
							onClose={() => setOpen(null)}
						/>
					)}
					{open?.kind === "sparks" && (() => {
						const parent = parentAt(open.position)
						const uma = parent ? book.umasById.get(parent.uma) : undefined
						return uma ? (
							<SparkWindow
								// Null while the list loads or when it failed: the window says which.
								book={sparkBook}
								failed={sparkList.isError}
								uma={uma}
								sparks={parent?.sparks}
								// Every tap is saved, like the rest of the plan; the window stays open.
								onChange={(sparks) => onEdit((next) => withParentSparks(next, open.position, sparks))}
								onClose={() => setOpen(null)}
							/>
						) : null
					})()}
				</>
			}
		/>
	)
}

/**
 * One of a plan's two parents, as the card a veteran's parent is drawn as
 * (LineageCard.tsx): portrait, name, "Parent · UG5", her coloured
 * sparks, the count of her white ones, her own two parents. Where each part
 * comes from:
 *   - a linked veteran: her game file, HER two parents as the grandparents.
 *     Her grade and the player's label (or the game's memo) are on the list
 *     already, so they show before the file is in; the label tells two
 *     veterans of one outfit apart;
 *   - a Stronger runner's copied parent: her row in the veteran's file
 *     (lineageParent), like the veteran's own column;
 *   - a borrowed parent: the sparks the player typed. Her parents aren't typed;
 *   - a hand entry, or a veteran whose file didn't load: her name alone. A
 *     bare outfit says "Outfit only" (she adds no stars).
 * An empty place is the top of the same card, kept that short, with a plus.
 *
 * SHE IS STILL A CHOICE. The button at the end of her name's line opens the
 * parent window, and its press area is the whole card (teamTrials.css
 * `.g-parent__change`), so nothing sits inside a button. A borrowed parent's
 * Sparks button lies over that area with a press of its own.
 *
 * While her file (or the spark list) is on its way the rows it will fill
 * keep their height, so the card doesn't jump when it lands.
 */
function ParentPlace({ book, byGameId, oshiIds, position, parent, lineage, lineageLoading, sparkBook, sparksFailed, onPick, onSparks }: {
	book: TrialsBook
	byGameId: GameIdIndex
	oshiIds: ReadonlySet<number>
	position: 1 | 2
	parent: TrialsPlannedParent | undefined
	/** A Stronger runner's: the file her plan was copied from. */
	lineage: Lineage | null
	lineageLoading: boolean
	/** The game's spark list, which names the typed ones; null until it is in. */
	sparkBook: SparkBook | null
	sparksFailed: boolean
	/** Open the parent window. */
	onPick: () => void
	/** Open the spark window (a borrowed parent's). */
	onSparks: () => void
}) {
	const veteran = parent?.trained_uma != null ? book.veteransById.get(parent.trained_uma) : undefined
	// The same query the page's letters read (hooks/usePlanLetters.ts): one fetch between them.
	const detail = useVeteran(veteran?.has_game_data ? veteran.id : null)
	const game = useMemo(() => (detail.data ? readVeteranGame(detail.data.game_data, detail.data.sparks) : null), [detail.data])

	if (!parent) {
		return (
			<button type="button" className="g-parent-add" aria-label={`Add parent ${position}`} onClick={onPick}>
				<span className="g-parent-add__tile">
					<Plus aria-hidden="true" />
				</span>
				Parent {position}
			</button>
		)
	}

	const uma = book.umasById.get(parent.uma)
	const borrowed = parent.trained_uma == null
	const typed = borrowed && (parent.sparks?.length ?? 0) > 0
	const copied = lineageParent(parent, lineage)
	// Her sparks and her two parents, from whichever of the three has them.
	const known = game
		? { sparks: game.sparks, grandparents: game.parents }
		: typed
			? sparkBook && { sparks: typedSparks(parent.sparks, sparkBook), grandparents: [] }
			: copied
	const waiting = typed
		? !sparkBook && !sparksFailed
		: veteran?.has_game_data
			? !detail.data && !detail.isError
			: borrowed && lineageLoading
	const grade = veteran ? gradeLabel(veteran.rank_grade) : copied ? gradeLabel(copied.grade) : null
	const outfitOnly = !veteran && !typed && !copied && !waiting
	const line = ["Parent", grade, veteran && (veteran.label || veteran.memo), outfitOnly && "Outfit only"].filter(Boolean).join(" · ")
	// Her sparks can be typed (or typed again) unless a linked veteran's file holds them.
	const sparksButton = borrowed && !waiting && (
		<button type="button" className="g-parent__sparks" aria-label={`Sparks of parent ${position}`} onClick={onSparks}>
			{typed ? <Pencil aria-hidden="true" /> : <Plus aria-hidden="true" />}
			Sparks
		</button>
	)
	return (
		<LineageCard
			uma={uma}
			line={line}
			sparks={known?.sparks ?? null}
			grandparents={known?.grandparents ?? []}
			byGameId={byGameId}
			oshiIds={oshiIds}
			className="g-parent"
			action={
				<button type="button" className="g-parent__change" aria-label={`Parent ${position}: ${uma?.name ?? "Unknown uma"}`} onClick={onPick}>
					<ArrowLeftRight aria-hidden="true" />
				</button>
			}
			// With sparks to show it sits beside their count, so the card is a veteran's size; with none it is their row.
			aside={known && sparksButton}
		>
			{waiting && (
				<p className="g-names g-loading g-parent__wait" data-typed={typed ? "" : undefined} role="status">
					<Loader2 aria-hidden="true" />
					Loading…
				</p>
			)}
			{!known && sparksButton}
		</LineageCard>
	)
}

/**
 * A Stronger runner's lineage (teamTrialsLetters.Lineage): the game file of
 * the veteran her slot links (`book.lineageByPlan`), once it is in. Null for
 * any other plan, a bare plan slot (no key yet), or while it loads
 * (`loading`: her copied parents can't be told from bare outfits yet).
 */
function useLineage(key: string | undefined, book: TrialsBook): { lineage: Lineage | null; loading: boolean } {
	const id = key != null ? book.lineageByPlan?.get(key) : undefined
	const veteran = id != null ? book.veteransById.get(id) : undefined
	// The same query the page's letters read (hooks/usePlanLetters.ts): one fetch between them.
	const detail = useVeteran(veteran?.has_game_data ? veteran.id : null)
	const umasById = book.umasById
	const lineage = useMemo(() => {
		const game = detail.data ? readVeteranGame(detail.data.game_data, detail.data.sparks) : null
		return game ? { game, umasById } : null
	}, [detail.data, umasById])
	return { lineage, loading: Boolean(veteran?.has_game_data) && !detail.data && !detail.isError }
}

/**
 * What one parent passes on (teamTrialsLetters.parentLegacy): a linked
 * veteran's legacy once her record is in, a borrowed parent's typed sparks
 * once the spark list is, or a Stronger runner's copied parent's from her
 * lineage; null for a bare outfit with nothing typed, a hand entry, or a
 * record not in yet.
 */
function useParentLegacy(parent: TrialsPlannedParent | undefined, book: TrialsBook, sparkBook: SparkBook | null, lineage: Lineage | null) {
	const veteran = parent?.trained_uma != null ? book.veteransById.get(parent.trained_uma) : undefined
	// The same query the page's letters read (hooks/usePlanLetters.ts): one fetch between them.
	const detail = useVeteran(veteran?.has_game_data ? veteran.id : null)
	return useMemo(() => (parent ? parentLegacy(parent, detail.data, sparkBook, lineage) : null), [parent, detail.data, sparkBook, lineage])
}

/**
 * The blue and pink stars from her two parents, summed (inheritedStars). A
 * bare outfit with nothing typed has no sparks on record, so with no linked
 * or typed parent (or none loaded yet) nothing is drawn.
 *
 * A pink that moves one of her letters also shows the move, her own letter
 * to the one she starts with, by the rule Team Rank reads
 * (teamTrialsLetters.planStartLetters). Only the moves: a pink on a letter
 * already at A shows its stars alone. Like the figures, the moves count what
 * has loaded and rise as the rest arrives (a partial sum is a floor).
 */
function InheritedStars({ parents, book, sparkBook, lineage, apt }: {
	parents: TrialsPlannedParent[]
	book: TrialsBook
	sparkBook: SparkBook | null
	lineage: Lineage | null
	/** Her outfit's letters: a new career starts from them, a Stronger runner's too. */
	apt: Aptitudes
}) {
	// One hook per position, so the count never changes between renders.
	const first = useParentLegacy(parents.find((parent) => parent.position === 1), book, sparkBook, lineage)
	const second = useParentLegacy(parents.find((parent) => parent.position === 2), book, sparkBook, lineage)
	const legacies = [first, second].flatMap((legacy) => (legacy ? [legacy] : []))
	const stars = inheritedStars(legacies)
	const start = planStartLetters(apt, parents, legacies)
	if (stars.length === 0) return null
	return (
		<ul className="g-stars" aria-label="Stars from her parents">
			{stars.map((total) => {
				const key = total.kind === "aptitude" ? pinkAptitude(total.name) : null
				const moved = key && start[key] !== apt[key] ? key : null
				return (
					<li key={`${total.kind}:${total.name}`} data-spark={total.kind}>
						{total.name}
						<b>{total.stars}★</b>
						{moved && (
							<span className="g-stars__move">
								<Letter value={apt[moved]} />→<Letter value={start[moved]} />
							</span>
						)}
					</li>
				)
			})}
		</ul>
	)
}

const percent = (rate: number | null) => (rate === null ? "?" : `${Math.round(rate * 100)}%`)

/**
 * A column's strategy block (the team, 2026-12-19: too much height spent on
 * three things, the rank it adds, the aptitudes and a strategy picker;
 * notes/team-trials-plan-3.md, item 11). One row of
 * three boxes: her letter and rate for the race's distance and its surface,
 * and what she adds to Team Rank; under it the four strategies in one row,
 * each with her letter and what she would add on it, the one she runs
 * pressed. It replaced a sum of four boxes, a Team Rank band and four big
 * strategy cards, at under half the height.
 *
 * The sum starts from `score`: her evaluation (her column says it under her
 * name), or the target typed above it. With none there is nothing to add up:
 * the Team Rank box shows an en dash and the strategies no figure.
 *
 * It is the column's `g-lane__strat` row (RacePage.tsx, KitRows), so in a row
 * of columns the blocks start on one line. A strategy's mark shows only where
 * its button has room for it beside the name and letter (the stylesheet's
 * container query): a column can be under 19rem.
 */
export function StrategyBlock({ rules, race, apt, style, score, onChange }: {
	rules: TeamTrialsRules
	race: TrialsRace
	apt: Aptitudes
	style: TrialsStyle
	/** Her evaluation, or the target the sum starts from; null for neither. */
	score: number | null
	onChange: (style: TrialsStyle) => void
}) {
	const rates = slotRates(rules, apt, race, style)
	return (
		<div className="g-lane__strat">
			<div className="g-strat">
				<div className="g-box">
					<small>
						{race.distanceName} <Letter value={apt[race.distance]} />
					</small>
					<b>{percent(rates.distance)}</b>
				</div>
				<div className="g-box">
					<small>
						{race.surfaceName} <Letter value={apt[race.surface]} />
					</small>
					<b>{percent(rates.surface)}</b>
				</div>
				<div className="g-box g-strat__rank">
					<small>Team Rank</small>
					<b>{score != null ? formatPoints(ratingOf(rules, score, apt, race, style)) : "–"}</b>
				</div>
			</div>
			{score != null && ratingIsCeiling(apt, race, style) && <p className="g-names">At most (a letter is blank)</p>}
			<div className="g-strat__picks" role="group" aria-label="Strategy">
				{TRIALS_STYLES.map((each) => (
					<button key={each.key} type="button" className="g-strat__pick" aria-pressed={each.key === style} onClick={() => onChange(each.key as TrialsStyle)}>
						<span className="g-strat__pick-top">
							<StyleMark style={each.key} />
							<span>{each.label}</span>
							<Letter value={apt[each.key]} />
						</span>
						{/* A non-breaking space keeps the four buttons one height when there is no figure. */}
						<span className="g-strat__pick-fig">{score != null ? formatPoints(ratingOf(rules, score, apt, race, each.key)) : " "}</span>
					</button>
				))}
			</div>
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
			Target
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
