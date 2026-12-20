/**
 * A Team Trials lineup: who a slot is, what it counts, and every edit the
 * board makes.
 *
 * EVERY EDIT IS A FUNCTION FROM LINEUP TO LINEUP (the way
 * utils/guideDocumentEdits.ts edits a guide): nothing here mutates, so the
 * page keeps a lineup in state, hands the result to the saver, and a test can
 * hold each move without a component.
 *
 * A SLOT IS ONE OF THREE THINGS (types/teamTrials.ts, `TrialsSlot`):
 *
 *   veteran    her own veteran is linked: she counts her evaluation
 *   stronger   a veteran is linked AND `retrain` is set: the Goal lineup's
 *              "same uma, stronger". Counts her target on the Goal only, or
 *              her evaluation today while she has none
 *   plan       no veteran: an uma the player means to train. Counts nothing
 *              on the Current lineup, and her target on the Goal
 *
 * THE KIND IS READ FROM THE TAG (`retrain`), never from whether a target is
 * set: a stronger runner whose target is cleared stays stronger.
 *
 * ANY OF THE THREE MAY RUN A PLANNED RUNNER (`planned_runner`, utils/
 * teamTrialsPlans.ts): a plan slot, or a stronger runner with her new deck.
 * The plan then owns her style and target, so a slot's target is read from
 * its plan when it has one (`slotSubject`). A plain veteran never holds one.
 *
 * A veteran the Collection no longer has (deleted, or dropped by a re-import)
 * reads as a plan: the server nulls the link, and a stale id is treated the
 * same way here. That holds with `retrain` set too.
 *
 * EVERY FIGURE READS ONE SET OF LETTERS PER SLOT (`SlotSubject.apt`): a
 * veteran's own (a stronger runner's too, until her slot runs a plan with a
 * parent picked); for a plan, the letters she starts her career with once a
 * parent is picked, else the outfit's (`plannedLetters`; the owner's rules of
 * 2026-12-17, utils/teamTrialsLetters.ts). A Stronger runner's plan counts
 * her copied parents from her veteran's file (`planLineages`). The Goal used to take three "letters to aim
 * for"; they are gone (notes/team-trials-plan-2.md, PR 5).
 *
 * ONE CHARACTER ONCE, ON THE WHOLE TEAM (the game's rule and the API's:
 * pvp_teams.check_lineup). Placing someone who already runs elsewhere MOVES
 * her, and whoever stood in the new place takes her old one.
 *
 * A PLAN THE PLAYER HAS TRAINED becomes an active runner in one edit that
 * writes both lineups (`makeActive`, plan-3 item 8): the veteran she became in
 * her place on the Current lineup, and on the Goal only where it held her.
 *
 * A PLAN DELETED FROM A BENCH may still run on the other lineup (say a match
 * file put a veteran in her place on the Current lineup and the Goal kept
 * her). Delete then empties every slot that runs her (`withoutPlan`), in the
 * same save as the plan's removal: the saver sends the lineups before the
 * delete, and the server refuses to delete a plan a saved slot still holds.
 *
 * Pure: no React, no fetch, no clock.
 */

import type { CatalogueUma } from "../types/pvpTeam"
import type { TeamTrialsRules, TrialsLineupKind, TrialsPlace, TrialsPlannedRunner, TrialsRaceKey, TrialsRaces, TrialsSlot, TrialsStyle } from "../types/teamTrials"
import type { TrainedUma } from "../types/trainedUma"
import { TRIALS_RACES, formatPoints, ratingOf, type Aptitudes, type TrialsRace } from "./teamTrialsRating"

/** The game's limit on a race, and the length every race's list is kept at. */
export const RACE_SIZE = 3

