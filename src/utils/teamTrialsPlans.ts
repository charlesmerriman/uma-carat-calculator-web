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

import type { TrialsPlace, TrialsPlannedRunner, TrialsRaceKey, TrialsRaces, TrialsSlot, TrialsStyle } from "../types/teamTrials"
import { RACE_SIZE, slotAt } from "./teamTrialsLineup"
import { TRIALS_RACES } from "./teamTrialsRating"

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
	changes: Partial<Pick<TrialsPlannedRunner, "style" | "target_score">>
): TrialsPlannedRunner[] {
	return plans.map((plan) => (plan.key === key ? { ...plan, ...changes } : plan))
}

/** Take a plan off the list (the saver DELETEs it). Only for a plan no slot holds: see `heldBy`. */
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
	target: number | null
): { races: TrialsRaces; plans: TrialsPlannedRunner[] } | null {
	const slot = slotAt(races, place)
	if (!slot || slot.planned_runner != null || benchFull(plans, place.race)) return null
	const plan = newPlan(plans, { key, race: place.race, uma: slot.uma, style: slot.style, target_score: target })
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
 *     strategy, target, deck and parents, and the slot points at the copy.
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
					const copy = { ...newPlan(outPlans, { key: newKey(), race: race.key, uma: plan.uma, style: plan.style }), target_score: plan.target_score, cards: plan.cards, parents: plan.parents }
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
