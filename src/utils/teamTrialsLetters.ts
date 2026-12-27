/**
 * The letters a planned runner starts her career with, from the pink sparks
 * of her six legacies (notes/team-trials/inheritance-research.md, section (a);
 * confirmed by our game-data expert and by the game's own careers, 2026-12-17).
 *
 * THE RULE: for each aptitude, add the pink stars of all six legacies (both
 * parents and all four grandparents), look the step up ONCE on that sum, and
 * move her own letter up by it, never past A:
 *
 *   0 stars      +0
 *   1 to 3       +1
 *   4 to 6       +2
 *   7 to 9       +3
 *   10 or more   +4
 *
 * The order matters: a step looked up per parent and then added is one of the
 * readings real careers disproved (1★ on each parent is 2★, so +1, not +2).
 * A letter never goes down during a career and S only comes mid-run, so this
 * is a floor: the letter she starts at, which events can still lift.
 *
 * Worked example (the note's Smart Falcon): Late Surger G with 2★ + 2★ from
 * parent 1's side is 4★, +2, so E; Pace Chaser D with 3★ from a grandparent
 * is +1, so C; Dirt A with 2★ stays A (capped).
 *
 * The input is the two parents' legacies already summed by name
 * (teamTrialsPlans.inheritedStars over legacyOf, which counts a parent and her
 * own two parents): that sum IS the six legacies. A borrowed parent's typed
 * sparks count as her side (her parents aren't typed), and a bare outfit adds
 * nothing, unless it is a Stronger runner's copied parent, read from her
 * veteran's file (lineageParent).
 *
 * The step table is a parameter with the game's table as its default
 * (`succession_initial_factor` rows 4 to 7). It is written here until the
 * API's game-file snapshot carries that table; a game update to it would
 * need this default changed.
 *
 * TEAM RANK READS THESE TOO (the owner, 2026-12-17: "If the planned uma is
 * just herself, use hers, but if her planned parents are selected, then use
 * the ones she'd start with, as it's guaranteed at the start of their career
 * run"). `planStartLetters` is that rule, and every Team Rank figure of a
 * plan reads it through the page's TrialsBook (teamTrialsLineup.plannedLetters).
 * A Stronger runner whose slot runs a plan reads it too (the owner, the same
 * day: a veteran's finished letters may hold mid-career procs a new career
 * can't count on), with no parent at all keeping her veteran's letters.
 *
 * Pure: no React, no fetch.
 */

import type { AptitudeKey, CatalogueUma } from "../types/pvpTeam"
import type { PlannedParent } from "../types/parents"
import type { TrialsPlannedParent } from "../types/teamTrials"
import type { VeteranDetail } from "../types/trainedUma"
import { inheritedStars } from "./teamTrialsPlans"
import type { Aptitudes } from "./teamTrialsRating"
import { typedLegacy, type SparkBook } from "./typedSparks"
import { legacyOf, readVeteranGame, type Legacy, type LegacyTotal, type Parent, type VeteranGame } from "./veteranGameData"

/** One row of the step table: from this many stars, this many letters up. */
interface StartStep {
	stars: number
	up: number
}

/** The game's table (`succession_initial_factor`, factor_type 2), lowest first. */
const START_STEPS: readonly StartStep[] = [
	{ stars: 1, up: 1 },
	{ stars: 4, up: 2 },
	{ stars: 7, up: 3 },
	{ stars: 10, up: 4 },
]

/** 7 is A on the game's 1..8 (G..S) scale: the most a start can reach. */
const LETTER_A = 7

/**
 * A pink spark's name (the API's Spark table, the game's own words) to the
 * aptitude it raises. Sprint is the `short` column.
 */
const PINK_APTITUDES: Readonly<Record<string, AptitudeKey>> = {
	Turf: "turf",
	Dirt: "dirt",
	Sprint: "short",
	Mile: "mile",
	Medium: "medium",
	Long: "long",
	"Front Runner": "front",
	"Pace Chaser": "pace",
	"Late Surger": "late",
	"End Closer": "end",
}

/** The aptitude a pink spark of this name raises, or null for a name this list doesn't know. */
export function pinkAptitude(name: string): AptitudeKey | null {
	return PINK_APTITUDES[name] ?? null
}

/** How many letters up this many stars move her: the highest row the sum reaches. */
function stepFor(stars: number, steps: readonly StartStep[]): number {
	let up = 0
	for (const step of steps) if (stars >= step.stars) up = step.up
	return up
}

/**
 * Her letters at the start of a career: her own (`apt`, the outfit's) moved
 * up by the step for each aptitude's summed pink stars, capped at A. A blank
 * letter stays blank, and one already above A (an outfit's own S) is never
 * lowered. Blue totals and names it doesn't know are passed over.
 */