/** What a slot's ids are looked up in: the catalogue's umas, the player's veterans and planned runners. */
export interface TrialsBook {
	umasById: Map<number, CatalogueUma>
	veteransById: Map<number, TrainedUma>
	/**
	 * The account's planned runners by key. Optional: a book built for a match
	 * file or a test has none, and a slot whose key is not here reads as if it
	 * held no plan (its own target).
	 */
	plansByKey?: ReadonlyMap<string, TrialsPlannedRunner>
	/**
	 * The letters each plan with a parent picked starts her career with, by
	 * plan key (hooks/usePlanLetters.ts, from her parents' records as they
	 * load). Optional, like the plans: a plan not here reads her own letters.
	 */
	lettersByPlan?: ReadonlyMap<string, Aptitudes>
	/**
	 * The veteran whose lineage each Stronger runner's plan was copied from,
	 * by plan key (planLineages: the slot that holds both). Optional, like the
	 * plans: a plan not here has no lineage, and her copied parents count as
	 * the bare outfits they are stored as.
	 */
	lineageByPlan?: ReadonlyMap<string, number>
}

const BLANK_APTITUDES: Aptitudes = {
	turf: null, dirt: null, short: null, mile: null, medium: null, long: null, front: null, pace: null, late: null, end: null,
}

// ── Reading a slot ───────────────────────────────────────────────────────────

/**
 * The letters a planned runner's figures read: the ones she starts with when
 * her parents are picked (`book.lettersByPlan`), else her outfit's (a
 * Stronger runner's plan: her veteran's). The one source for a plan's Team
 * Rank, wherever it is drawn: a slot (slotSubject), the bench column, the
 * picker's list of plans.
 */
export function plannedLetters(plan: Pick<TrialsPlannedRunner, "key" | "uma">, book: TrialsBook): Aptitudes {
	const start = book.lettersByPlan?.get(plan.key)
	if (start) return start
	// A Stronger runner's plan with no parent (or her lineage still loading) keeps her veteran's letters.
	const lineage = book.lineageByPlan?.get(plan.key)
	const veteran = lineage != null ? book.veteransById.get(lineage) : undefined
	return veteran?.apt ?? book.umasById.get(plan.uma)?.apt ?? BLANK_APTITUDES
}

/**
 * Each Stronger runner's plan, by key, to the veteran her slot links: the
 * one "Plan new deck" copied the plan's parents from (teamTrialsPlans.
 * planFromVeteran). The plan stores no link of its own, so the slot that
 * holds both is the link (teamTrialsLetters.lineageParent). The lineups are
 * read in the order given (the Goal first: only it makes Stronger runners),
 * the first slot winning. A veteran the Collection no longer has is no link.
 */
export function planLineages(lineups: readonly TrialsRaces[], book: Pick<TrialsBook, "veteransById">): Map<string, number> {
	const links = new Map<string, number>()
	for (const races of lineups) {
		for (const race of TRIALS_RACES) {
			for (const slot of races[race.key]) {
				if (!slot?.retrain || slot.planned_runner == null || slot.trained_uma == null || links.has(slot.planned_runner)) continue
				if (book.veteransById.has(slot.trained_uma)) links.set(slot.planned_runner, slot.trained_uma)
			}
		}
	}
	return links
}

export type SlotKind = "veteran" | "stronger" | "plan"

export interface SlotSubject {
	kind: SlotKind
	uma: CatalogueUma | undefined
	/** The linked veteran, when the Collection still has her. */
	veteran: TrainedUma | undefined
	/** The planned runner the slot runs, when it has one the book knows. */
	plan: TrialsPlannedRunner | undefined
	/**
	 * The letters every figure reads: the veteran's own; a plan's from
	 * plannedLetters (her starting letters once a parent is picked); else the
	 * outfit's. A Stronger runner whose plan has a target and a parent reads
	 * the letters that new career starts with, since the target is that
	 * career's figure; with no target she counts her evaluation today, at the
	 * letters it was earned at (her veteran's).
	 */
	apt: Aptitudes
	/** Her evaluation today, null for a plan and for a hand entry without one. */
	score: number | null
	/** The evaluation the slot aims for: its plan's when it has one, else its own. Null when none is set. */
	target: number | null
	/**
	 * What she counts on the Goal: her target, and a stronger runner with no
	 * target yet her evaluation today (she is no weaker than now). A veteran
	 * counts her evaluation; a plan with no target, null.
	 */
	goalScore: number | null
}

