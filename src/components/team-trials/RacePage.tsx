/**
 * A race's own page (`/app/team-trials?race=mile`): the team's ask for a page
 * per distance, accepted by the owner on 2026-12-17 (notes/team-trials-plan-2.md,
 * PR 4). It replaced the slot's floating window, which covered the board and
 * opened on the side away from the uma.
 *
 * WHAT IS ON IT, left to right:
 *   - the race's places on the board's lineup (one to three by class, the Ace
 *     first), each a column: what the slot window held (her strategy block:
 *     what she adds to Team Rank and the four strategies; her base score),
 *     her figures across stored matches, and her deck and parents, read
 *     only, from her game data;
 *   - the past runners the player pinned from "Ran it before", each a column
 *     of her figures, deck and parents beside the active ones.
 * Under them, in a grid of its own so a plan never takes a place in the
 * runners' row: the race's planned runners no slot of that lineup holds (the
 * bench, PlannedRunnerColumn.tsx; PR 5.4), each a column of her target, what
 * it would add, and her deck and parents (PR 5.5), then "Plan an uma".
 * A bench plan the other lineup runs can be deleted from here too: the column
 * asks first, naming that lineup, and `deletePlan` takes her off it in the
 * same commit.
 *
 * A PLAN'S DECK AND PARENTS (PR 5.5) are edited in her column, wherever she
 * is: on the bench, in a slot that runs her, in a bare plan slot (whose first
 * edit makes her a planned runner, as a first target does), and for a
 * "Stronger" runner on the Goal, whose plan is made on purpose, by a button,
 * from the deck and parents her veteran has now (planFromVeteran). Her
 * target moves onto that plan with her.
 * Under the columns, "Ran it before": every veteran with figures in this race
 * who is not one of its runners now, with a pin to compare her and "Put in a
 * slot" to run her again. Every figure is
 * over the matches the player chose (`windowChoice`, the control over the
 * columns), so a pinned runner with none of them draws no column until the
 * choice covers her again.
 *
 * "MAKE ACTIVE" (plan-3 item 8) is on a plan slot's column, either lineup,
 * and on a Goal "Same uma, stronger" runner's: the player trained her, picks
 * the veteran she became (one not added yet is added in the Collection, which
 * the window links to), and the planner swaps her in on the Current lineup,
 * and on the Goal where it held her, in one edit (MakeActiveWindow.tsx,
 * teamTrialsLineup.ts `makeActive`). Her plan, held by no slot after that,
 * moves to the bench.
 *
 * A GUEST (trialsGuest.ts) gets the runners, the bench ("Put in a slot"
 * included), notes and the strip, and nothing that needs an account: every
 * runner is a plan (a deck and parents as an account's, a parent never a
 * veteran), with no figures, no skill lines, no "Ran it before", and no "Make
 * active", which swaps a plan for a veteran.
 *
 * MOVING AROUND. The strip at the top switches races in place (it replaces
 * the history entry, so the browser's Back still returns to the board in one
 * step). Its first button goes back to the board the way the browser would
 * when the page was opened from the board, else (a link straight to a race)
 * it swaps the page for the board. The planner owns the URL; this component
 * only calls back.
 *
 * "PUT IN A SLOT" (the team, 2026-12-21) is on a bench plan's column: the
 * player picks one of the race's places and she stands in it at once, on the
 * lineup the board shows (PutInSlotWindow.tsx, teamTrialsPlans.ts
 * `putInSlot`). It is the picker's "Plan ahead" pick started from her side: she
 * is still a plan there. "Make active" is the other thing, the veteran a
 * trained plan became. The planner makes the edit and offers its Undo.
 * A runner in "Ran it before" has the same button (the team, 2026-12-24): her
 * VETERAN goes in the place, as from the picker's list, on the strategy she
 * ran here last (`pastSlot`). One no longer in the Collection has no button,
 * since there is nobody to place. Once in, she is one of the race's runners,
 * so she leaves the list by herself, and a pin she had draws nothing.
 *
 * EVERY COLUMN spans the same twelve rows of its grid through a subgrid, one
 * per block: head, who (portrait and name), buttons, aim (the Goal's choice
 * and the target), strategy, base score, bonuses, match figures, skills
 * fired, deck, parents, note. So in a row of columns each block starts on
 * one line, whatever rows the blocks above it hold (the team, 2026-12-19:
 * the Ace's extra line pushed everything under it out of line), and a column
 * without a block leaves its row empty (KitRows, teamTrials.css).
 *
 * BUTTONS (change her, make her the Ace or active, remove, unpin, delete) are
 * right under her name in every kind of column, and nowhere else. They were
 * at the column's foot, a screen below the empty place's button and the
 * Goal's choice (the team, 2026-12-21).
 *
 * A PHONE (under 768px) shows one column at a time, the runners as tabs over
 * them. That is the stylesheet's doing (every column is in the markup, the
 * hidden ones `data-shown` absent), so nothing here reads the screen size at
 * render time (frontend-ui.md: /app is prerendered).
 *
 * Every edit is a function from lineup to lineup (utils/teamTrialsLineup.ts)
 * handed back through `onEdit`, as on the board. An edit that touches a plan
 * goes through `onCommit` instead, with the plan list and both lineups
 * together (utils/teamTrialsPlans.ts): a plan's strategy is every slot's that
 * holds her, on either lineup, and a bare plan slot's first target makes it a
 * planned runner.
 *
 * NOTES. Each column ends with the player's note on her (NoteBox.tsx), which
 * follows the uma: a veteran's note is the veteran's (the Collection edits
 * the same one), a plan's is the plan's. A Stronger runner shows her
 * veteran's, even once her new deck is planned: she is still that veteran,
 * and her note shouldn't change under the player because a deck was copied.
 * A bare plan slot's first note makes her a planned runner, as a first
 * target does. An API older than notes sends none, and no column draws one.
 */

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react"
import { Link } from "react-router-dom"
import { ArrowLeft, ArrowLeftRight, ArrowUpToLine, Copy, Crown, Loader2, Pin, PinOff, Plus, Trash2, UserCheck } from "lucide-react"
import { useOshiIds } from "../../hooks/useOshiIds"
import { toast } from "sonner"
import { failureText } from "../../services/galleryQueries"
import { useUpdateVeteran, useVeteran } from "../../services/trainedUmaQueries"
import { isPinOf, togglePin, useTrialsPins } from "../../services/trialsPinStore"
import type { CatalogueSkill } from "../../types/pvpTeam"
import type {
	StoredMatch, TeamTrialsRules, TrialsPlace, TrialsPlannedRunner, TrialsRaceKey, TrialsRaces, TrialsSlot, TrialsStyle,
} from "../../types/teamTrials"
import type { TrainedUma } from "../../types/trainedUma"
import {
	goalMode, makeAce, makeSame, makeStronger, newSlot, raceRating, removeRunner, setStyle, setTargets, slotAt, slotSubject, withoutPlan, type TrialsBook,
} from "../../utils/teamTrialsLineup"
import {
	benchFull, editPlan, heldBy, planFromVeteran, planSlot, plansOf, removePlan, slotToPlan, updatePlan, withPlanStyle, PLANS_PER_RACE,
} from "../../utils/teamTrialsPlans"
import { slotOffer } from "../../utils/teamTrialsOffer"
import {
	TRIALS_RACES, bestStyle, formatPoints, trialsRace, type TrialsRace,
} from "../../utils/teamTrialsRating"
import { pastRunners, statsKey, type PastRunner, type RunnerStats, type SkillFire } from "../../utils/teamTrialsStats"
import { runnerKeyOf, veteransByRunner } from "../../utils/trainedUmaKeys"
import { readVeteranGame, type GameIdIndex, type VeteranGame } from "../../utils/veteranGameData"
import { gradeLabel } from "../../utils/veteranGrade"
import { AllSparksSwitch, GroupRacesSwitch, ParentCard } from "../collection/LineageCard"
import { TrainingDeck } from "../collection/VeteranCard"
import { GoalChoice } from "./GoalChoice"
import { Chip, GameButton } from "./gamePieces"
import { MAKE_ACTIVE, MakeActiveWindow } from "./MakeActiveWindow"
import { LaneNote, NoteRow, VeteranLaneNote } from "./NoteBox"
import { KitRows, PlanKit, PlannedRunnerColumn, StrategyBlock, TargetField, type DeckCatalogue, type PlanEdit } from "./PlannedRunnerColumn"
import { PUT_IN_SLOT, PutInSlotWindow } from "./PutInSlotWindow"
import { EmptyPortrait, RoundPortrait } from "./RoundPortrait"
import { useMakeAceMotion } from "./useMakeAceMotion"
import { RunnerStatsLines } from "./RunnerStatsLines"
import { SlotOfferLines } from "./SlotOfferLines"
import { useTrialsGuest } from "./trialsGuest"

