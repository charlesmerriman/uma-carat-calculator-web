/**
 * What a list of the player's own veterans filters and sorts by, wherever one
 * is picked (notes/veteran-pickers-plan.md). Pure, so each rule has a plain
 * test (src/__tests__/veteranFilters.test.ts). The React half is
 * hooks/useVeteranFilters.ts, the controls components/filters/VeteranFilters.tsx.
 *
 * ONE RULE FOR WHAT ISN'T KNOWN: a veteran who doesn't have a fact (one typed
 * by hand, mostly) never passes a filter on it, and sorts last both ways round.
 * Two exceptions, both honest: with no training date she goes by the day she
 * was added, and with no favorite she counts as "No icon".
 *
 * A FILTER ONLY EVER NARROWS what a window offers. Who may stand where is
 * decided before this, and who is blocked goes last after it.
 *
 * SPARKS ARE ASKED FOR BY PLACE, not only added up: "3 stars of Medium on her,
 * and 1 star of Dirt anywhere". A spark on the uma being picked is about twice
 * as likely to be passed on as the same one on her parent, so two umas with the
 * same stars in total are not the same find. Every spark asked for must hold.
 * Who holds what is one request for the whole Collection
 * (services/trainedUmaQueries.ts useVeteranSparks), so a window can be waiting
 * for it: until it is in, nobody is known to hold anything.
 */

import type { AptitudeKey } from "../types/pvpTeam"
import type { SparkKind, SparkName, StatKey, TrainedUma, VeteranSparks } from "../types/trainedUma"
import { parseApiDate } from "./dateFormat"
import { aptitudeMatches, sortsHighFirst, type AptitudeGroupId } from "./encyclopedia"
import { DEFAULT_GRADE } from "./encyclopediaFilters"
import { compareNames } from "./nameOrder"
import { nameMatches, searchKey } from "./searchText"
import { STAT_KEYS, STAT_LABELS } from "./trainedUmas"
import { isColoredSpark, type Spark } from "./veteranGameData"

/**
 * The kinds of window, each with its own rows and its own memory: a parent
 * (My team's and Team Trials', one memory for both), one of the two places
 * under a parent, where somebody else is being looked for, a Team Trials
 * runner, "Which X is she?", the veterans of one outfit, and the Collection's
 * list, which is no window but filters the same.
 */
export type VeteranWindow = "parent" | "under" | "runner" | "one" | "collection"

/** One row of the folded panel; "sparks" is the three of them (blue, pink, then green and white). */
type VeteranFilterRow = AptitudeGroupId | "icon" | "sparks"

const PARENT_ROWS: readonly VeteranFilterRow[] = ["sparks", "surface", "distance", "style", "icon"]
const ALL_ROWS: readonly VeteranFilterRow[] = ["surface", "distance", "style", "sparks", "icon"]

/** Which rows a window's panel has, top to bottom. */
export const VETERAN_ROWS: Readonly<Record<VeteranWindow, readonly VeteranFilterRow[]>> = {
	parent: PARENT_ROWS,
	under: PARENT_ROWS,
	// Her letters come first where she isn't being picked as a parent. The race's
	// surface and distance are the window's own two switches, so not here as well.
	runner: ["style", "sparks", "icon"],
	one: ALL_ROWS,
	collection: ALL_ROWS,
}

/** Whose sparks count: hers and her two parents' added up, only hers, or only her parents'. */
export type SparkPlace = "all" | "her" | "parents"

export const SPARK_PLACE_LABELS: Readonly<Record<SparkPlace, string>> = { all: "Anywhere", her: "On her", parents: "Her parents" }

/**
 * The places a spark can be asked for in each window, the one a new spark
 * starts at first. With one place there is no menu: of a parent's own parent,
 * only her own sparks reach the uma being trained.
 */
export const SPARK_PLACES: Readonly<Record<VeteranWindow, readonly SparkPlace[]>> = {
	parent: ["all", "her", "parents"],
	under: ["her"],
	runner: ["all", "her", "parents"],
	one: ["all", "her", "parents"],
	collection: ["all", "her", "parents"],
}

