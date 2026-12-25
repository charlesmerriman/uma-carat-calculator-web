/**
 * The race pages' planned runners (notes/team-trials-plan-2.md, PR 5): every
 * edit of the account's list of plans, and the rules that keep the two
 * lineups' slots in step with it.
 *
 * WHAT A PLAN IS. An uma the player means to train for ONE race, with her
 * strategy and target (and, from PR 5.5, her deck and parents). One list per
 * account and race, shared by the Current and the Goal lineup. A slot points
 * at a plan by its key (`TrialsSlot.planned_runner`); a plan no slot points at
 * sits on the race page's bench.
 *
 * WHO OWNS WHAT (the owner, 2026-12-17). The plan owns `uma` and `race`
 * (fixed once made), `style` (every slot holding her follows it) and
 * `target_score` (a linked slot keeps its own null). The slot keeps its own
 * `uma` and `style` too, because the lineup's readers and the server's check
 * read them, so this module writes both sides together.
 *
 * KEYS ARE MADE HERE, ON THE PAGE (a UUID, `crypto.randomUUID()` passed in as
 * `newKey` so a test can name them): a plan made and slotted in one gesture
 * needs no server id, and the saver's PUT is an upsert.
 *
 * Like utils/teamTrialsLineup.ts, every edit is a function from old to new
 * and nothing mutates. Pure: no React, no fetch, no clock.
 */

import type { CatalogueUma } from "../types/pvpTeam"
import type {
	TrialsPlace, TrialsPlannedCard, TrialsPlannedParent, TrialsPlannedRunner, TrialsRaceKey, TrialsRaces, TrialsSlot, TrialsStyle,
} from "../types/teamTrials"
import { RACE_SIZE, placeRunner, removeRunner, sameRaces, sameSlot, slotAt, type TrialsBook } from "./teamTrialsLineup"
import { TRIALS_RACES } from "./teamTrialsRating"
import type { GameIdIndex, Legacy, LegacyTotal, VeteranGame } from "./veteranGameData"

/** The API's cap on one race's list (team_trials_plans.py), against a runaway script. */
export const PLANS_PER_RACE = 30

/** The account's plans by key, for a TrialsBook. */
export function plansByKey(plans: readonly TrialsPlannedRunner[]): Map<string, TrialsPlannedRunner> {
	return new Map(plans.map((plan) => [plan.key, plan]))
}

/** One race's plans, in bench order (the server's `order`, then the order they were made in). */
export function plansOf(plans: readonly TrialsPlannedRunner[], race: TrialsRaceKey): TrialsPlannedRunner[] {
	return plans.filter((plan) => plan.race === race).sort((a, b) => a.order - b.order)
}

/** A race's list is at the API's cap: a new plan (or a copy into it) would be refused. */
export function benchFull(plans: readonly TrialsPlannedRunner[], race: TrialsRaceKey): boolean {
	return plansOf(plans, race).length >= PLANS_PER_RACE
}

/**
 * A new plan, at the foot of its race's list. `updated_at` stays empty until
 * the server answers; nothing on the page reads it.
 */
export function newPlan(
	plans: readonly TrialsPlannedRunner[],
	fields: { key: string; race: TrialsRaceKey; uma: number; style: TrialsStyle; target_score?: number | null }
): TrialsPlannedRunner {
	const last = plansOf(plans, fields.race).at(-1)
	return {
		key: fields.key,
		race: fields.race,
		uma: fields.uma,
		style: fields.style,
		target_score: fields.target_score ?? null,
		order: last ? last.order + 1 : 0,
		updated_at: "",
		cards: [],
		parents: [],
	}
}

/** Add a plan to the list (the saver PUTs it). */
export function addPlan(plans: readonly TrialsPlannedRunner[], plan: TrialsPlannedRunner): TrialsPlannedRunner[] {
	return [...plans, plan]
}

/** Change one plan's own fields. Its `key`, `race` and `uma` never change. */
export function updatePlan(
	plans: readonly TrialsPlannedRunner[],
	key: string,
	changes: Partial<Pick<TrialsPlannedRunner, "style" | "target_score" | "note">>
): TrialsPlannedRunner[] {
	return plans.map((plan) => (plan.key === key ? { ...plan, ...changes } : plan))
}