export function slotSubject(slot: TrialsSlot, book: TrialsBook): SlotSubject {
	const uma = book.umasById.get(slot.uma)
	const veteran = slot.trained_uma != null ? book.veteransById.get(slot.trained_uma) : undefined
	const kind: SlotKind = !veteran ? "plan" : slot.retrain ? "stronger" : "veteran"
	const score = veteran ? veteran.rank_score : null
	const plan = slot.planned_runner != null ? book.plansByKey?.get(slot.planned_runner) : undefined
	// The plan owns the target (the server saves a linked slot's own as null).
	const target = plan ? plan.target_score : slot.target_score
	// A veteran keeps her real letters: her evaluation was earned at them. A
	// Stronger runner whose slot runs a plan is a new career, and her target is
	// that career's figure, so with a target she counts the letters it starts
	// with once a parent is picked (her finished ones may hold mid-career procs
	// a new career can't count on; the owner, 2026-12-17). With no parent, while
	// her records load, or with no target (she then counts her evaluation today,
	// goalScore), she keeps her veteran's: a score is never read at letters
	// from another career.
	const started = veteran && kind === "stronger" && plan && target != null ? book.lettersByPlan?.get(plan.key) : undefined
	const apt = started ?? (veteran ? veteran.apt : plan ? plannedLetters(plan, book) : uma?.apt ?? BLANK_APTITUDES)
	return {
		kind,
		uma,
		veteran,
		plan,
		apt,
		score,
		target,
		goalScore: kind === "plan" ? target : kind === "stronger" ? target ?? score : score,
	}
}

/**
 * What a slot adds to Team Rank. `withTargets` is the Goal lineup's reading:
 * a plan and a "stronger" slot count their target there, and only there.
 */
export function slotRating(rules: TeamTrialsRules, slot: TrialsSlot | null, race: TrialsRace, book: TrialsBook, withTargets = false): number {
	if (!slot) return 0
	const subject = slotSubject(slot, book)
	if (subject.kind === "veteran") return ratingOf(rules, subject.score, subject.apt, race, slot.style)
	// Off the Goal a stronger runner is her veteran today: her evaluation, at her veteran's letters.
	if (!withTargets) return subject.kind === "stronger" ? ratingOf(rules, subject.score, subject.veteran?.apt ?? subject.apt, race, slot.style) : 0
	return ratingOf(rules, subject.goalScore, subject.apt, race, slot.style)
}

/** One race's sum over the rows the account's class fields. */
export function raceRating(rules: TeamTrialsRules, races: TrialsRaces, race: TrialsRace, perRace: number, book: TrialsBook, withTargets = false): number {
	return races[race.key].slice(0, perRace).reduce((sum, slot) => sum + slotRating(rules, slot, race, book, withTargets), 0)
}

/** The team's Team Rank figure: every race's sum. */
export function teamRating(rules: TeamTrialsRules, races: TrialsRaces, perRace: number, book: TrialsBook, withTargets = false): number {
	return TRIALS_RACES.reduce((sum, race) => sum + raceRating(rules, races, race, perRace, book, withTargets), 0)
}

/** How many of the fielded places hold someone. */
export function placedCount(races: TrialsRaces, perRace: number): number {
	return TRIALS_RACES.reduce((count, race) => count + races[race.key].slice(0, perRace).filter(Boolean).length, 0)
}

/**
 * The strategies two or more of a race's runners share, with how many run
 * each. A fact, never a warning (the team, 2026-12-11: it can be the right call).
 */
export function sharedStyles(slots: Array<TrialsSlot | null>): Map<TrialsStyle, number> {
	const counts = new Map<TrialsStyle, number>()
	for (const slot of slots) if (slot) counts.set(slot.style, (counts.get(slot.style) ?? 0) + 1)
	return new Map([...counts].filter(([, count]) => count > 1))
}

/**
 * What tells one character from another: the game's character id, so two
 * outfits of one uma are the same runner. An uma the catalogue has no
 * character for stands alone (negative, so it can never meet a real id).
 */
function characterKey(umaId: number, book: TrialsBook): number {
	return book.umasById.get(umaId)?.character_id ?? -umaId
}