/** What the page knows of the account's stored matches: not read yet, failed, or in. */
export type RaceMatches =
	| { status: "loading" }
	| { status: "error" }
	| { status: "ready"; matches: StoredMatch[]; stats: ReadonlyMap<string, RunnerStats>; fires: ReadonlyMap<string, SkillFire[]> | null }

/**
 * An edit that touches plans: the new plan list, and either lineup when a
 * slot changed with it. `races` is the lineup on the board, `other` the
 * other one (the planner works out which is which).
 */
export interface RacePageChange {
	plans: readonly TrialsPlannedRunner[]
	races?: TrialsRaces
	other?: TrialsRaces
}

export function RacePage({ raceKey, rules, book, races, current, other, otherName, plans, refusals, plansKeepNotes, perRace, goal, skillsById, cards, byGameId, matches, windowChoice, support, teamRank, startAt, fromBoard, onEdit, onCommit, onMakeActive, onPutInSlot, onPick, onNewPlan, onBack }: {
	raceKey: TrialsRaceKey
	rules: TeamTrialsRules
	book: TrialsBook
	/** The lineup on the board (the Current or the Goal): whose runners the page shows. */
	races: TrialsRaces
	/** The Current lineup: what the Goal's three-way choice compares a place with. */
	current: TrialsRaces
	/** The lineup NOT on the board: a bench plan it holds comes off it when deleted, and her strategy changes there too. */
	other: TrialsRaces
	/** That lineup's name in a sentence ("goal lineup"), for Delete's question on a bench plan it holds. */
	otherName: string
	/** Every planned runner on the account (the page shows this race's). */
	plans: readonly TrialsPlannedRunner[]
	/** The server's sentence for each plan it turned down, by key (hooks/useTrialsLineups.ts). */
	refusals: ReadonlyMap<string, string>
	/** Whether the API keeps notes, as the plans it sent say; null before it has sent one (hooks/useTrialsLineups.ts). */
	plansKeepNotes: boolean | null
	perRace: number
	/** The Goal lineup is showing: targets count. */
	goal: boolean
	skillsById: Map<number, CatalogueSkill>
	/** The support cards, for a plan's deck. */
	cards: DeckCatalogue
	byGameId: GameIdIndex
	/** The stored matches the figures are over: already narrowed to the player's choice. */
	matches: RaceMatches
	/** The choice itself (WindowChoice), or null for an account with no stored match, and for a guest. */
	windowChoice: ReactNode
	/** The newest match's support bonus, read now or stored, for "With bonuses"; null before there is one. */
	support: number | null
	/** The Current lineup's Team Rank, for the opponent bonus line. */
	teamRank: number
	/** Which place's tab a phone opens on: the slot tapped on the board. */
	startAt: number
	/** The page was opened from the board, so going back is the browser's Back. */
	fromBoard: boolean
	onEdit: (next: TrialsRaces) => void
	onCommit: (change: RacePageChange) => void
	/** A trained plan's veteran: the planner makes her the active runner for the slot pressed at `place` on this page's lineup. */
	onMakeActive: (place: TrialsPlace, veteran: TrainedUma) => void
	/** A bench plan or a past runner (`slot`) put in a place of this page's lineup: the planner makes the edit and offers Undo. */
	onPutInSlot: (place: TrialsPlace, slot: TrialsSlot) => void
	/** Open the picker for a place on this race. */
	onPick: (place: TrialsPlace) => void
	/** Open the picker for a new plan on this race's bench. */
	onNewPlan: () => void
	onBack: () => void
}) {
	const race = trialsRace(raceKey)
	const guest = useTrialsGuest()
	const pins = useTrialsPins()
	const oshiIds = useOshiIds()
	const column = races[race.key]
	const places = column.slice(0, perRace)

	// This race's runners now, and every veteran, by the key of her figures (utils/trainedUmaKeys.ts).
	const active = useMemo(() => {
		const keys = new Set<string>()
		for (const slot of column.slice(0, perRace)) {
			const key = slot?.trained_uma != null ? runnerKeyOf(book.veteransById.get(slot.trained_uma), book.umasById) : null
			if (key != null) keys.add(key)
		}
		return keys
	}, [column, perRace, book])
	const veterans = useMemo(() => veteransByRunner(book.veteransById.values(), book.umasById), [book])
	const past = useMemo(
		() => (matches.status === "ready" ? pastRunners(matches.stats, matches.matches, race.key, active, veterans) : []),
		[matches, race.key, active, veterans]
	)
	// Pins are filtered against the figures at render: a pin whose runner is active again, or
	// has no figures (yet), draws nothing, and storage keeps it (trialsPinStore.ts).
	const pinned = [...new Set((pins[race.key] ?? []).flatMap((pin) => past.find((runner) => isPinOf(pin, runner.stats)) ?? []))]
	// The bench: this race's plans that no slot of the board's lineup holds, in bench order.
	const bench = plansOf(plans, race.key).filter((plan) => !heldBy(races, plan.key))
	const full = benchFull(plans, race.key)
	// Whether the API keeps notes: any plan or veteran IT sent carries the field
	// (an API older than notes sends it on none). Only what the server sent
	// counts, never the page's own plans: a plan made here has no note until one
	// is typed, and the page's copy never takes a save's answer back, so a new
	// account's first plan once hid every box until a reload. An account with
	// no plan and no veteran on record has nothing to tell by, and gets the box,
	// as the Collection's form does (VeteransTab.tsx): today's API keeps notes,
	// and the saver says so if an older one answers without the field.
	const notesOn = useMemo(() => {
		const told = [...book.veteransById.values()].map((veteran) => veteran.note !== undefined)
		if (plansKeepNotes !== null) told.push(plansKeepNotes)
		return told.length === 0 || told.includes(true)
	}, [plansKeepNotes, book.veteransById])
	const updateVeteran = useUpdateVeteran()
	/** A veteran's note, on the veteran (the box waits out the typing: each save is a request of its own). */
	const veteranNote = (veteran: TrainedUma, note: string) =>
		updateVeteran.mutate({ id: veteran.id, changes: { note } }, { onError: (error) => toast.error(failureText(error, "Your note wasn't saved.")) })
	// The place whose "Make active" window is open, and who is there (gone if an edit emptied it).
	const [activating, setActivating] = useState<TrialsPlace | null>(null)
	const activeSlot = activating ? slotAt(races, activating) : null
	const activeUma = activeSlot ? book.umasById.get(activeSlot.uma) : undefined
	// Whose "Put in a slot" window is open: a bench plan by her key, or a past runner by her figures'
	// key. The slot she would make is looked up here, so the window goes once she leaves her list.
	const [puttingIn, setPuttingIn] = useState<{ from: "bench" | "past"; key: string } | null>(null)
	const incoming = ((): TrialsSlot | null => {
		if (puttingIn?.from === "bench") {
			const plan = bench.find((each) => each.key === puttingIn.key)
			return plan ? planSlot(plan) : null
		}
		const runner = puttingIn ? past.find((each) => each.stats.key === puttingIn.key) : undefined
		return runner ? pastSlot(runner, book) : null
	})()

	/** A plan's strategy, on her and on every slot of either lineup that holds her (the plan owns it). */
	const planStyle = (key: string, style: TrialsStyle) =>
		onCommit({ plans: updatePlan(plans, key, { style }), races: withPlanStyle(races, key, style), other: withPlanStyle(other, key, style) })
	/**
	 * A bench plan deleted: off every slot that runs her (the other lineup's,
	 * when it holds her; this one never does, or she would not be on its
	 * bench), and off the list, in one commit, which the saver sends lineups
	 * first. Only a lineup that changed goes in: `races` on the Goal may be the
	 * Current lineup it reads as, and handing that back would write the Goal.
	 */
	const deletePlan = (key: string) => {
		const change: RacePageChange = { plans: removePlan(plans, key) }
		const here = withoutPlan(races, key)
		if (here !== races) change.races = here
		const there = withoutPlan(other, key)
		if (there !== other) change.other = there
		onCommit(change)
	}
	/**
	 * A slot's target. A slot with a plan writes the plan's. A bare plan slot's
	 * first target makes her a planned runner (the owner's rule: a plan slot
	 * becomes one on the player's first edit of it), unless the race's list is
	 * full, when the target stays on the slot as before. A stronger runner's
	 * stays on her slot (her plan comes with her deck, PR 5.5).
	 */
	const slotTarget = (place: TrialsPlace, slot: TrialsSlot, target: number | null) => {
		if (slot.planned_runner != null && book.plansByKey?.has(slot.planned_runner)) {
			onCommit({ plans: updatePlan(plans, slot.planned_runner, { target_score: target }) })
			return
		}
		const made = slotSubject(slot, book).kind === "plan" ? slotToPlan(races, place, plans, crypto.randomUUID(), target) : null
		if (made) onCommit(made)
		else onEdit(setTargets(races, place, { target_score: target }))
	}
	/**
	 * A deck or parent edit for the plan a slot runs. A bare plan slot has none
	 * yet: the first such edit makes her one, as a first target does. So does
	 * a stronger runner's "Plan her new deck" (with `start`, her veteran's deck
	 * and parents), her target moving onto the plan. Nothing happens when the
	 * race's list is full; the column says so instead of offering the edit.
	 */
	const slotPlanEdit = (place: TrialsPlace, slot: TrialsSlot, edit: PlanEdit, start?: Pick<TrialsPlannedRunner, "cards" | "parents">) => {
		if (slot.planned_runner != null && book.plansByKey?.has(slot.planned_runner)) {
			onCommit({ plans: editPlan(plans, slot.planned_runner, edit) })
			return
		}
		const key = crypto.randomUUID()
		const made = slotToPlan(races, place, plans, key, slot.target_score, start)
		if (made) onCommit({ races: made.races, plans: editPlan(made.plans, key, edit) })
	}
	/** A slot's strategy: her plan's when she has one. */
	const slotStyle = (place: TrialsPlace, slot: TrialsSlot, style: TrialsStyle) => {
		if (slot.planned_runner != null && book.plansByKey?.has(slot.planned_runner)) planStyle(slot.planned_runner, style)
		else onEdit(setStyle(races, place, style))
	}

	// The phone's tab: a place by its index, or a pinned runner by her figures' key.
	const [shown, setShown] = useState<string>(`place-${Math.min(startAt, places.length - 1)}`)
	const tabs: Array<{ id: string; label: string }> = [
		...places.map((slot, index) => ({
			id: `place-${index}`,
			label: slot ? (book.umasById.get(slot.uma)?.name ?? "Unknown uma") : `Slot ${index + 1}`,
		})),
		...bench.map((plan) => ({ id: `plan-${plan.key}`, label: book.umasById.get(plan.uma)?.name ?? "Unknown uma" })),
		...pinned.map((runner) => ({ id: `pin-${runner.stats.key}`, label: pastName(runner, book) })),
	]
	// A tab that went away (her pin removed) falls back to the first.
	const shownId = tabs.some((tab) => tab.id === shown) ? shown : tabs[0]?.id

	// Opened from a slot low on the board, the window keeps the board's scroll and the strip
	// is off screen: bring the page's top into view once, on arrival (an effect, never at render).
	// A switch on the strip remounts the page too (keyed by race), but the strip was in view then.
	const top = useRef<HTMLDivElement>(null)
	useEffect(() => {
		const page = top.current
		// Out of view is above the pinned band's foot (TrialsBar), not the window's edge.
		// On a phone the band scrolls away, and the edge is what counts.
		const pinned = Math.max(0, document.querySelector("[data-trials-band]")?.getBoundingClientRect().bottom ?? 0)
		if (page && page.getBoundingClientRect().top < pinned) page.scrollIntoView({ block: "start" })
	}, [])

	const lanes = useRef<HTMLDivElement>(null)
	const passToAce = useMakeAceMotion(lanes)

	/** The key of the slot's veteran's figures. A plan has none. */
	const keyOf = (slot: TrialsSlot) => (slot.trained_uma != null ? runnerKeyOf(book.veteransById.get(slot.trained_uma), book.umasById) : null)
	const statsOf = (slot: TrialsSlot): RunnerStats | null | undefined => {
		if (matches.status !== "ready") return undefined
		const key = keyOf(slot)
		return key != null ? (matches.stats.get(statsKey(key, race.key)) ?? null) : null
	}
	/** Her skills with how often they fired here; null while they load, or when no match of hers had a replay. */
	const firesOf = (key: string | null): SkillFire[] | null =>
		matches.status === "ready" && key != null ? (matches.fires?.get(statsKey(key, race.key)) ?? null) : null

	return (
		<div className="g-race" ref={top}>
			<RaceStrip rules={rules} book={book} races={races} perRace={perRace} goal={goal} on={race.key} fromBoard={fromBoard} onBack={onBack} />

			{tabs.length > 1 && (
				<div className="g-seg g-race__tabs" role="tablist" aria-label={`${race.label} runners`}>
					{tabs.map((tab) => (
						<button key={tab.id} type="button" role="tab" aria-selected={tab.id === shownId} onClick={() => setShown(tab.id)}>
							{tab.label}
						</button>
					))}
				</div>
			)}

			{windowChoice && <div className="g-race__window">{windowChoice}</div>}

			<div ref={lanes} className="g-lanes">
				{places.map((slot, index) => {
					const place = { race: race.key, index }
					const id = `place-${index}`
					return slot ? (
						<RunnerColumn
							key={id}
							shown={id === shownId}
							rules={rules}
							book={book}
							race={race}
							place={place}
							slot={slot}
							goal={goal}
							currentSlot={slotAt(current, place)}
							skillsById={skillsById}
							byGameId={byGameId}
							oshiIds={oshiIds}
							stats={statsOf(slot)}
							fires={firesOf(keyOf(slot))}
							support={support}
							teamRank={teamRank}
							cards={cards}
							full={full}
							notesOn={notesOn}
							refusal={slot.planned_runner != null ? (refusals.get(slot.planned_runner) ?? null) : null}
							onVeteranNote={veteranNote}
							onEdit={(edit) => onEdit(edit(races))}
							onPlanEdit={(edit) => slotPlanEdit(place, slot, edit)}
							onPlanFrom={(game) => {
								const uma = book.umasById.get(slot.uma)
								if (uma) slotPlanEdit(place, slot, (plan) => plan, planFromVeteran(game, byGameId, uma))
							}}
							onTarget={(target) => slotTarget(place, slot, target)}
							onStyle={(style) => slotStyle(place, slot, style)}
							onGoalMode={(mode) => {
								if (mode === "same") onEdit(makeSame(races, place, current, book))
								else if (mode === "stronger") onEdit(makeStronger(races, place, current, book))
								else onPick(place)
							}}
							onPick={() => onPick(place)}
							onMakeActive={() => setActivating(place)}
							onAce={() => {
								passToAce(place.index)
								onEdit(makeAce(races, place))
								// She is the first column now: on a phone, stay on her.
								setShown("place-0")
							}}
						/>
					) : (
						<section key={id} className="g-lane" data-shown={id === shownId ? "" : undefined} aria-label={placeTitle(race, index)}>
							<RunnerHead title={bandTitle(index)} />
							<div className="g-lane__body g-lane__body--empty">
								<button type="button" className="g-slot" aria-label="Add an uma" onClick={() => onPick(place)}>
									<EmptyPortrait ace={index === 0} size="md" />
									<span className="g-name">Add an uma</span>
								</button>
							</div>
						</section>
					)
				})}
				{pinned.map((runner) => {
					const id = `pin-${runner.stats.key}`
					return (
						<PastColumn
							key={id}
							shown={id === shownId}
							race={race}
							runner={runner}
							book={book}
							byGameId={byGameId}
							oshiIds={oshiIds}
							fires={firesOf(runner.stats.key)}
							notesOn={notesOn}
							onVeteranNote={veteranNote}
							onUnpin={() => togglePin(race.key, runner.stats)}
						/>
					)
				})}
			</div>

			{/* The bench: its own grid under the runners, so a plan never takes a place in their row. */}
			{bench.length > 0 && (
				<div className="g-lanes g-lanes--bench">
					{bench.map((plan) => {
						const id = `plan-${plan.key}`
						return (
							<PlannedRunnerColumn
								key={id}
								shown={id === shownId}
								rules={rules}
								book={book}
								race={race}
								plan={plan}
								heldOn={heldBy(other, plan.key) ? otherName : null}
								cards={cards}
								skillsById={skillsById}
								refusal={refusals.get(plan.key) ?? null}
								notesOn={notesOn}
								onPutIn={() => setPuttingIn({ from: "bench", key: plan.key })}
								onTarget={(target) => onCommit({ plans: updatePlan(plans, plan.key, { target_score: target }) })}
								onStyle={(style) => planStyle(plan.key, style)}
								onPlanEdit={(edit) => onCommit({ plans: editPlan(plans, plan.key, edit) })}
								onDelete={() => deletePlan(plan.key)}
							/>
						)
					})}
				</div>
			)}

			<div className="g-bench">
				<GameButton icon={Plus} small disabled={full} onClick={onNewPlan}>
					Plan an uma
				</GameButton>
				{full && <span className="g-names">Plans full ({PLANS_PER_RACE})</span>}
			</div>

			{/* A guest has no stored matches, so nobody "ran it before". */}
			{!guest && (
				<RanBefore
					race={race}
					matches={matches}
					past={past}
					book={book}
					pinned={pinned.map((runner) => runner.stats.key)}
					onPutIn={(runner) => setPuttingIn({ from: "past", key: runner.stats.key })}
				/>
			)}

			{activating && activeSlot && activeUma && (
				<MakeActiveWindow
					book={book}
					race={race}
					slot={activeSlot}
					uma={activeUma}
					current={current}
					onPick={(veteran) => {
						onMakeActive(activating, veteran)
						setActivating(null)
					}}
					onClose={() => setActivating(null)}
				/>
			)}

			{incoming && (
				<PutInSlotWindow
					book={book}
					race={race}
					races={races}
					perRace={perRace}
					goal={goal}
					uma={incoming.uma}
					onPick={(index) => {
						onPutInSlot({ race: race.key, index }, incoming)
						setPuttingIn(null)
						// On a phone, show her in her new place (a plan's bench tab is gone, a past runner's pinned one too).
						setShown(`place-${index}`)
					}}
					onClose={() => setPuttingIn(null)}
				/>
			)}
		</div>
	)
}

