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
 *   stronger   a veteran is linked AND a target evaluation is set: the Goal
 *              lineup's "same uma, stronger". Counts the target, on the Goal only
 *   plan       no veteran: an uma the player means to train. Counts nothing
 *              on the Current lineup, and her target on the Goal
 *
 * A veteran the Collection no longer has (deleted, or dropped by a re-import)
 * reads as a plan: the server nulls the link, and a stale id is treated the
 * same way here.
 *
 * ONE CHARACTER ONCE, ON THE WHOLE TEAM (the game's rule and the API's:
 * pvp_teams.check_lineup). Placing someone who already runs elsewhere MOVES
 * her, and whoever stood in the new place takes her old one.
 *
 * Pure: no React, no fetch, no clock.
 */

import type { CatalogueUma } from "../types/pvpTeam"
import type { TeamTrialsRules, TrialsPlace, TrialsRaceKey, TrialsRaces, TrialsSlot, TrialsStyle } from "../types/teamTrials"
import type { TrainedUma } from "../types/trainedUma"
import { TRIALS_RACES, ratingOf, type Aptitudes, type TrialsRace } from "./teamTrialsRating"

/** The game's limit on a race, and the length every race's list is kept at. */
export const RACE_SIZE = 3

/** What a slot's ids are looked up in: the catalogue's umas and the player's veterans. */
export interface TrialsBook {
	umasById: Map<number, CatalogueUma>
	veteransById: Map<number, TrainedUma>
}

const BLANK_APTITUDES: Aptitudes = {
	turf: null, dirt: null, short: null, mile: null, medium: null, long: null, front: null, pace: null, late: null, end: null,
}

// ── Reading a slot ───────────────────────────────────────────────────────────

export type SlotKind = "veteran" | "stronger" | "plan"

export interface SlotSubject {
	kind: SlotKind
	uma: CatalogueUma | undefined
	/** The linked veteran, when the Collection still has her. */
	veteran: TrainedUma | undefined
	/** Her letters as they are today: the veteran's own, else the uma's starting ones. */
	apt: Aptitudes
	/** Her letters with the slot's targets applied (the same as `apt` when it has none). */
	goalApt: Aptitudes
	/** Her evaluation today, null for a plan and for a hand entry without one. */
	score: number | null
	/** The evaluation the slot aims for, null when none is set. */
	target: number | null
}

export function slotSubject(slot: TrialsSlot, race: TrialsRace, book: TrialsBook): SlotSubject {
	const uma = book.umasById.get(slot.uma)
	const veteran = slot.trained_uma != null ? book.veteransById.get(slot.trained_uma) : undefined
	const apt = veteran ? veteran.apt : uma?.apt ?? BLANK_APTITUDES
	const goalApt: Aptitudes = { ...apt }
	if (slot.target_distance != null) goalApt[race.distance] = slot.target_distance
	if (slot.target_surface != null) goalApt[race.surface] = slot.target_surface
	if (slot.target_style != null) goalApt[slot.style] = slot.target_style
	return {
		kind: !veteran ? "plan" : slot.target_score != null ? "stronger" : "veteran",
		uma,
		veteran,
		apt,
		goalApt,
		score: veteran ? veteran.rank_score : null,
		target: slot.target_score,
	}
}

/**
 * What a slot adds to Team Rank. `withTargets` is the Goal lineup's reading:
 * a plan and a "stronger" slot count their target there, and only there.
 */
export function slotRating(rules: TeamTrialsRules, slot: TrialsSlot | null, race: TrialsRace, book: TrialsBook, withTargets = false): number {
	if (!slot) return 0
	const subject = slotSubject(slot, race, book)
	if (subject.kind === "veteran") return ratingOf(rules, subject.score, subject.apt, race, slot.style)
	if (!withTargets) return subject.kind === "stronger" ? ratingOf(rules, subject.score, subject.apt, race, slot.style) : 0
	return ratingOf(rules, subject.target, subject.goalApt, race, slot.style)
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
 * each. A fact, never a warning (Daptrius, 2026-12-11: it can be the right call).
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

/** A lineup off the wire or the device as the page keeps it: every race there, three places each. */
export function normaliseRaces(races: Partial<Record<TrialsRaceKey, Array<TrialsSlot | null>>> | null | undefined): TrialsRaces {
	const out = emptyRaces()
	for (const race of TRIALS_RACES) {
		const list = races?.[race.key] ?? []
		for (let index = 0; index < RACE_SIZE; index++) out[race.key][index] = list[index] ?? null
	}
	return out
}

/** A new slot with no targets: a veteran's, or a plan when `trainedUma` is null. */
export function newSlot(uma: number, style: TrialsStyle, trainedUma: number | null = null): TrialsSlot {
	return { uma, style, trained_uma: trainedUma, target_score: null, target_distance: null, target_surface: null, target_style: null }
}

export function slotAt(races: TrialsRaces, place: TrialsPlace): TrialsSlot | null {
	return races[place.race][place.index] ?? null
}

export function sameSlot(a: TrialsSlot | null, b: TrialsSlot | null): boolean {
	if (!a || !b) return a === b
	return (
		a.uma === b.uma && a.style === b.style && a.trained_uma === b.trained_uma && a.target_score === b.target_score &&
		a.target_distance === b.target_distance && a.target_surface === b.target_surface && a.target_style === b.target_style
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
 * Change the runner's strategy. A target letter for the strategy belonged to
 * the old one, so it is dropped.
 */
export function setStyle(races: TrialsRaces, place: TrialsPlace, style: TrialsStyle): TrialsRaces {
	const slot = slotAt(races, place)
	if (!slot || slot.style === style) return races
	return withSlot(races, place, { ...slot, style, target_style: null })
}

/** Set any of a slot's four targets. */
export function setTargets(
	races: TrialsRaces,
	place: TrialsPlace,
	targets: Partial<Pick<TrialsSlot, "target_score" | "target_distance" | "target_surface" | "target_style">>
): TrialsRaces {
	const slot = slotAt(races, place)
	return slot ? withSlot(races, place, { ...slot, ...targets }) : races
}
