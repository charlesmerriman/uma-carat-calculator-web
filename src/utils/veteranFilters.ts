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
 */

import type { AptitudeKey } from "../types/pvpTeam"
import type { TrainedUma } from "../types/trainedUma"
import { parseApiDate } from "./dateFormat"
import { aptitudeMatches, sortsHighFirst, type AptitudeGroupId } from "./encyclopedia"
import { DEFAULT_GRADE } from "./encyclopediaFilters"
import { compareNames } from "./nameOrder"

/**
 * The kinds of window, each with its own rows and its own memory: a parent
 * (My team's and Team Trials', one memory for both), and one of the two places
 * under a parent, where somebody else is being looked for.
 */
export type VeteranWindow = "parent" | "under"

/** One row of the folded panel. */
type VeteranFilterRow = AptitudeGroupId | "icon"

const PARENT_ROWS: readonly VeteranFilterRow[] = ["surface", "distance", "style", "icon"]

/** Which rows a window's panel has, top to bottom. */
export const VETERAN_ROWS: Readonly<Record<VeteranWindow, readonly VeteranFilterRow[]>> = {
	parent: PARENT_ROWS,
	under: PARENT_ROWS,
}

/** The keys the Collection's list sorts by too; directionWords (utils/encyclopedia.ts) words their directions. */
export type VeteranOrder = "trained" | "score" | "name"

export const VETERAN_SORTS: { value: VeteranOrder; label: string }[] = [
	{ value: "trained", label: "Date acquired" },
	{ value: "score", label: "Rating" },
	{ value: "name", label: "Name" },
]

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
	sort: VeteranOrder
	reversed: boolean
}

export const NO_VETERAN_PICKS: VeteranPicks = { aptitudes: [], mins: {}, favorites: [], sort: "trained", reversed: false }

/** What these veterans can be filtered by, as far as it differs from player to player. */
export interface VeteranOffer {
	/** Some of them are favorites. An import older than the lock has none. */
	favorites: boolean
	/** The favorite icons in use, by the game's number. */
	icons: number[]
}

export function veteranOffer(veterans: readonly TrainedUma[]): VeteranOffer {
	const icons = new Set(veterans.flatMap((veteran) => veteran.favorite_icon ?? []))
	return { favorites: veterans.some((veteran) => veteran.is_locked), icons: [...icons].sort((a, b) => a - b) }
}

/**
 * The remembered picks these veterans still offer. One they don't (an icon
 * nobody wears any more) would empty the list with no chip to say why, so it
 * doesn't filter (the rule of utils/listFilters.ts knownPicks).
 */
export function knownVeteranPicks(picks: VeteranPicks, offer: VeteranOffer): VeteranPicks {
	const offered = (pick: FavoritePick) => {
		if (pick === "any") return offer.favorites
		return pick === "none" ? offer.icons.length > 0 : offer.icons.includes(Number(pick))
	}
	return { ...picks, favorites: picks.favorites.filter(offered) }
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

/** Does she pass everything picked? Every letter must hold, and any one of the favorites. */
export function veteranPasses(veteran: TrainedUma, picks: VeteranPicks): boolean {
	return (
		picks.aptitudes.every((key) => aptitudeMatches(veteran.apt, key, picks.mins[key] ?? DEFAULT_GRADE)) &&
		(picks.favorites.length === 0 || picks.favorites.some((pick) => favoritePasses(veteran, pick)))
	)
}

/** When she was trained, as epoch ms; the day she was added for one with no training date. */
function acquired(veteran: TrainedUma): number | null {
	return parseApiDate(veteran.trained_at ?? veteran.created_at)?.getTime() ?? null
}

/**
 * `rows` in the chosen order, as a new array. Reversing turns the comparison
 * round and never the list, so whoever can't be placed stays last. Equal ones
 * keep the order they came in (the API's, newest first), where the site's
 * shared sortByValue would put them by name.
 */
export function sortVeterans<T extends { veteran: TrainedUma; uma: { name: string } }>(rows: readonly T[], order: VeteranOrder, reversed: boolean): T[] {
	const direction = sortsHighFirst(order, reversed) ? -1 : 1
	if (order === "name") return [...rows].sort((a, b) => direction * compareNames(a.uma.name, b.uma.name))
	const valueOf = (veteran: TrainedUma) => (order === "trained" ? acquired(veteran) : veteran.rank_score)
	return rows
		.map((row) => ({ row, value: valueOf(row.veteran) }))
		.sort((a, b) => {
			if (a.value === null || b.value === null) return Number(a.value === null) - Number(b.value === null)
			return direction * (a.value - b.value)
		})
		.map(({ row }) => row)
}