/** "Mile · Slot 2", "Mile · Slot 1 · Ace": a column's name for a screen reader, as the slot window's title was. */
const placeTitle = (race: TrialsRace, index: number) => `${race.label} · Slot ${index + 1}${index === 0 ? " · Ace" : ""}`
/** What the column's band shows: "Slot 2". The strip above already names the race, and the Ace wears the Ace mark. */
const bandTitle = (index: number) => `Slot ${index + 1}`

const pastName = (runner: PastRunner, book: TrialsBook) => (runner.uma != null ? book.umasById.get(runner.uma)?.name : undefined) ?? "Unknown uma"

/**
 * The slot a past runner makes: her veteran, on the strategy she ran here in
 * her newest stored match. A match whose file didn't say leaves the one the
 * picker starts a veteran on (bestStyle). Null when she is no longer in the
 * Collection.
 */
function pastSlot({ veteran, style }: PastRunner, book: TrialsBook): TrialsSlot | null {
	if (!veteran) return null
	return newSlot(veteran.uma, style ?? bestStyle(veteran.apt, veteran.running_style, book.umasById.get(veteran.uma)?.apt), veteran.id)
}

/**
 * The five races, the open one lit, each with what it adds to Team Rank on
 * the board's lineup, and the way back to the board in front of them.
 *
 * Each race is a link that REPLACES this history entry and keeps its state,
 * so after any number of switches one Back still lands on the board.
 */