/** What a Team Trials runner is worth in the race: skill points on offer, and Team Rank. The window works both out itself. */
export type RaceOrder = "offer" | "rank"
/** directionWords and sortsHighFirst (utils/encyclopedia.ts) know each one's direction. */
export type VeteranOrder = "trained" | "score" | "name" | RaceOrder | StatKey

/** A window's Sort menu; the Collection's has her five stats after them. */
export const VETERAN_SORTS: { value: VeteranOrder; label: string }[] = [
	{ value: "trained", label: "Date acquired" },
	{ value: "score", label: "Rating" },
	{ value: "name", label: "Name" },
]
export const COLLECTION_SORTS: typeof VETERAN_SORTS = [...VETERAN_SORTS, ...STAT_KEYS.map((stat) => ({ value: stat, label: STAT_LABELS[stat] }))]

/** Any favorite at all, one without an icon, or one icon by the game's number. */
export type FavoritePick = "any" | "none" | `${number}`

export interface VeteranPicks {
	aptitudes: AptitudeKey[]
	/** Each column's lowest grade, once moved off A. */
	mins: Partial<Record<AptitudeKey, string>>
	/**
	 * The Favorites switch and the Icon chips, as ONE state, so the two can
	 * never disagree: the switch alone is ["any"]. Several mean any of them.
	 */
	favorites: FavoritePick[]
	/** The sparks asked for, in the order they were. */
	needs: SparkNeed[]
	sort: VeteranOrder
	reversed: boolean
}

export const NO_VETERAN_PICKS: VeteranPicks = { aptitudes: [], mins: {}, favorites: [], needs: [], sort: "trained", reversed: false }

/** What these veterans can be filtered by, as far as it differs from player to player. */
export interface VeteranOffer {
	/** Some of them are favorites. An import older than the lock has none. */
	favorites: boolean
	/** The favorite icons in use, by the game's number. */
	icons: number[]
	/** The green and white sparks they hold, by name, or why we can't say. */
	sparks: readonly SparkChoice[] | "loading" | "failed"
}

export function veteranOffer(veterans: readonly TrainedUma[], window: VeteranWindow, held: SparksHeld | "loading" | "failed"): VeteranOffer {
	const icons = new Set(veterans.flatMap((veteran) => veteran.favorite_icon ?? []))
	return {
		favorites: veterans.some((veteran) => veteran.is_locked),
		icons: [...icons].sort((a, b) => a - b),
		sparks: typeof held === "string" ? held : sparkChoices(veterans, window, held),
	}
}

/**
 * The remembered picks these veterans still offer. One they don't (an icon
 * nobody wears any more) would empty the list with no chip to say why, so it
 * doesn't filter (the rule of utils/listFilters.ts knownPicks). The same goes
 * for a green or white spark nobody here holds; a blue or pink one stays,
 * because its chip is always there to say so. When who holds what didn't load,
 * no spark filters, and the ones asked for are still remembered.
 */
export function knownVeteranPicks(picks: VeteranPicks, offer: VeteranOffer): VeteranPicks {
	const offered = (pick: FavoritePick) => {
		if (pick === "any") return offer.favorites
		return pick === "none" ? offer.icons.length > 0 : offer.icons.includes(Number(pick))
	}
	const { sparks } = offer
	const holds = (need: SparkNeed) => {
		if (typeof sparks === "string") return sparks === "loading"
		return need.kind === "stat" || need.kind === "aptitude" || sparks.some((spark) => isSameSpark(spark, need))
	}
	return { ...picks, favorites: picks.favorites.filter(offered), needs: picks.needs.filter(holds) }
}

/** Is the Favorites switch lit: does the list hold favorites and nobody else? */
export function onlyFavorites(favorites: readonly FavoritePick[]): boolean {
	return favorites.length > 0 && !favorites.includes("none")
}

/**
 * The switch reads the lock, which is the game's favorite; an icon reads the
 * icon. A favorite whose file holds no icon we can read passes both the switch
 * and "No icon".
 */