export function startingLetters(apt: Aptitudes, totals: readonly LegacyTotal[], steps: readonly StartStep[] = START_STEPS): Aptitudes {
	const stars = new Map<AptitudeKey, number>()
	for (const total of totals) {
		if (total.kind !== "aptitude") continue
		const key = pinkAptitude(total.name)
		if (key) stars.set(key, (stars.get(key) ?? 0) + total.stars)
	}
	const start = { ...apt }
	for (const [key, sum] of stars) {
		const own = apt[key]
		if (own == null || own >= LETTER_A) continue
		start[key] = Math.min(LETTER_A, own + stepFor(sum, steps))
	}
	return start
}

/**
 * A Stronger runner's lineage: the game file of the veteran her slot links
 * (readVeteranGame), whose parents her plan was copied from by "Plan new
 * deck" (teamTrialsPlans.planFromVeteran), and the catalogue to match their
 * outfits by the game's ids.
 */
export interface Lineage {
	game: Pick<VeteranGame, "parents">
	umasById: ReadonlyMap<number, Pick<CatalogueUma, "game_id">>
}

/**
 * The row of her veteran's lineage a plan's parent stands for, or null.
 *
 * WHY THIS EXISTS. A Stronger runner's plan copies her veteran's two parents
 * as bare outfits (planFromVeteran: the plan stores no sparks for them, and
 * no link to which veteran they came from). Counted as they are she would
 * start from the outfit's own letters, as if her parents had no pinks, when
 * her game file holds every pink of all six legacies. So the link is the
 * SLOT: it holds both her veteran and her plan (teamTrialsLineup.planLineages),
 * and a plan parent that is still the copy is read from that file.
 *
 * STILL THE COPY means all of: no veteran of the player's linked, nothing
 * typed, and the same outfit in the same place as her file's parent (the
 * game's positions 10 and 20 are a plan's 1 and 2). Any other parent (picked
 * again, typed, a veteran linked) is the player's own choice and counts by
 * the plan's usual rule (parentLegacy). Typed sparks win on purpose: they
 * are what the player said that parent holds.
 *
 * Plans made before this rule (copied the same way, nothing else stored)
 * match the same way, so they need no migration.
 */
export function lineageParent(parent: TrialsPlannedParent, lineage: Lineage | null): Parent | null {
	if (!lineage || parent.trained_uma != null || parent.sparks?.length) return null
	const gameId = lineage.umasById.get(parent.uma)?.game_id
	if (gameId == null) return null
	const row = lineage.game.parents.find((each) => each.position === parent.position * 10)
	return row && row.cardId === gameId ? row : null
}

/**
 * What one planned parent passes on, from what is on record: a borrowed
 * parent's typed sparks once the spark list is in, a linked veteran's legacy
 * (legacyOf, her own sparks and her two parents') once her record is in, a
 * Stronger runner's copied parent's from her lineage (lineageParent: that
 * parent's sparks and HER two parents', the runner's grandparents). Null for
 * a bare outfit with nothing typed, a hand entry, or a record or list not in
 * yet (or failed): she adds nothing until it is.
 */
export function parentLegacy(parent: TrialsPlannedParent, detail: VeteranDetail | undefined, sparkBook: SparkBook | null, lineage: Lineage | null = null): Legacy | null {
	if (parent.trained_uma == null) {
		if (parent.sparks?.length) return sparkBook ? typedLegacy(parent.sparks, sparkBook) : null
		const copied = lineageParent(parent, lineage)
		// legacyOf over the parent's row: her sparks, and her own two parents' (the runner's grandparents).
		return copied ? legacyOf({ sparks: copied.sparks, parents: copied.grandparents }) : null
	}
	const game = detail ? readVeteranGame(detail.game_data, detail.sparks) : null
	return game ? legacyOf(game) : null
}

/**
 * The letters a plan's Team Rank reads. No parent picked: her own (`own`,
 * the outfit's). Any parent picked: the letters she starts her career with
 * over the legacies on record (`legacies`, one per parent whose sparks are
 * known), so an outfit-only parent adds nothing.
 *
 * A partial sum is still right as far as it goes: pinks only ever raise a
 * letter, so the stars known so far are a floor the rest can only lift. The
 * page counts what it has (one parent loaded, the other a bare outfit or
 * still loading) and the letter rises when the rest arrives; it never blanks.
 */
export function planStartLetters(own: Aptitudes, parents: readonly PlannedParent[], legacies: readonly Pick<Legacy, "totals">[]): Aptitudes {
	if (parents.length === 0) return own
	return startingLetters(own, inheritedStars(legacies))
}