function RaceStrip({ rules, book, races, perRace, goal, on, fromBoard, onBack }: {
	rules: TeamTrialsRules
	book: TrialsBook
	races: TrialsRaces
	perRace: number
	goal: boolean
	on: TrialsRaceKey
	fromBoard: boolean
	onBack: () => void
}) {
	return (
		<nav className="g-strip" aria-label="Races">
			<button type="button" className="g-strip__back" onClick={onBack}>
				<ArrowLeft aria-hidden="true" />
				<span>Board</span>
			</button>
			<ol>
				{TRIALS_RACES.map((race) => (
					<li key={race.key}>
						<Link
							to={{ search: `?race=${race.key}` }}
							replace
							state={{ fromBoard }}
							className="g-strip__race"
							aria-current={race.key === on ? "page" : undefined}
						>
							<b>{race.label}</b>
							<small title="Team Rank">{formatPoints(raceRating(rules, races, race, perRace, book, goal))}</small>
						</Link>
					</li>
				))}
			</ol>
		</nav>
	)
}

/** A column's header band: the place's name, or "Ran it before" over a pinned runner. */
function RunnerHead({ title, tone }: { title: string; tone?: "past" }) {
	return (
		<header className="g-lane__head" data-tone={tone}>
			<h2>{title}</h2>
		</header>
	)
}