/**
 * Take a plan off the list (the saver DELETEs it). The server refuses while a
 * saved slot holds her, so a plan a lineup still runs goes in one commit with
 * that lineup emptied of her (teamTrialsLineup.ts `withoutPlan`): the saver
 * sends the lineups before the delete.
 */
export function removePlan(plans: readonly TrialsPlannedRunner[], key: string): TrialsPlannedRunner[] {
	return plans.filter((plan) => plan.key !== key)
}

/** The slot a plan stands in: her uma and strategy, no veteran, her key. */
export function planSlot(plan: TrialsPlannedRunner): TrialsSlot {
	return { uma: plan.uma, style: plan.style, trained_uma: null, target_score: null, retrain: false, planned_runner: plan.key }
}

/** Where a lineup holds the plan `key`, or null when it is on the bench. */
export function heldBy(races: TrialsRaces, key: string): TrialsPlace | null {
	for (const race of TRIALS_RACES) {
		const index = races[race.key].findIndex((slot) => slot?.planned_runner === key)
		if (index >= 0) return { race: race.key, index }
	}
	return null
}

/**
 * The plan's new strategy on every slot of a lineup that holds her (the plan
 * owns it; the server does the same when the plan is saved). The same lineup
 * object comes back when nothing holds her, so the saver can tell nothing
 * changed.
 */
export function withPlanStyle(races: TrialsRaces, key: string, style: TrialsStyle): TrialsRaces {
	const at = heldBy(races, key)
	const slot = at ? slotAt(races, at) : null
	if (!at || !slot || slot.style === style) return races
	const list = [...races[at.race]]
	list[at.index] = { ...slot, style }
	return { ...races, [at.race]: list }
}

/**
 * Make a slot's own target a planned runner's (the owner's "a plan slot
 * becomes a planned runner on the player's first edit of it"): a new plan
 * from the slot's uma and strategy, holding `target`, and the slot pointed at
 * it with its own target cleared, as the server saves a linked slot. Null when
 * the place is empty, already holds a plan, or its race's list is full (the
 * caller then keeps the target on the slot, as before plans).
 */
export function slotToPlan(
	races: TrialsRaces,
	place: TrialsPlace,
	plans: readonly TrialsPlannedRunner[],
	key: string,
	target: number | null,
	/** A deck and parents to start her with (planFromVeteran's, for a stronger runner). */
	start?: Pick<TrialsPlannedRunner, "cards" | "parents">
): { races: TrialsRaces; plans: TrialsPlannedRunner[] } | null {
	const slot = slotAt(races, place)
	if (!slot || slot.planned_runner != null || benchFull(plans, place.race)) return null
	const plan = { ...newPlan(plans, { key, race: place.race, uma: slot.uma, style: slot.style, target_score: target }), ...start }
	const list = [...races[place.race]]
	list[place.index] = { ...slot, target_score: null, planned_runner: key }
	return { races: { ...races, [place.race]: list }, plans: addPlan(plans, plan) }
}

/**
 * Bring a lineup's plan keys in line with the list before it is saved. The
 * server refuses a whole lineup for one slot whose plan is not the caller's,
 * or of another race or uma, so this runs on every lineup edit (the saver,
 * hooks/useTrialsLineups.ts), whichever edit moved the slot:
 *
 *   - a key the list does not have (removed, or never loaded) is dropped;
 *   - a plan of another uma is dropped (no edit makes one; a guard);
 *   - a plan in ANOTHER RACE (a trade on the board carried her across, the
 *     one-character rule in placeRunner) is COPIED into this race, same
 *     strategy, target, deck, parents and note, and the slot points at the copy.
 *     The owner's call (2026-12-17): a deck is planned for a distance, and
 *     the other lineup's slot keeps the original. If this race's list is
 *     full the slot keeps her as a slot of its own, with the plan's target.
 *
 * Returns the same objects when nothing changes.
 */