function favoritePasses(veteran: TrainedUma, pick: FavoritePick): boolean {
	if (pick === "any") return Boolean(veteran.is_locked)
	return pick === "none" ? veteran.favorite_icon == null : veteran.favorite_icon === Number(pick)
}

/** Does she pass everything picked? Every letter and every spark must hold, and any one of the favorites. */
export function veteranPasses(veteran: TrainedUma, picks: VeteranPicks, held: SparksHeld): boolean {
	return (
		picks.needs.every((need) => needPasses(held.get(veteran.id), need)) &&
		picks.aptitudes.every((key) => aptitudeMatches(veteran.apt, key, picks.mins[key] ?? DEFAULT_GRADE)) &&
		(picks.favorites.length === 0 || picks.favorites.some((pick) => favoritePasses(veteran, pick)))
	)
}

/** A spark by what it is, whatever its stars: no name is in two kinds, but the kind is its colour. */
export type SparkChoice = Pick<SparkName, "kind" | "name">

/** One spark asked for: at least `stars` of it, counted over `where`. */
export interface SparkNeed extends SparkChoice {
	stars: number
	where: SparkPlace
}

/** Every veteran's sparks as they are now, by her id. One typed by hand isn't in it: what she holds isn't known. */
export type SparksHeld = ReadonlyMap<number, {
	her: readonly Spark[]
	/** Her two parents', in one list. */
	parents: readonly Spark[]
}>

/** Who holds what, out of the API's answer. The carnival bonus is an event's and nobody looks for it, so it goes here. */
export function readSparksHeld({ sparks, veterans }: VeteranSparks): SparksHeld {
	const byId = new Map(
		Object.entries(sparks).flatMap(([id, spark]) => (spark.kind === "carnival" ? [] : [[Number(id), { id: Number(id), ...spark }] as const]))
	)
	const named = (ids: readonly number[] = []) => ids.flatMap((id) => byId.get(id) ?? [])
	return new Map(
		Object.entries(veterans).map(([id, [hers, ...parents]]) => [Number(id), { her: named(hers), parents: named(parents.flat()) }])
	)
}

export function isSameSpark(one: SparkChoice, other: SparkChoice): boolean {
	return one.kind === other.kind && one.name === other.name
}

/**
 * The most stars of a spark a place can hold: 3 on each uma. A green spark is
 * one outfit's own, and she and her parents are three different umas, so only
 * one of them can have it.
 */
export function mostStars(kind: SparkKind, where: SparkPlace): number {
	if (kind === "unique") return 3
	return { all: 9, her: 3, parents: 6 }[where]
}

/** `needs` with the spark asked for at the window's widest place, from 1 star, or taken off when it was on. */
export function toggleNeed(needs: readonly SparkNeed[], { kind, name }: SparkChoice, window: VeteranWindow): SparkNeed[] {
	const others = needs.filter((need) => !isSameSpark(need, { kind, name }))
	return others.length < needs.length ? others : [...needs, { kind, name, stars: 1, where: SPARK_PLACES[window][0] }]
}

/** `needs` with one of them changed. A smaller place lowers its stars to the most that place can hold. */
export function changeNeed(needs: readonly SparkNeed[], need: SparkNeed, next: Partial<Pick<SparkNeed, "stars" | "where">>): SparkNeed[] {
	return needs.map((each) => {
		if (!isSameSpark(each, need)) return each
		const changed = { ...each, ...next }
		return { ...changed, stars: Math.min(changed.stars, mostStars(changed.kind, changed.where)) }
	})
}

/** Has she the stars, in the place they are asked for? Never one whose sparks aren't known. */
function needPasses(held: ReturnType<SparksHeld["get"]>, need: SparkNeed): boolean {
	if (!held) return false
	const counted = need.where === "her" ? held.her : need.where === "parents" ? held.parents : [...held.her, ...held.parents]
	return counted.reduce((sum, spark) => sum + (isSameSpark(spark, need) ? spark.stars : 0), 0) >= need.stars
}