/**
 * One active runner: what the slot window held, her figures, then her deck
 * and parents. A veteran's are read only, from her game data. A plan's (a
 * plan slot's, a stronger runner's once she has a plan) are the plan's, to
 * edit (PlanKit).
 */
function RunnerColumn({ shown, rules, book, race, place, slot, goal, currentSlot, skillsById, byGameId, oshiIds, stats, fires, support, teamRank, cards, full, notesOn, refusal, onEdit, onTarget, onStyle, onPlanEdit, onPlanFrom, onVeteranNote, onGoalMode, onPick, onMakeActive, onAce }: {
	shown: boolean
	rules: TeamTrialsRules
	book: TrialsBook
	race: TrialsRace
	place: TrialsPlace
	slot: TrialsSlot
	goal: boolean
	/** The Current lineup's slot in the same place (the Goal's choice reads it). */
	currentSlot: TrialsSlot | null
	skillsById: Map<number, CatalogueSkill>
	byGameId: GameIdIndex
	oshiIds: ReadonlySet<number>
	/** Her figures here; null for none, undefined while the matches load. */
	stats: RunnerStats | null | undefined
	fires: SkillFire[] | null
	support: number | null
	teamRank: number
	cards: DeckCatalogue
	/** The race's list of plans is full: a slot with no plan can't become one. */
	full: boolean
	/** The API keeps notes: draw her Note row's box. */
	notesOn: boolean
	/** The server's sentence for her plan's last save, when it turned her down. */
	refusal: string | null
	onEdit: (edit: (races: TrialsRaces) => TrialsRaces) => void
	/** Her target and strategy: the page decides whether they are the slot's or her plan's. */
	onTarget: (target: number | null) => void
	onStyle: (style: TrialsStyle) => void
	/** A deck or parent edit for her plan (the page makes the plan when she has none). */
	onPlanEdit: (edit: PlanEdit) => void
	/** A stronger runner's plan, from her veteran's game data (null: none on record, the plan starts empty). */
	onPlanFrom: (game: VeteranGame | null) => void
	/** Save her veteran's note. */
	onVeteranNote: (veteran: TrainedUma, note: string) => void
	onGoalMode: (mode: "same" | "stronger" | "else") => void
	onPick: () => void
	/** Open "Make active": offered on a plan, and on the Goal's stronger runner (the column decides). */
	onMakeActive: () => void
	onAce: () => void
}) {
	const guest = useTrialsGuest()
	const title = placeTitle(race, place.index)
	const band = bandTitle(place.index)
	const subject = slotSubject(slot, book)
	const name = subject.uma?.name ?? "Unknown uma"
	// What the sum starts from: her evaluation, or the target where a target counts
	// (a stronger runner with no target yet counts her evaluation: goalScore).
	// Her letters are the subject's either way (a plan's are the ones she starts with once a parent is picked).
	const usesTarget = subject.kind === "plan" || (goal && subject.kind === "stronger")
	const score = usesTarget ? subject.goalScore : subject.score
	// The runners still to train are the ones a veteran can now stand in for (plan-3 item 8): the
	// same two that count a target. Her outfit must be known: only its veterans are offered.
	// Not for a guest, who has no veterans.
	const canMakeActive = !guest && usesTarget && subject.uma !== undefined
	const apt = subject.apt
	const veteran = subject.veteran

	return (
		<section className="g-lane" data-shown={shown ? "" : undefined} aria-label={title}>
			<RunnerHead title={band} />
			<div className="g-lane__who">
				<div className="g-who">
					<RoundPortrait
						size="md"
						src={subject.uma?.portrait ?? subject.uma?.image}
						trained={subject.uma?.trained_icon}
						ace={place.index === 0}
						grade={subject.veteran ? gradeLabel(subject.veteran.rank_grade) : null}
						style={slot.style}
						tag={subject.kind === "plan" ? "planned" : subject.kind === "stronger" ? "stronger" : undefined}
						plan={subject.kind === "plan"}
					/>
					<div>
						<h3>{name}</h3>
						{/* Her evaluation, under her name as the game shows it: the strategy block starts
						    from it unless a target counts. A plan has none (her target is the field below).
						    "Planned" and "Stronger" are the portrait's tag and her strategy is the pressed
						    button below, so neither is said again here. */}
						{subject.kind !== "plan" && (
							<p>
								{subject.score != null ? (
									<span className="g-fig">
										<b>{formatPoints(subject.score)}</b>
									</span>
								) : (
									<Chip>No score</Chip>
								)}
							</p>
						)}
					</div>
				</div>
			</div>
			<div className="g-lane__acts">
				<GameButton icon={ArrowLeftRight} go small onClick={onPick}>
					Change uma
				</GameButton>
				{canMakeActive && (
					<GameButton icon={UserCheck} small onClick={onMakeActive}>
						{MAKE_ACTIVE}
					</GameButton>
				)}
				{place.index > 0 && (
					<GameButton icon={Crown} small onClick={onAce}>
						Make Ace
					</GameButton>
				)}
				<GameButton icon={Trash2} small onClick={() => onEdit((races) => removeRunner(races, place))}>
					Remove
				</GameButton>
			</div>
			{/* What she is for: the Goal's three-way choice, and the target where one counts. Neither, and the row is empty. */}
			<div className="g-lane__aim">
				{/* A guest with nobody here on the Current lineup has nothing to choose between. */}
				{goal && !(guest && currentSlot === null) && (
					<GoalChoice
						mode={goalMode(slot, currentSlot)}
						hasCurrent={currentSlot !== null}
						hasVeteran={currentSlot?.trained_uma != null}
						onChoose={onGoalMode}
					/>
				)}
				{usesTarget && (
					<TargetField
						// Keyed by the place and uma, so another runner's column never shows this one's half-typed number.
						key={`${place.race}:${place.index}:${slot.uma}`}
						value={subject.target}
						now={subject.kind === "stronger" ? subject.score : null}
						onChange={onTarget}
					/>
				)}
			</div>
			{/* From her evaluation, or from the target above where a target counts. */}
			<StrategyBlock rules={rules} race={race} apt={apt} style={slot.style} score={score} onChange={onStyle} />
			{subject.veteran && (
				<>
					<SlotOfferLines
						rules={rules}
						offer={slotOffer(rules, subject.veteran, race, slot.style, skillsById)}
						ace={place.index === 0}
						support={support}
						teamRank={teamRank}
					/>
					<Figures stats={stats} fires={fires} />
				</>
			)}
			{subject.uma && (subject.plan || subject.kind === "plan") ? (
				// Her plan's deck and parents, to edit. A bare plan slot starts empty, and its first edit makes the plan.
				!subject.plan && full ? (
					<KitRows deck={<p className="g-names">Plans full ({PLANS_PER_RACE})</p>} />
				) : (
					<PlanKit
						book={book}
						runner={subject.uma}
						plan={subject.plan ?? { uma: slot.uma, style: slot.style, cards: [], parents: [] }}
						cards={cards}
						skillsById={skillsById}
						refusal={refusal}
						onEdit={onPlanEdit}
					/>
				)
			) : subject.veteran ? (
				<DeckAndParents
					veteran={subject.veteran}
					byGameId={byGameId}
					oshiIds={oshiIds}
					// A stronger runner is retrained: her new deck and parents start as a copy of these.
					onPlan={subject.kind === "stronger" && !full ? onPlanFrom : undefined}
				/>
			) : (
				<KitRows />
			)}
			<NoteRow>
				{/* Her veteran's note (a Stronger runner's too), else her plan's. A bare plan slot's
				    first note makes the plan, so there is none to offer when the race's list is full.
				    Keyed by who she is, never by the plan's key: that key is born on the first
				    keystroke, and a new key would rebuild the box under the player's cursor. */}
				{notesOn && veteran ? (
					<VeteranLaneNote key={`veteran-${veteran.id}`} value={veteran.note ?? ""} onSave={(note) => onVeteranNote(veteran, note)} />
				) : notesOn && (subject.plan || !full) ? (
					<LaneNote key={`plan-${slot.uma}`} value={subject.plan?.note ?? ""} onSave={(note) => onPlanEdit((plan) => ({ ...plan, note }))} />
				) : null}
			</NoteRow>
		</section>
	)
}

