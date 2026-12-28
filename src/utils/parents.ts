/**
 * The parents and grandparents planned for an uma, for Team Trials' planned
 * runners and My team's umas alike (notes/pvp-parents-plan.md): who may stand
 * where, and what the six of them pass on. Pure, so each rule has a plain test
 * (src/__tests__/parents.test.ts). The server's copy is `calculatorapi/parents.py`.
 *
 * A PARENT is one of three things: the player's own veteran (a link; her game
 * file has her sparks and her own two parents), an outfit with the sparks the
 * player typed, or a bare outfit.
 *
 * PLACES. 1 and 2 are the two parents. 11 and 12 are parent 1's own two, 21 and
 * 22 parent 2's, planned only under a parent with no game file. A Team Trials
 * plan has 1 and 2 only, and everything here reads the same with no grandparents.
 */

import type { GrandparentPosition, LegacyPosition, ParentPosition, PlannedParent } from "../types/parents"
import type { CatalogueUma } from "../types/pvpTeam"
import type { TrainedUma } from "../types/trainedUma"
import { typedSparks, type SparkBook } from "./typedSparks"
import { UNKNOWN_PARENT, affinityParent, type AffinityLegacy, type AffinityLineage, type AffinityParent } from "./affinity"
import { legacyOf, type Legacy, type Spark, type VeteranGame } from "./veteranGameData"

/** What a parent's ids are looked up in. Team Trials' TrialsBook is one. */
export interface ParentBook {
	umasById: ReadonlyMap<number, CatalogueUma>
	veteransById: ReadonlyMap<number, TrainedUma>
}

/** Each parent's own two places. */
export const GRANDPARENTS: Readonly<Record<ParentPosition, readonly [GrandparentPosition, GrandparentPosition]>> = { 1: [11, 12], 2: [21, 22] }

/** The parent a grandparent's place is under; null for a parent's own place. */
export const parentAbove = (position: LegacyPosition): ParentPosition | null => (position > 2 ? (Math.floor(position / 10) as ParentPosition) : null)

/** The other of the two: parent 1 for 2, the first grandparent for the second. */
export const siblingOf = (position: LegacyPosition): LegacyPosition => (position % 10 === 1 ? position + 1 : position - 1) as LegacyPosition

/** Generic over the caller's own places, so a Team Trials plan (1 and 2) stays one. */
export const parentAt = <T extends PlannedParent>(parents: readonly T[], position: LegacyPosition): T | undefined =>
	parents.find((parent) => parent.position === position)

/**
 * `parents` with an outfit (and maybe the player's veteran of it) at `position`,
 * or that place emptied with null.
 *
 *   - Typed sparks stay only when the same outfit is picked again with no
 *     veteran: they are that uma's, and a linked veteran's come from her file.
 *   - The two under a parent go when she does: they were that parent's. Picking
 *     the same outfit again, still no veteran, keeps them.
 */
export function placeParent<T extends PlannedParent>(parents: readonly T[], position: T["position"], pick: Pick<PlannedParent, "uma" | "trained_uma"> | null): T[] {
	const old = parentAt(parents, position)
	const same = pick !== null && old !== undefined && old.uma === pick.uma && old.trained_uma == null && pick.trained_uma == null
	const under: readonly number[] = same ? [] : (GRANDPARENTS[position as ParentPosition] ?? [])
	const next = parents.filter((parent) => parent.position !== position && !under.includes(parent.position))
	if (pick) next.push({ position, uma: pick.uma, trained_uma: pick.trained_uma, ...(same && old.sparks?.length ? { sparks: old.sparks } : {}) } as T)
	return next.sort((a, b) => a.position - b.position)
}

/** The typed sparks at `position` replaced. A linked veteran, or an empty place, is left as she is. */
export function typeParentSparks<T extends PlannedParent>(parents: readonly T[], position: LegacyPosition, sparks: number[]): T[] {
	return parents.map((parent) => (parent.position === position && parent.trained_uma == null ? { ...parent, sparks } : parent))
}

type Outfit = Pick<CatalogueUma, "id" | "character_id" | "placeholder">

/**
 * The same character, by the server's test (parents.same_character): the same
 * outfit, or two outfits of one character. An uma with no character id is
 * matched by herself alone.
 */
export function sameCharacter(a: Outfit, b: Outfit): boolean {
	return a.id === b.id || (a.character_id != null && a.character_id === b.character_id)
}