export function settlePlans(
	races: TrialsRaces,
	plans: readonly TrialsPlannedRunner[],
	newKey: () => string
): { races: TrialsRaces; plans: readonly TrialsPlannedRunner[] } {
	let outRaces = races
	let outPlans = plans
	for (const race of TRIALS_RACES) {
		for (let index = 0; index < RACE_SIZE; index++) {
			const slot = outRaces[race.key][index]
			if (!slot || slot.planned_runner == null) continue
			const plan = outPlans.find((each) => each.key === slot.planned_runner)
			let next: TrialsSlot | null = null
			if (!plan || plan.uma !== slot.uma) next = { ...slot, planned_runner: null }
			else if (plan.race !== race.key) {
				if (benchFull(outPlans, race.key)) next = { ...slot, planned_runner: null, target_score: plan.target_score }
				else {
					const copy = { ...newPlan(outPlans, { key: newKey(), race: race.key, uma: plan.uma, style: plan.style }), target_score: plan.target_score, cards: plan.cards, parents: plan.parents, note: plan.note }
					outPlans = addPlan(outPlans, copy)
					next = { ...slot, planned_runner: copy.key }
				}
			}
			if (next) {
				const list = [...outRaces[race.key]]
				list[index] = next
				outRaces = { ...outRaces, [race.key]: list }
			}
		}
	}
	return { races: outRaces, plans: outPlans }
}

// ── A runner put in a slot, and its Undo ─────────────────────────────────────

/** What one `putInSlot` did, for its Undo (`takeBack`). */
export interface SlotMove {
	/** The lineup as SAVED before the press: an empty Goal stays empty here, though the page read it as the Current lineup. */
	saved: TrialsRaces
	/** The lineup the page showed before the press, and the one it made. */
	before: TrialsRaces
	after: TrialsRaces
	/** Plans the press itself made (a runner's plan copied into the race a trade took her to). */
	copies: readonly string[]
}

/**
 * Put `slot` in `place`, the way every runner is placed (placeRunner): a bench
 * plan's slot (planSlot), or a veteran's from "Ran it before" (newSlot), the
 * same ones the picker's two tabs make. Whoever stood there leaves the
 * lineup: a veteran is still in the Collection, and a plan is on the bench
 * because no slot holds her now. The exception is placeRunner's usual one: if
 * her character already ran elsewhere, whoever stood in `place` takes that
 * place.
 *
 * A trade like that can carry another plan into another race, which copies her
 * there (settlePlans). It is settled here, not left to the saver, so the Undo
 * knows which plans the press made.
 */
export function putInSlot(
	{ saved, races, plans }: { saved: TrialsRaces; races: TrialsRaces; plans: readonly TrialsPlannedRunner[] },
	place: TrialsPlace,
	slot: TrialsSlot,
	book: TrialsBook,
	newKey: () => string
): { races: TrialsRaces; plans: readonly TrialsPlannedRunner[]; move: SlotMove } {
	const next = settlePlans(placeRunner(races, place, slot, book), plans, newKey)
	const had = new Set(plans.map((each) => each.key))
	const copies = next.plans.flatMap((each) => (had.has(each.key) ? [] : [each.key]))
	return { races: next.races, plans: next.plans, move: { saved, before: races, after: next.races, copies } }
}

/**
 * Undo a `putInSlot`, from the lineup and plans as they are NOW.
 *
 * Nothing changed since: the lineup goes back to exactly what was saved. That
 * includes a Goal that held nothing, which must be empty again and not a frozen
 * copy of the Current lineup.
 *
 * Something else changed in the few seconds the Undo shows (her target, another
 * race's runner): only the places the press changed go back, so that edit is
 * kept. Each goes through placeRunner, so a character put somewhere else
 * meanwhile still never runs twice.
 *
 * The copies the press made go with it, unless a slot of either lineup runs one.
 */