/** Her figures across stored matches, once they have loaded (RunnerStatsLines draws them as they are). */
function Figures({ stats, fires }: { stats: RunnerStats | null | undefined; fires: SkillFire[] | null }) {
	if (stats === undefined) {
		return (
			<div className="g-lane__runs">
				<p className="g-names g-loading" role="status">
					<Loader2 aria-hidden="true" />
					Loading…
				</p>
			</div>
		)
	}
	return <RunnerStatsLines stats={stats} fires={fires} />
}

/** A past runner the player pinned: who she is, her figures here, her deck and parents. */
function PastColumn({ shown, race, runner, book, byGameId, oshiIds, fires, notesOn, onVeteranNote, onUnpin }: {
	shown: boolean
	race: TrialsRace
	runner: PastRunner
	book: TrialsBook
	byGameId: GameIdIndex
	oshiIds: ReadonlySet<number>
	fires: SkillFire[] | null
	notesOn: boolean
	onVeteranNote: (veteran: TrainedUma, note: string) => void
	onUnpin: () => void
}) {
	const uma = runner.uma != null ? book.umasById.get(runner.uma) : undefined
	const veteran = runner.veteran
	const name = pastName(runner, book)
	return (
		<section className="g-lane" data-past="" data-shown={shown ? "" : undefined} aria-label={`${name}, ran ${race.label} before`}>
			<RunnerHead title="Pinned" tone="past" />
			<div className="g-lane__who">
				<div className="g-who">
					<RoundPortrait size="md" src={uma?.portrait ?? uma?.image} trained={uma?.trained_icon} grade={runner.veteran ? gradeLabel(runner.veteran.rank_grade) : null} />
					<div>
						<h3>{name}</h3>
						<p>
							{runner.veteran?.rank_score != null ? (
								<span className="g-fig">
									<b>{formatPoints(runner.veteran.rank_score)}</b>
								</span>
							) : (
								!runner.veteran && <Chip>Not in Collection</Chip>
							)}
						</p>
					</div>
				</div>
			</div>
			<div className="g-lane__acts">
				<GameButton icon={PinOff} small onClick={onUnpin}>
					Unpin
				</GameButton>
			</div>
			{/* Her figures and skills on the runners' own rows, level with theirs. */}
			<RunnerStatsLines stats={runner.stats} fires={fires} />
			{runner.veteran ? <DeckAndParents veteran={runner.veteran} byGameId={byGameId} oshiIds={oshiIds} /> : <KitRows />}
			<NoteRow>
				{/* Her veteran's note; a runner no longer in the Collection has nowhere to keep one. */}
				{notesOn && veteran && <VeteranLaneNote key={veteran.id} value={veteran.note ?? ""} onSave={(note) => onVeteranNote(veteran, note)} />}
			</NoteRow>
		</section>
	)
}