/** Where `umaId`'s character already runs, anywhere on the team but `except`. */
export function whereOnTeam(races: TrialsRaces, umaId: number, book: TrialsBook, except?: TrialsPlace): TrialsPlace | null {
	const wanted = characterKey(umaId, book)
	for (const race of TRIALS_RACES) {
		for (let index = 0; index < RACE_SIZE; index++) {
			const slot = races[race.key][index]
			if (!slot || (except && except.race === race.key && except.index === index)) continue
			if (characterKey(slot.uma, book) === wanted) return { race: race.key, index }
		}
	}
	return null
}

// ── Building and comparing ───────────────────────────────────────────────────

export function emptyRaces(): TrialsRaces {
	return { sprint: [null, null, null], mile: [null, null, null], medium: [null, null, null], long: [null, null, null], dirt: [null, null, null] }
}

/** A slot as the server (or a store) may send it: the old letters, or no `retrain` or `planned_runner` yet. */
type WireSlot = Omit<TrialsSlot, "retrain" | "planned_runner"> & { retrain?: boolean | null; planned_runner?: string | null }

/**
 * One slot rebuilt with only the fields the page keeps. The lineup is saved
 * whole by sending these objects back, so a field left on them would ride out
 * in every PUT: this is where the server's three old target letters are
 * dropped.
 *
 * A slot with no `retrain` (a server or store from before the field) is read
 * the way the server reads an old tab's save (team_trials_lineups._retrain): a
 * veteran with a target is her stronger self. That needs no lineup kind,
 * because the server clears a target on the Current lineup's veterans.
 */
function keptSlot(slot: WireSlot): TrialsSlot {
	return {
		uma: slot.uma,
		style: slot.style,
		trained_uma: slot.trained_uma,
		target_score: slot.target_score,
		retrain: slot.retrain ?? (slot.trained_uma != null && slot.target_score != null),
		// A store from before plans has none.
		planned_runner: slot.planned_runner ?? null,
	}
}

/** A lineup off the wire or the device as the page keeps it: every race there, three places each. */
export function normaliseRaces(races: Partial<Record<TrialsRaceKey, Array<WireSlot | null>>> | null | undefined): TrialsRaces {
	const out = emptyRaces()
	for (const race of TRIALS_RACES) {
		const list = races?.[race.key] ?? []
		for (let index = 0; index < RACE_SIZE; index++) {
			const slot = list[index]
			out[race.key][index] = slot ? keptSlot(slot) : null
		}
	}
	return out
}

/** A new slot with no target: a veteran's, or a plan when `trainedUma` is null. */
export function newSlot(uma: number, style: TrialsStyle, trainedUma: number | null = null): TrialsSlot {
	return { uma, style, trained_uma: trainedUma, target_score: null, retrain: false, planned_runner: null }
}

export function slotAt(races: TrialsRaces, place: TrialsPlace): TrialsSlot | null {
	return races[place.race][place.index] ?? null
}

export function sameSlot(a: TrialsSlot | null, b: TrialsSlot | null): boolean {
	if (!a || !b) return a === b
	return (
		a.uma === b.uma && a.style === b.style && a.trained_uma === b.trained_uma && a.target_score === b.target_score &&
		a.retrain === b.retrain && a.planned_runner === b.planned_runner
	)
}

export function sameRaces(a: TrialsRaces, b: TrialsRaces): boolean {
	return TRIALS_RACES.every((race) => a[race.key].every((slot, index) => sameSlot(slot, b[race.key][index])))
}

export function isEmpty(races: TrialsRaces): boolean {
	return TRIALS_RACES.every((race) => races[race.key].every((slot) => slot === null))
}

// ── The edits ────────────────────────────────────────────────────────────────

function withSlot(races: TrialsRaces, place: TrialsPlace, slot: TrialsSlot | null): TrialsRaces {
	const list = [...races[place.race]]
	list[place.index] = slot
	return { ...races, [place.race]: list }
}