export function takeBack(
	move: SlotMove,
	{ races, other, plans }: { races: TrialsRaces; other: TrialsRaces; plans: readonly TrialsPlannedRunner[] },
	book: TrialsBook
): { races: TrialsRaces; plans: readonly TrialsPlannedRunner[] } {
	let back = move.saved
	if (!sameRaces(races, move.after)) {
		back = races
		for (const race of TRIALS_RACES) {
			for (let index = 0; index < RACE_SIZE; index++) {
				const place = { race: race.key, index }
				const was = slotAt(move.before, place)
				if (sameSlot(was, slotAt(move.after, place))) continue
				back = was ? placeRunner(back, place, was, book) : removeRunner(back, place)
			}
		}
	}
	// A plan back in her slot follows her own strategy, which may have changed on the bench (the plan owns it).
	for (const plan of plans) back = withPlanStyle(back, plan.key, plan.style)
	const unused = move.copies.filter((key) => !heldBy(back, key) && !heldBy(other, key))
	return { races: back, plans: unused.reduce<readonly TrialsPlannedRunner[]>(removePlan, plans) }
}

// ── A plan's deck and parents (PR 5.5) ───────────────────────────────────────

/** The deck's six slots; the sixth is the borrowed card (as on a PvP team). */
export const DECK_SLOTS = [1, 2, 3, 4, 5, 6] as const
export const BORROW_SLOT = 6

/** One plan changed by `edit`, the rest of the list as it was (the saver PUTs the new object). */
export function editPlan(
	plans: readonly TrialsPlannedRunner[],
	key: string,
	edit: (plan: TrialsPlannedRunner) => TrialsPlannedRunner
): TrialsPlannedRunner[] {
	return plans.map((plan) => (plan.key === key ? edit(plan) : plan))
}

/**
 * Her deck with `card` in `slot`, or that slot emptied when `card` is null.
 * Kept in slot order, one card a slot. Whether the card may go there (twice
 * in a deck, her own card) is the picker's to say first, and the server's
 * (pvp_teams.check_deck) in the end.
 */
export function withCard(plan: TrialsPlannedRunner, slot: number, card: number | null): TrialsPlannedRunner {
	const cards = plan.cards.filter((each) => each.slot !== slot)
	if (card !== null) cards.push({ slot, support_card: card })
	return { ...plan, cards: cards.sort((a, b) => a.slot - b.slot) }
}

/**
 * Her parent at `position` set to an outfit (and maybe the player's veteran
 * of it), or emptied with null. A borrowed parent's typed sparks stay only
 * when the same outfit is picked again with no veteran: they are that uma's,
 * and a linked veteran's come from her file (the server keeps the same rule,
 * team_trials_plans._sparks_to_write).
 */
export function withParent(
	plan: TrialsPlannedRunner,
	position: 1 | 2,
	parent: Pick<TrialsPlannedParent, "uma" | "trained_uma"> | null
): TrialsPlannedRunner {
	const old = plan.parents.find((each) => each.position === position)
	const parents = plan.parents.filter((each) => each.position !== position)
	if (parent) {
		const keep = parent.trained_uma == null && old && old.trained_uma == null && old.uma === parent.uma && old.sparks?.length ? old.sparks : null
		parents.push({ position, uma: parent.uma, trained_uma: parent.trained_uma, ...(keep ? { sparks: keep } : {}) })
	}
	return { ...plan, parents: parents.sort((a, b) => a.position - b.position) }
}

/** A borrowed parent's typed sparks (utils/typedSparks.ts) replaced. A linked veteran, or no parent there, is left as she is. */
export function withParentSparks(plan: TrialsPlannedRunner, position: 1 | 2, sparks: number[]): TrialsPlannedRunner {
	return {
		...plan,
		parents: plan.parents.map((each) => (each.position === position && each.trained_uma == null ? { ...each, sparks } : each)),
	}
}

/**
 * The same character, by the server's test (team_trials_plans._check_parents):
 * the same outfit, or two outfits of one character. An uma with no character
 * id is matched by herself alone.
 */
export function sameCharacter(a: Pick<CatalogueUma, "id" | "character_id">, b: Pick<CatalogueUma, "id" | "character_id">): boolean {
	return a.id === b.id || (a.character_id != null && a.character_id === b.character_id)
}