/**
 * Her deck and her two parents (with theirs), read only, from her game data
 * (utils/veteranGameData.ts), drawn by the Collection's own pieces. The list
 * of veterans carries no game data, so each runner's record is fetched here,
 * once, the way her Collection card fetches it (and from the same cache).
 */
function DeckAndParents({ veteran, byGameId, oshiIds, onPlan }: {
	veteran: TrainedUma
	byGameId: GameIdIndex
	oshiIds: ReadonlySet<number>
	/** A stronger runner: "Plan her new deck", copied from these once (null when she has none on record). */
	onPlan?: (game: VeteranGame | null) => void
}) {
	const detail = useVeteran(veteran.has_game_data ? veteran.id : null)
	const game = useMemo(() => (detail.data ? readVeteranGame(detail.data.game_data, detail.data.sparks) : null), [detail.data])
	// Her deck, and her parents, as the column's two kit rows (KitRows).
	let deck: ReactNode = null
	let parents: ReactNode = null
	// Nothing on record draws nothing: an empty space says it (no "Deck" heading over a blank).
	if (!veteran.has_game_data) deck = null
	else if (detail.isError) deck = <p className="g-names">Didn&apos;t load</p>
	// Still on its way. Once it is in, a record with no game object (an import may carry
	// none: the API takes `game_data: null`) has nothing to draw and says so, never spins.
	else if (!detail.data) {
		deck = (
			<p className="g-names g-loading" role="status">
				<Loader2 aria-hidden="true" />
				Loading…
			</p>
		)
	} else if (game) {
		// A record with no game object has nothing to draw (deck and parents stay null).
		if (game.deck.length > 0) deck = <TrainingDeck deck={game.deck} byGameId={byGameId} />
		if (game.parents.length > 0) {
			parents = (
				<div className="g-kin__parents">
					{game.parents.map((parent) => (
						<ParentCard key={parent.position} parent={parent} byGameId={byGameId} oshiIds={oshiIds} />
					))}
				</div>
			)
		}
	}
	// Offered once her record is in (or she has none), so the copy is never of a deck still loading.
	const ready = !veteran.has_game_data || detail.isError || Boolean(detail.data)
	// The Collection's pieces draw in the theme's colours; .g-kin points those at the game's palette.
	return (
		<KitRows
			deck={
				deck && (
					<>
						<h3 className="g-sub">Deck</h3>
						<div className="g-kin">{deck}</div>
					</>
				)
			}
			parents={
				<>
					{parents && (
						<>
							<div className="g-sub-row">
								<h3 className="g-sub">Parents</h3>
								<AllSparksSwitch className="g-toggle" />
							</div>
							<GroupRacesSwitch className="g-toggle g-kin__races" />
							<div className="g-kin">{parents}</div>
						</>
					)}
					{onPlan && ready && (
						<div className="g-center g-plannew">
							<GameButton icon={Copy} small onClick={() => onPlan(game)}>
								Plan new deck
							</GameButton>
						</div>
					)}
				</>
			}
		/>
	)
}