/**
 * Put `slot` in `place`. If her character already runs somewhere else she
 * moves, and whoever was in `place` takes the place she left (the two trade),
 * so the team never holds one character twice.
 *
 * A trade can carry a planned runner into another race. That is not settled
 * here: the page's saver copies her into the new race's list and slots the
 * copy (utils/teamTrialsPlans.ts `settlePlans`), which catches every edit that
 * moves a slot, not only this one.
 */
export function placeRunner(races: TrialsRaces, place: TrialsPlace, slot: TrialsSlot, book: TrialsBook): TrialsRaces {
	const from = whereOnTeam(races, slot.uma, book, place)
	const moved = from ? withSlot(races, from, slotAt(races, place)) : races
	return withSlot(moved, place, slot)
}

/** Make the runner in `place` her race's Ace: she and the Ace trade places. */
export function makeAce(races: TrialsRaces, place: TrialsPlace): TrialsRaces {
	if (place.index === 0) return races
	const list = [...races[place.race]]
	;[list[0], list[place.index]] = [list[place.index], list[0]]
	return { ...races, [place.race]: list }
}

/** Empty `place`. The places after it stay where they are. */
export function removeRunner(races: TrialsRaces, place: TrialsPlace): TrialsRaces {
	return withSlot(races, place, null)
}

/**
 * Empty every slot that runs the planned runner `key` (the header's "a plan
 * deleted from a bench"). Emptied, not unlinked: a slot left with her outfit
 * and no plan would still be her on that lineup. Only those slots change: a
 * bare plan of the same outfit, her own veteran and every other runner stay,
 * and so do the places after an emptied one (as removeRunner leaves them).
 *
 * A Goal "same uma, stronger" slot whose new deck is this plan is emptied too,
 * veteran and all: the plan is what that place was training toward.
 *
 * The same object comes back when no slot runs her, so the caller can tell
 * which lineup changed and write only that one.
 */
export function withoutPlan(races: TrialsRaces, key: string): TrialsRaces {
	let out = races
	for (const race of TRIALS_RACES) {
		const list = races[race.key]
		if (!list.some((slot) => slot?.planned_runner === key)) continue
		out = { ...out, [race.key]: list.map((slot) => (slot?.planned_runner === key ? null : slot)) }
	}
	return out
}

/** Change the runner's strategy. */
export function setStyle(races: TrialsRaces, place: TrialsPlace, style: TrialsStyle): TrialsRaces {
	const slot = slotAt(races, place)
	if (!slot || slot.style === style) return races
	return withSlot(races, place, { ...slot, style })
}

/** Set the slot's target evaluation (null clears it; a stronger runner stays stronger). */
export function setTargets(races: TrialsRaces, place: TrialsPlace, targets: Partial<Pick<TrialsSlot, "target_score">>): TrialsRaces {
	const slot = slotAt(races, place)
	return slot ? withSlot(races, place, { ...slot, ...targets }) : races
}

// ── The Goal lineup ──────────────────────────────────────────────────────────
//
// The Goal is the team the player is building toward. Each of its slots is
// one of three things against the Current lineup's slot in the same place:
// the same as now, the same uma trained again and stronger (her veteran stays
// linked, `retrain` is set, and her target counts in her place), or someone
// else. Switching "stronger" off (back to "same as now") copies the Current
// slot, whose `retrain` is false; nothing else is deleted.

/** The API's ceiling on a target evaluation (models/team_trials.py TEAM_TRIALS_TARGET_SCORE_MAX). */
export const TARGET_SCORE_MAX = 99_999

export type GoalMode = "same" | "stronger" | "else"

/** Which of the three a Goal slot is, against the Current lineup's slot in its place. */
export function goalMode(goalSlot: TrialsSlot | null, currentSlot: TrialsSlot | null): GoalMode {
	if (sameSlot(goalSlot, currentSlot)) return "same"
	const stronger = goalSlot && currentSlot && goalSlot.retrain && goalSlot.trained_uma != null && goalSlot.trained_uma === currentSlot.trained_uma
	return stronger ? "stronger" : "else"
}

/**
 * Where a "stronger" target starts when the player asks for one slot: the
 * next round 500 at least 1,000 over her evaluation today, a figure to edit.
 * Worked: 17,611 gives 19,000; 18,000 gives 19,000; 18,001 gives 19,500.
 */