/**
 * Can `uma` be a parent of `runner`, beside `other` (the other parent's
 * outfit, if any)? Never the runner's own character, and never the other
 * parent's (our game-data expert, 2026-12-17), in any outfit: the server refuses both
 * (team_trials_plans._check_parents), so the parent pickers don't offer them.
 */
export function canBeParent(
	uma: Pick<CatalogueUma, "id" | "character_id">,
	runner: Pick<CatalogueUma, "id" | "character_id">,
	other: Pick<CatalogueUma, "id" | "character_id"> | undefined
): boolean {
	return !sameCharacter(uma, runner) && !(other && sameCharacter(uma, other))
}

/**
 * A stronger runner's plan, copied ONCE from her veteran's game data
 * (readVeteranGame): the deck she was trained with and the two outfits she
 * inherited from, as the start of what she will be retrained with.
 *
 *   - The game names cards and outfits by ITS ids, so each goes through
 *     `byGameId` to the site's; one the site doesn't have is left out.
 *   - A deck card's game position (1..6, the sixth the borrowed card) is its
 *     slot. The limit breaks are not copied: a plan has none.
 *   - A parent is copied as a bare outfit. The game file doesn't say which of
 *     the player's veterans she was (its succession ids are 0 in every export
 *     checked, 2026-12-17), and guessing by outfit could link the wrong one.
 *     Her sparks and her parents' still count: while the Stronger slot holds
 *     the plan, a parent left as copied is read from this same file
 *     (teamTrialsLetters.lineageParent), so nothing is stored twice.
 *   - A parent of her own character, or of the other parent's (no export has
 *     either), is left out, since the server would refuse the whole plan.
 */
export function planFromVeteran(
	game: Pick<VeteranGame, "deck" | "parents"> | null,
	byGameId: GameIdIndex,
	runner: Pick<CatalogueUma, "id" | "character_id">
): Pick<TrialsPlannedRunner, "cards" | "parents"> {
	if (!game) return { cards: [], parents: [] }
	const cards: TrialsPlannedCard[] = []
	for (const entry of game.deck) {
		const card = byGameId.cards.get(entry.cardId)
		const slot = entry.position
		if (!card || slot < 1 || slot > BORROW_SLOT || cards.some((each) => each.slot === slot)) continue
		cards.push({ slot, support_card: card.id })
	}
	const parents: TrialsPlannedParent[] = []
	let first: CatalogueUma | undefined
	for (const parent of game.parents) {
		// The game's positions are 10 and 20; a plan's are 1 and 2.
		const position = parent.position === 10 ? 1 : parent.position === 20 ? 2 : null
		const uma = parent.cardId === null ? undefined : byGameId.umas.get(parent.cardId)
		if (position === null || !uma || !canBeParent(uma, runner, first)) continue
		parents.push({ position, uma: uma.id, trained_uma: null })
		first = uma
	}
	return { cards: cards.sort((a, b) => a.slot - b.slot), parents: parents.sort((a, b) => a.position - b.position) }
}

/**
 * The blue (stat) and pink (aptitude) stars a planned runner inherits: each
 * linked parent's legacy (legacyOf: her sparks and her own two parents',
 * the way the game counts what a parent passes on), or a borrowed parent's
 * typed sparks (typedSparks.typedLegacy), summed by name across the two.
 * Blue first, then pink, most stars first within each. A bare outfit with
 * nothing typed adds nothing, and no stars at all is an
 * empty list (the column then draws nothing).
 */
export function inheritedStars(legacies: readonly Pick<Legacy, "totals">[]): LegacyTotal[] {
	const sums = new Map<string, LegacyTotal>()
	for (const legacy of legacies) {
		for (const total of legacy.totals) {
			const key = `${total.kind}:${total.name}`
			const sum = sums.get(key) ?? { kind: total.kind, name: total.name, stars: 0 }
			sums.set(key, { ...sum, stars: sum.stars + total.stars })
		}
	}
	return [...sums.values()].sort((a, b) => (a.kind === b.kind ? b.stars - a.stars : a.kind === "stat" ? -1 : 1))
}
