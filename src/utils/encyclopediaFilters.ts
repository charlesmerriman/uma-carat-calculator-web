/**
 * What an uma or a card can be filtered by beyond its name (what a card gives,
 * what an uma is good at and grows in, when it came out), for the Encyclopedia's
 * lists and the card and uma pickers (utils/pickerFilters.ts) alike, and each
 * list's address. The matching itself is utils/listFilters.ts; the lists' first
 * filters, their sorts and the words are utils/encyclopedia.ts.
 */

import type { AptitudeKey, CatalogueSupportCard, CatalogueUma, GrowthStat } from "../types/pvpTeam"
import type { CardEffectsData, CardEffectsRow } from "../types/encyclopedia"
import type { AddressFilter } from "./listAddress"
import { CARD_TYPE_ICONS } from "./cardTypeIcons"
import { STAT_ICON_PATHS } from "./statIcons"
import {
	APTITUDE_GROUPS, APTITUDE_KEYS, CARD_SORT_OPTIONS, GRADE_OPTIONS, RARITY_OPTIONS, RARITY_WORDS, REVERSED_VALUES,
	SHARED_WHERE_KEY, SHARED_WHERE_VALUES, STAR_OPTIONS, TYPE_OPTIONS, UMA_SORT_OPTIONS, aptitudeLabel, aptitudeMatches,
	effectReading, listWhere, values, type AptitudeGroupId, type ReleaseDates, type SharedWhere,
} from "./encyclopedia"
import { releaseYear } from "./encyclopediaGroups"
import type { EncyclopediaList } from "./encyclopediaRoutes"
import { holdsPicks, matchesPick, pickTokens, type FilterToken, type Match } from "./listFilters"
import { COLOUR_FILTERS, DOES_TAGS, RACE_TAGS, STYLE_TAGS, TYPE_FILTERS, WHEN_TAGS, typePicksMatch } from "./skillSearch"

/** The Type chips, each drawn as its icon, and the Rarity chips, each lit in its metal once picked. */
export const TYPE_PICKS = TYPE_OPTIONS.map((option) => ({ ...option, icon: CARD_TYPE_ICONS[option.value] }))
export const RARITY_PICKS = RARITY_OPTIONS.map((option) => ({ ...option, tone: RARITY_WORDS[Number(option.value)].toLowerCase() }))

/** The effects as choices, by the game's names. */
export function effectChoices(data: CardEffectsData | null): { value: string; label: string }[] {
	return (data?.types ?? []).map((entry) => ({ value: String(entry.type), label: entry.name }))
}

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

/** The deeper filters' picks, for the matching here and the tile's facts (utils/encyclopediaFacts.ts). */
export interface CardPicks {
	effects: readonly string[]
	effectMatch: Match
	golds: readonly string[]
	years: readonly string[]
}
export interface UmaPicks {
	/** Each picked aptitude with its own lowest grade. */
	aptitudes: readonly { key: AptitudeKey; min: string }[]
	growth: readonly GrowthStat[]
	growthMatch: Match
	years: readonly string[]
}

/**
 * Does a card pass the deeper filters? The picks are the ones the list offers
 * (`knownPicks`). Until the effects land (`effects` null) theirs filters nothing.
 */
export function cardDetailsPass(
	card: Pick<CatalogueSupportCard, "id" | "gold_types">,
	picks: CardPicks,
	dates: Map<number, ReleaseDates>,
	effects: CardEffectsData | null,
): boolean {
	return goldMatches(card.gold_types, picks.golds)
		&& matchesPick<string | null>(picks.years, releaseYear(dates.get(card.id)))
		&& (!effects || picks.effects.length === 0 || holdsPicks(picks.effects, effectsGiven(effects.cards[String(card.id)]), picks.effectMatch))
}

/** The same for an uma: every picked aptitude at its own lowest grade, her growth and her year. */
export function umaDetailsPass(
	uma: Pick<CatalogueUma, "id" | "apt" | "growth">,
	picks: UmaPicks,
	dates: Map<number, ReleaseDates>,
): boolean {
	return picks.aptitudes.every((pick) => aptitudeMatches(uma.apt, pick.key, pick.min))
		&& holdsPicks(picks.growth, Object.keys(uma.growth ?? {}) as GrowthStat[], picks.growthMatch)
		&& matchesPick<string | null>(picks.years, releaseYear(dates.get(uma.id)))
}

/** A picked aptitude's lowest grade until it is changed: A. */
export const DEFAULT_GRADE = "7"

/**
 * The aptitude picks' tokens, row by row. An uma must pass every picked column,
 * each at its own grade ("Turf A and Dirt C"), so the grade is set on the token.
 */
export function aptitudeTokens({ picksOf, onChange, minOf, onMin }: {
	picksOf: (group: AptitudeGroupId) => readonly AptitudeKey[]
	onChange: (group: AptitudeGroupId, picks: AptitudeKey[]) => void
	minOf: (key: AptitudeKey) => string
	onMin: (key: AptitudeKey, grade: string) => void
}): FilterToken[] {
	return APTITUDE_GROUPS.flatMap((group) => {
		const picks = picksOf(group.id)
		// pickTokens keeps the options' order, so the two line up.
		const keys = group.keys.map((column) => column.value).filter((key) => picks.includes(key))
		return pickTokens({ filter: group.id, options: group.keys, picks, onChange: (next) => onChange(group.id, next) })
			.map((token, index) => ({
				...token,
				grade: { column: aptitudeLabel(keys[index]), value: minOf(keys[index]), onChange: (grade: string) => onMin(keys[index], grade) },
			}))
	})
}

/** The grades an aptitude pick may hold. */
export const GRADE_VALUES = values(GRADE_OPTIONS)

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
// An uma or card list reads the skills' "Coming to global" as JP only, so its address says that.
const LIST_WHERE_ADDRESS: AddressFilter = { ...WHERE_ADDRESS, writes: (value) => listWhere(value as SharedWhere) }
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
	LIST_WHERE_ADDRESS,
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
	LIST_WHERE_ADDRESS,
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

export const LIST_ADDRESSES: Record<EncyclopediaList, readonly AddressFilter[]> = { umas: UMA_ADDRESS, cards: CARD_ADDRESS, skills: SKILL_ADDRESS }