/** "Ran it before": who has figures here and is not running it now, each with a pin and, while she is in the Collection, "Put in a slot". */
function RanBefore({ race, matches, past, book, pinned, onPutIn }: {
	race: TrialsRace
	matches: RaceMatches
	past: PastRunner[]
	book: TrialsBook
	/** The keys of the runners pinned here. */
	pinned: string[]
	/** Open the slot chooser for her (PutInSlotWindow.tsx). */
	onPutIn: (runner: PastRunner) => void
}) {
	return (
		<section className="g-past" aria-label="Ran It Before">
			<h3 className="g-sub">Ran It Before</h3>
			{matches.status === "loading" ? (
				<p className="g-names g-loading" role="status">
					<Loader2 aria-hidden="true" />
					Loading…
				</p>
			) : matches.status === "error" ? (
				<p className="g-names">Didn&apos;t load</p>
			) : past.length === 0 ? (
				<p className="g-names">None</p>
			) : (
				<ul className="g-past__list">
					{past.map((runner) => {
						const uma = runner.uma != null ? book.umasById.get(runner.uma) : undefined
						const name = pastName(runner, book)
						const isPinned = pinned.includes(runner.stats.key)
						return (
							<li key={runner.stats.key}>
								<RoundPortrait size="xs" src={uma?.portrait ?? uma?.image} trained={uma?.trained_icon} grade={runner.veteran ? gradeLabel(runner.veteran.rank_grade) : null} />
								<span className="g-past__who">
									<b>{name}</b>
									<small>
										{runner.stats.matches === 1 ? "1 match" : `${runner.stats.matches} matches`} · best {formatPoints(runner.stats.best)}
									</small>
								</span>
								<em title="Average">{formatPoints(runner.stats.average)}</em>
								<span className="g-past__acts">
									<button
										type="button"
										className="g-vet__cmp g-past__pin"
										aria-pressed={isPinned}
										aria-label={isPinned ? `Unpin ${name}` : `Pin ${name} to compare`}
										onClick={() => togglePin(race.key, runner.stats)}
									>
										{isPinned ? <PinOff aria-hidden="true" /> : <Pin aria-hidden="true" />}
										{isPinned ? "Pinned" : "Compare"}
									</button>
									{runner.veteran && (
										<button type="button" className="g-vet__cmp" aria-label={`${PUT_IN_SLOT}: ${name}`} onClick={() => onPutIn(runner)}>
											<ArrowUpToLine aria-hidden="true" />
											{PUT_IN_SLOT}
										</button>
									)}
								</span>
							</li>
						)
					})}
				</ul>
			)}
		</section>
	)
}