/** The green and white sparks these veterans hold where this window counts them, by name. */
function sparkChoices(veterans: readonly TrainedUma[], window: VeteranWindow, held: SparksHeld): SparkChoice[] {
	const withParents = SPARK_PLACES[window].some((place) => place !== "her")
	const choices = new Map<string, SparkChoice>()
	for (const { id } of veterans) {
		const hers = held.get(id)
		if (!hers) continue
		for (const spark of withParents ? [...hers.her, ...hers.parents] : hers.her) {
			if (spark.kind !== "stat" && spark.kind !== "aptitude") choices.set(`${spark.kind}:${spark.name}`, { kind: spark.kind, name: spark.name })
		}
	}
	return [...choices.values()].sort((a, b) => compareNames(a.name, b.name))
}

/** The sparks a search finds, at most `limit`, without the ones already asked for. Nothing until a letter is typed. */
export function findSparks(choices: readonly SparkChoice[], query: string, needs: readonly SparkNeed[], limit = 8): SparkChoice[] {
	if (!searchKey(query)) return []
	return choices.filter((spark) => nameMatches(query, spark.name) && !needs.some((need) => isSameSpark(need, spark))).slice(0, limit)
}

/** Her own sparks as her tile reads them: the coloured ones and the white ones asked for by name, the rest a count. */
export function tileSparks(sparks: readonly Spark[], needs: readonly SparkNeed[]): { named: Spark[]; whites: number } {
	const named = sparks.filter((spark) => isColoredSpark(spark) || needs.some((need) => isSameSpark(need, spark)))
	return { named, whites: sparks.length - named.length }
}

/** The sparks asked for that her parents carry, when theirs count: the rest of why she is listed. */
export function parentsSparks(held: SparksHeld, veteran: number, needs: readonly SparkNeed[]): Spark[] {
	const counted = needs.filter((need) => need.where !== "her")
	return (held.get(veteran)?.parents ?? []).filter((spark) => counted.some((need) => isSameSpark(need, spark)))
}

/**
 * The sparks she is listed for, hers and her parents', each counted where it
 * was asked for: what a tile with no sparks of its own says.
 */
export function askedSparks(held: SparksHeld, veteran: number, needs: readonly SparkNeed[]): { her: Spark[]; parents: Spark[] } {
	const counted = needs.filter((need) => need.where !== "parents")
	return {
		her: (held.get(veteran)?.her ?? []).filter((spark) => counted.some((need) => isSameSpark(need, spark))),
		parents: parentsSparks(held, veteran, needs),
	}
}

/** When she was trained, as epoch ms; the day she was added for one with no training date. */
function acquired(veteran: TrainedUma): number | null {
	return parseApiDate(veteran.trained_at ?? veteran.created_at)?.getTime() ?? null
}

/**
 * `rows` in the chosen order, as a new array. Reversing turns the comparison
 * round and never the list, so whoever can't be placed stays last. Equal ones
 * keep the order they came in (the API's, newest first), where the site's
 * shared sortByValue would put them by name. `figure` is what a window's own
 * order reads (a RaceOrder), null for whoever has none.
 */
export function sortVeterans<T extends { veteran: TrainedUma; uma: { name: string } }>(
	rows: readonly T[], order: VeteranOrder, reversed: boolean, figure?: (row: T) => number | null
): T[] {
	const direction = sortsHighFirst(order, reversed) ? -1 : 1
	if (order === "name") return [...rows].sort((a, b) => direction * compareNames(a.uma.name, b.uma.name))
	const stat = STAT_KEYS.find((key) => key === order)
	const valueOf = figure ?? (({ veteran }: T) => (order === "trained" ? acquired(veteran) : stat ? veteran[stat] : veteran.rank_score))
	return rows
		.map((row) => ({ row, value: valueOf(row) }))
		.sort((a, b) => {
			if (a.value === null || b.value === null) return Number(a.value === null) - Number(b.value === null)
			return direction * (a.value - b.value)
		})
		.map(({ row }) => row)
}