/**
 * Can `uma` be a parent of `child`, beside `other` (the other parent's outfit,
 * if any)? Never the child's own character, and never the other parent's (our
 * game-data expert, 2026-12-17), in any outfit: the server refuses both
 * (parents.check_families), so the parent windows don't offer them. `child` is
 * the uma being trained, or, one level down, the parent. A stand-in ("NPC
 * uma") is nobody's parent.
 */
export function canBeParent(uma: Outfit, child: Outfit, other: Outfit | undefined): boolean {
	return !uma.placeholder && !sameCharacter(uma, child) && !(other && sameCharacter(uma, other))
}

// ── What they pass on ────────────────────────────────────────────────────────

/** The game files of the linked veterans, by veteran id, as far as they are in (hooks/useParentGames.ts). */
export type ParentGames = ReadonlyMap<number, VeteranGame | null>

/** Does her game file name her own two parents? Then nobody is planned under her. */
export const bringsHerParents = (parent: Pick<PlannedParent, "trained_uma"> | undefined, book: ParentBook): boolean =>
	parent?.trained_uma != null && Boolean(book.veteransById.get(parent.trained_uma)?.has_game_data)

/** A parent's own sparks: a veteran's from her file, else the typed ones. Null when none are on record, or not in yet. */
export function ownSparks(parent: PlannedParent, games: ParentGames, sparkBook: SparkBook | null): Spark[] | null {
	if (parent.trained_uma != null) return games.get(parent.trained_uma)?.sparks ?? null
	return parent.sparks?.length && sparkBook ? typedSparks(parent.sparks, sparkBook) : null
}

/**
 * What the parent at `position` passes on: her own sparks and her two parents',
 * the way the game counts a legacy (legacyOf). Her two parents are her game
 * file's, or the ones planned under her. Null when nothing is on record: a
 * bare outfit with nobody known under her adds nothing.
 */
export function plannedLegacy(position: ParentPosition, parents: readonly PlannedParent[], games: ParentGames, sparkBook: SparkBook | null, book: ParentBook): Legacy | null {
	const parent = parentAt(parents, position)
	if (!parent) return null
	if (bringsHerParents(parent, book)) {
		const game = games.get(parent.trained_uma!)
		return game ? legacyOf(game) : null
	}
	const own = ownSparks(parent, games, sparkBook)
	const hers = GRANDPARENTS[position].flatMap((place) => {
		const grandparent = parentAt(parents, place)
		const sparks = grandparent && ownSparks(grandparent, games, sparkBook)
		return sparks ? [{ sparks }] : []
	})
	return own || hers.length > 0 ? legacyOf({ sparks: own ?? [], parents: hers }) : null
}

/**
 * The parent at `position` as the affinity sum reads her (utils/affinity.ts).
 * An empty place is UNKNOWN_PARENT; undefined while a file she needs loads, so
 * a figure waits rather than showing a floor that jumps. A grandparent nobody
 * picked is unknown, and one who isn't a veteran has unknown wins: the sum is
 * then a floor, drawn with a "+".
 */
export function plannedAffinity(position: ParentPosition, parents: readonly PlannedParent[], games: ParentGames, book: ParentBook): AffinityParent | undefined {
	const parent = parentAt(parents, position)
	if (!parent) return UNKNOWN_PARENT
	const chara = book.umasById.get(parent.uma)?.character_id ?? null
	if (bringsHerParents(parent, book)) {
		if (!games.has(parent.trained_uma!)) return undefined
		return affinityParent(chara, games.get(parent.trained_uma!) ?? null)
	}
	const hers = GRANDPARENTS[position].map((place) => parentAt(parents, place))
	if (!hers.some(Boolean)) return affinityParent(chara, null)
	if (hers.some((each) => bringsHerParents(each, book) && !games.has(each!.trained_uma!))) return undefined
	const legacy = (each: PlannedParent | undefined): AffinityLegacy => ({
		chara: each ? (book.umasById.get(each.uma)?.character_id ?? null) : null,
		wins: (each?.trained_uma != null ? games.get(each.trained_uma)?.saddles : null) ?? null,
	})
	return { chara, wins: null, grandparents: [legacy(hers[0]), legacy(hers[1])] }
}

/** The whole family for the affinity sum; null while a file it needs loads. */
export function plannedLineage(trainee: number | null, parents: readonly PlannedParent[], games: ParentGames, book: ParentBook): AffinityLineage | null {
	const [first, second] = [plannedAffinity(1, parents, games, book), plannedAffinity(2, parents, games, book)]
	return first && second ? { trainee, parents: [first, second] } : null
}
