/**
 * The Encyclopedia lists' deeper filters (what a card gives, what an uma grows
 * in, when it came out) and each list's address. The matching itself is
 * utils/listFilters.ts; the lists' first filters, their sorts and the words are
 * utils/encyclopedia.ts.
 */

import type { CatalogueSupportCard, GrowthStat } from "../types/pvpTeam"
import type { CardEffectsRow } from "../types/encyclopedia"
import type { AddressFilter } from "./listAddress"
import { STAT_ICON_PATHS } from "./statIcons"
import {
	APTITUDE_KEYS, CARD_SORT_OPTIONS, RARITY_OPTIONS, REVERSED_VALUES, SHARED_WHERE_KEY, SHARED_WHERE_VALUES,
	STAR_OPTIONS, TYPE_OPTIONS, UMA_SORT_OPTIONS, effectReading, values,
} from "./encyclopedia"
import { COLOUR_FILTERS, DOES_TAGS, RACE_TAGS, STYLE_TAGS, TYPE_FILTERS, WHEN_TAGS, typePicksMatch } from "./skillSearch"

/** The effects a card gives at max limit break, its unique's known part included: the Effect filter's values, as text. */
export function effectsGiven(row: CardEffectsRow | undefined): string[] {
	if (!row) return []
	const types = new Set([...Object.keys(row.effects), ...Object.keys(row.unique?.values ?? {})])
	return [...types].filter((type) => (effectReading(row, Number(type), 4)?.value ?? 0) > 0)
}

/** Does a card give a gold skill of any picked kind? "stat" takes every stat's ("stat_speed"), as on the Skills list. */
export function goldMatches(goldTypes: readonly string[] | undefined, picks: readonly string[]): boolean {
	return picks.length === 0 || (goldTypes ?? []).some((type) => typePicksMatch(type, picks))
}

/** The Gold skill chips: the Skills list's types, those a card gives a gold of. Empty from an API without `gold_types`. */
export function goldOptions(cards: readonly Pick<CatalogueSupportCard, "gold_types">[]): { value: string; label: string }[] {
	const given = cards.flatMap((card) => card.gold_types ?? [])
	return TYPE_FILTERS
		.filter((type) => type.value !== "all" && given.some((gold) => typePicksMatch(gold, [type.value])))
		.map(({ value, label }) => ({ value, label }))
}

/** The Growth chips, each the game's own stat icon. */
export const GROWTH_OPTIONS: { value: GrowthStat; label: string; icon: string }[] = [
	{ value: "speed", label: "Speed", icon: STAT_ICON_PATHS.speed },
	{ value: "stamina", label: "Stamina", icon: STAT_ICON_PATHS.stamina },
	{ value: "power", label: "Power", icon: STAT_ICON_PATHS.power },
	{ value: "guts", label: "Guts", icon: STAT_ICON_PATHS.guts },
	{ value: "wit", label: "Wit", icon: STAT_ICON_PATHS.wit },
]

/** The Released chips: every year the list has a Global release in. */
export function yearOptions(years: Iterable<string | null>): { value: string; label: string }[] {
	return [...new Set(years)].filter((year) => year !== null).sort().map((year) => ({ value: year, label: year }))
}

// ── Each list's address (utils/listAddress.ts) ──────────────────────────────
//
// Collection and "My limit break" stay out: they read the player's own account,
// so in a link they would show a friend something else.

const WHERE_ADDRESS: AddressFilter = { param: "where", key: SHARED_WHERE_KEY, fallback: "all", allow: SHARED_WHERE_VALUES }
const YEAR = /^20\d\d$/

/** The two sort settings every list has, under its own scope. */
function sortAddress(scope: string, sorts: readonly string[]): AddressFilter[] {
	return [
		{ param: "sort", key: `${scope}:sort`, fallback: "name", allow: sorts },
		{ param: "reverse", key: `${scope}:sort-reversed`, fallback: "0", allow: REVERSED_VALUES },
	]
}

export const UMA_ADDRESS: AddressFilter[] = [
	{ param: "q", key: "umas:query" },
	{ param: "stars", key: "umas:stars", allow: values(STAR_OPTIONS), many: true },
	{ param: "distance", key: "umas:apt-distance", allow: APTITUDE_KEYS, many: true },
	{ param: "style", key: "umas:apt-style", allow: APTITUDE_KEYS, many: true },
	{ param: "surface", key: "umas:apt-surface", allow: APTITUDE_KEYS, many: true },
	{ param: "grades", key: "umas:apt-mins", allow: /^[a-z]+:[1-8]$/, many: true },
	{ param: "growth", key: "umas:growth", allow: values(GROWTH_OPTIONS), many: true },
	{ param: "match", key: "umas:growth-match", fallback: "all", allow: ["any"] },
	{ param: "year", key: "umas:year", allow: YEAR, many: true },
	WHERE_ADDRESS,
	...sortAddress("umas", values(UMA_SORT_OPTIONS)),
]

export const CARD_ADDRESS: AddressFilter[] = [
	{ param: "q", key: "cards:query" },
	{ param: "type", key: "cards:type", allow: values(TYPE_OPTIONS), many: true },
	{ param: "rarity", key: "cards:rarity", allow: values(RARITY_OPTIONS), many: true },
	{ param: "effect", key: "cards:has-effect", allow: /^\d{1,3}$/, many: true },
	{ param: "match", key: "cards:effect-match", fallback: "all", allow: ["any"] },
	{ param: "gold", key: "cards:gold", allow: values(TYPE_FILTERS.filter((type) => type.value !== "all")), many: true },
	{ param: "year", key: "cards:year", allow: YEAR, many: true },
	WHERE_ADDRESS,
	...sortAddress("cards", values(CARD_SORT_OPTIONS)),
	{ param: "by", key: "cards:effect", allow: /^\d{1,3}$/ },
]

export const SKILL_ADDRESS: AddressFilter[] = [
	{ param: "q", key: "skills:query" },
	{ param: "color", key: "skills:colour", allow: values(COLOUR_FILTERS), many: true },
	{ param: "type", key: "skills:type", allow: TYPE_FILTERS.flatMap((type) => (type.value === "all" ? [] : [type.value, ...values(type.subs ?? [])])), many: true },
	{ param: "when", key: "skills:when", allow: values(WHEN_TAGS), many: true },
	{ param: "race", key: "skills:race", allow: values(RACE_TAGS), many: true },
	{ param: "style", key: "skills:style", allow: values(STYLE_TAGS), many: true },
	{ param: "does", key: "skills:does", allow: values(DOES_TAGS), many: true },
	{ param: "match", key: "skills:match", fallback: "all", allow: ["any"] },
	WHERE_ADDRESS,
	...sortAddress("skills", ["name", "game_id", "cost"]),
]