export function strongerStart(score: number | null): number {
	return Math.min(TARGET_SCORE_MAX, Math.ceil(((score ?? 0) + 1000) / 500) * 500)
}

/** The Current slot as her own stronger self: same uma, strategy and veteran, tagged `retrain`, counted at `target`. */
function strongerSlot(current: TrialsSlot, target: number): TrialsSlot {
	return { ...newSlot(current.uma, current.style, current.trained_uma), target_score: target, retrain: true }
}

/**
 * Make the Goal's `place` the Current runner there, stronger. Nothing happens
 * when the Current place holds no veteran (there is nobody to train again).
 * If the Goal has her somewhere else she moves here, and the two trade.
 */
export function makeStronger(goal: TrialsRaces, place: TrialsPlace, current: TrialsRaces, book: TrialsBook, target?: number): TrialsRaces {
	const now = slotAt(current, place)
	const veteran = now?.trained_uma != null ? book.veteransById.get(now.trained_uma) : undefined
	if (!now || !veteran) return goal
	return placeRunner(goal, place, strongerSlot(now, target ?? strongerStart(veteran.rank_score)), book)
}

/** Make the Goal's `place` the same as the Current lineup's (empty when that is empty). */
export function makeSame(goal: TrialsRaces, place: TrialsPlace, current: TrialsRaces, book: TrialsBook): TrialsRaces {
	const now = slotAt(current, place)
	return now ? placeRunner(goal, place, { ...now }, book) : removeRunner(goal, place)
}

// ── A plan trained: "Make active" ────────────────────────────────────────────
//
// The player planned an uma (a plan slot, on either lineup) or her retrain (a
// Goal "same uma, stronger"), trained her in the game, and now holds the
// veteran she became (plan-3 item 8, flow c). Without this, making her an
// active runner took two edits, one per lineup, or a match file.

/**
 * Where the Goal holds the plan pressed on the Current lineup, if anywhere:
 * the place in its race whose slot runs the same planned runner, or, for a
 * bare plan (no record, just an uma and a target), a bare plan of the same
 * outfit. Never a veteran, and never someone else.
 */
function goalPlaceOfPlan(goal: TrialsRaces, race: TrialsRaceKey, plan: TrialsSlot): TrialsPlace | null {
	const index = goal[race].findIndex((slot) =>
		plan.planned_runner != null
			? slot?.planned_runner === plan.planned_runner
			: slot != null && slot.trained_uma == null && slot.planned_runner == null && slot.uma === plan.uma
	)
	return index === -1 ? null : { race, index }
}

/**
 * `veteran` becomes the active runner for the slot pressed at `place` on the
 * `from` lineup.
 *
 *   - THE CURRENT LINEUP's `place` links her, so she counts her evaluation,
 *     whoever ran there before (from the Goal, that place may hold someone
 *     else: putting her there is the point). Through placeRunner, so the usual
 *     move applies: if her character runs elsewhere, she moves here and whoever
 *     stood here takes her old place.
 *   - THE GOAL changes only where it held THIS plan: the pressed place, when
 *     pressed on the Goal (her plan slot or her "same uma, stronger" slot), or,
 *     pressed on the Current lineup, the place in the race that runs the same
 *     plan (goalPlaceOfPlan). That place becomes her veteran as she is, so it
 *     reads "same as now" when it is the same place. A Goal that held her
 *     nowhere is returned as it was, the same object, so the caller skips
 *     writing it: a runner the player chose for the Goal is never replaced.
 *   - An EMPTY Goal is left empty: it reads as the Current lineup, which now
 *     holds her, and writing a copy would freeze it (TrialsPlanner.tsx). A
 *     press on the Goal page then pressed a Current slot, since that is what
 *     the page showed.
 *   - The strategy is the pressed slot's on the Current lineup, and the Goal
 *     slot's own on the Goal (the same one whenever the Goal is a copy).
 *   - `veteran` is passed in whole, never looked up in `book.veteransById`. The
 *     server checks she is the player's own and of the slot's outfit
 *     (trained_umas.check_links), so the caller offers only her uma's.
 *   - The planned runner the slot ran is not touched: no slot holds her now,
 *     so she sits on the race page's bench, deck and parents kept, until the
 *     player deletes her there. A bare plan slot's own target has no record
 *     and goes with the slot.
 */
