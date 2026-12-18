/**
 * A borrowed parent's sparks, typed by hand (notes/team-trials-plan-2.md,
 * "Gated add-ons" 3). A planned runner's parent who is not one of the
 * player's veterans (a friend's or a rental uma) has no game file here, so
 * the player types what the game's screen shows. Pure, so each rule has a
 * plain test (src/__tests__/typedSparks.test.ts).
 *
 * A typed spark is the GAME's factor id, the same id a veteran's file holds
 * and the API's Spark table is keyed by (GET /team-trials/sparks). The id is
 * the spark's own number then its stars: Speed is 1, so 101 is Speed 1 star
 * and 103 Speed 3 stars; Gold Ship's unique skill is her outfit's game id,
 * 100701, so 10070102 is it at 2 stars. A "family" here is that own number
 * (Math.floor(id / 100)): one spark at its three star levels.
 *
 * The rules mirror the server's (team_trials_plans._check_sparks), so the
 * window never offers what a save would refuse: each spark once, at most one
 * stat (blue), one aptitude (pink) and one unique (green), the green her own.
 */

import type { SparkKind } from "../types/trainedUma"
import { legacyOf, type Legacy, type Spark } from "./veteranGameData"

/** One spark at its three star levels: what the window offers as one choice. */
export interface SparkFamily {
	family: number
	kind: SparkKind
	name: string
	/** The factor id at each star level the game has, by stars (1..3). */
	ids: Partial<Record<1 | 2 | 3, number>>
}

/** GET /team-trials/sparks, read once into what the window and the totals need. */
export interface SparkBook {
	byId: ReadonlyMap<number, Spark>
	stats: SparkFamily[]
	aptitudes: SparkFamily[]
	/** By the outfit's GAME id: a parent's green spark is her own unique skill. */
	uniques: ReadonlyMap<number, SparkFamily>
	/** Skills, races and scenarios, by name. */
	whites: SparkFamily[]
}

/**
 * The most sparks one parent's list holds: the server's cap
 * (TEAM_TRIALS_TYPED_SPARKS_MAX), so its raw "no more than 30 elements"
 * never reaches the window.
 */
export const TYPED_SPARKS_MAX = 30

/** The kinds an uma carries at most one of. */
const ONE_EACH: ReadonlySet<SparkKind> = new Set(["stat", "aptitude", "unique"])
/** The white kinds a player can type. The carnival bonus is an event's, and its rows share one name, so it is left out. */
const WHITE_KINDS: ReadonlySet<SparkKind> = new Set(["skill", "race", "scenario"])
/** The order the game lists a parent's sparks in (veteranGameData's KIND_ORDER). */
const KIND_ORDER: SparkKind[] = ["stat", "aptitude", "unique", "skill", "race", "scenario", "carnival"]

export const sparkFamily = (id: number) => Math.floor(id / 100)

/** The list grouped into families, each kind in the game's own id order (Speed, Stamina, Power, Guts, Wit). */
export function sparkBook(rows: readonly Spark[]): SparkBook {
	const byId = new Map<number, Spark>()
	const families = new Map<number, SparkFamily>()
	for (const row of rows) {
		byId.set(row.id, row)
		if (row.stars < 1 || row.stars > 3) continue
		const family = sparkFamily(row.id)
		const entry = families.get(family) ?? { family, kind: row.kind, name: row.name, ids: {} }
		entry.ids[row.stars as 1 | 2 | 3] = row.id
		families.set(family, entry)
	}
	const all = [...families.values()].sort((a, b) => a.family - b.family)
	return {
		byId,
		stats: all.filter((each) => each.kind === "stat"),
		aptitudes: all.filter((each) => each.kind === "aptitude"),
		uniques: new Map(all.filter((each) => each.kind === "unique").map((each) => [each.family, each])),
		whites: all.filter((each) => WHITE_KINDS.has(each.kind)).sort((a, b) => a.name.localeCompare(b.name)),
	}
}

/** The typed ids the book knows, as sparks, in the game's order (a new uma's spark the list doesn't have yet is passed over). */
export function typedSparks(ids: readonly number[] | undefined, book: SparkBook): Spark[] {
	return (ids ?? [])
		.flatMap((id) => {
			const spark = book.byId.get(id)
			return spark ? [spark] : []
		})
		.sort((a, b) => KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind) || a.id - b.id)
}

/** What a borrowed parent passes on, as a linked veteran's legacy reads (legacyOf). Only her own sparks are typed, so no parents of hers. */
export function typedLegacy(ids: readonly number[] | undefined, book: SparkBook): Legacy {
	return legacyOf({ sparks: typedSparks(ids, book), parents: [] })
}

/** Her typed spark of `family`, if she has one. */
export function sparkOf(ids: readonly number[] | undefined, family: number): number | null {
	return (ids ?? []).find((id) => sparkFamily(id) === family) ?? null
}

/**
 * Her sparks with `family` set to `stars`, or taken off with null. A stat,
 * aptitude or unique replaces the one of its kind she had (she carries one
 * each); a white replaces only itself. Ids the book doesn't know are kept.
 * At TYPED_SPARKS_MAX a new spark is not added.
 */
export function withSpark(ids: readonly number[] | undefined, book: SparkBook, family: SparkFamily, stars: 1 | 2 | 3 | null): number[] {
	const one = ONE_EACH.has(family.kind)
	const kept = (ids ?? []).filter((id) => {
		if (sparkFamily(id) === family.family) return false
		return !(one && book.byId.get(id)?.kind === family.kind)
	})
	const id = stars === null ? undefined : family.ids[stars]
	if (id === undefined) return kept
	// A spark that would go past the cap is not added; a change of stars or a swap adds nothing.
	return kept.length >= TYPED_SPARKS_MAX ? [...(ids ?? [])] : [...kept, id]
}

/** The white sparks whose name holds `query` (any case), at most `limit`, leaving out the ones she has. */
export function findWhites(book: SparkBook, query: string, have: readonly number[] | undefined, limit = 8): SparkFamily[] {
	const words = query.trim().toLowerCase()
	if (!words) return []
	const taken = new Set((have ?? []).map(sparkFamily))
	const found: SparkFamily[] = []
	for (const family of book.whites) {
		if (taken.has(family.family) || !family.name.toLowerCase().includes(words)) continue
		found.push(family)
		if (found.length === limit) break
	}
	return found
}