export function makeActive(
	current: TrialsRaces,
	goal: TrialsRaces,
	from: TrialsLineupKind,
	place: TrialsPlace,
	veteran: Pick<TrainedUma, "id" | "uma">,
	book: TrialsBook
): { current: TrialsRaces; goal: TrialsRaces } {
	const onGoal = from === "goal" && !isEmpty(goal)
	const pressed = slotAt(onGoal ? goal : current, place)
	if (!pressed) return { current, goal }
	const now = placeRunner(current, place, newSlot(veteran.uma, pressed.style, veteran.id), book)
	if (isEmpty(goal)) return { current: now, goal }
	const where = onGoal ? place : goalPlaceOfPlan(goal, place.race, pressed)
	const held = where ? slotAt(goal, where) : null
	if (!where || !held) return { current: now, goal }
	return { current: now, goal: placeRunner(goal, where, newSlot(veteran.uma, held.style, veteran.id), book) }
}

/**
 * "Same team, all stronger": every place becomes the Current runner's own
 * stronger self, each target starting at her evaluation today, so the Goal
 * equals the Current lineup until a number is raised.
 *
 * Two kinds of place are left as they are. A Current runner with no veteran
 * or no evaluation is copied as she is (there is no figure to start from).
 * And a plan the Goal already holds stays, unless her character runs on the
 * Current team, where she would end up on the Goal twice.
 */
export function allStronger(goal: TrialsRaces, current: TrialsRaces, book: TrialsBook): TrialsRaces {
	const out = emptyRaces()
	for (const race of TRIALS_RACES) {
		for (let index = 0; index < RACE_SIZE; index++) {
			const place = { race: race.key, index }
			const planned = slotAt(goal, place)
			const now = slotAt(current, place)
			if (planned && planned.trained_uma == null && !whereOnTeam(current, planned.uma, book)) {
				out[race.key][index] = planned
				continue
			}
			const score = now?.trained_uma != null ? book.veteransById.get(now.trained_uma)?.rank_score : null
			out[race.key][index] = now && score != null ? strongerSlot(now, score) : now
		}
	}
	return out
}

export interface GoalSummary {
	/** The Current lineup's Team Rank figure, and the Goal's with its targets counted. */
	now: number
	then: number
	/** Places that differ between the two. */
	changed: number
	/** Goal places that are a plan or a stronger self: veterans still to train. */
	toTrain: number
}

export function goalSummary(rules: TeamTrialsRules, current: TrialsRaces, goal: TrialsRaces, perRace: number, book: TrialsBook): GoalSummary {
	let changed = 0
	let toTrain = 0
	for (const race of TRIALS_RACES) {
		for (let index = 0; index < perRace; index++) {
			const then = goal[race.key][index]
			if (!sameSlot(current[race.key][index], then)) changed++
			if (then && slotSubject(then, book).kind !== "veteran") toTrain++
		}
	}
	return { now: teamRating(rules, current, perRace, book), then: teamRating(rules, goal, perRace, book, true), changed, toTrain }
}

/**
 * What a Goal place changes against the Current lineup's: "+3,150", "-420",
 * "Changed" when the figure is the same, or null when the two are the same slot.
 */
export function goalChange(rules: TeamTrialsRules, current: TrialsRaces, goal: TrialsRaces, place: TrialsPlace, book: TrialsBook): string | null {
	const now = slotAt(current, place)
	const then = slotAt(goal, place)
	if (sameSlot(now, then)) return null
	const race = TRIALS_RACES.find((entry) => entry.key === place.race)
	if (!race) return null
	const gap = slotRating(rules, then, race, book, true) - slotRating(rules, now, race, book)
	if (gap === 0) return "Changed"
	return `${gap > 0 ? "+" : "-"}${formatPoints(Math.abs(gap))}`
}
