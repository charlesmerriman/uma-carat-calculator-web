/**
 * What the card and uma pickers filter and sort by: the PvP team builder's
 * (components/pvp/PvpCardPicker.tsx, which Team Trials' card picker draws too)
 * and the Selectors page's two (components/selectors). The matching is the
 * Encyclopedia lists' own (utils/encyclopediaFilters.ts); this holds a picker's
 * picks, its order and its tokens. The React half is hooks/usePickerFilters.ts.
 *
 * A FILTER ONLY EVER NARROWS what the picker already offers. What a selector
 * may take, what a team may hold and what is blocked are decided before and
 * after this, never here.
 *
 * AN ORDER THE LIST ARRIVES IN stays as it arrived (`arrivesBy`): the team
 * builder's cards come by name (its stand-in cards first), a selector's newest
 * first by the date its cutoff reads. Both were there before the menu was.
 */

import type { AptitudeKey, CatalogueSupportCard, CatalogueUma, GrowthStat } from "../types/pvpTeam"
import type { CardEffectsData } from "../types/encyclopedia"
import {
	APTITUDE_GROUPS, APTITUDE_KEYS, OWNED_OPTIONS, STAR_OPTIONS, aptitudeLabel, ownedMatches, sortAptitude, sortByEffect,
	sortByValue, sortList, sortsHighFirst, type AptitudeGroupId, type OwnedFilter, type RarityFilter, type ReleaseDates,
	type StarFilter, type TypeFilter, type UmaSortOrder,
} from "./encyclopedia"
import { DEFAULT_GRADE, GROWTH_OPTIONS, aptitudeTokens, cardDetailsPass, umaDetailsPass } from "./encyclopediaFilters"
import { choiceTokens, knownPicks, matchesPick, pickTokens, type FilterToken, type Match } from "./listFilters"

export type PickerPool = "uma" | "support"

/** One uma or card in a picker, with what the filters read. A null is a fact its data doesn't have. */
export interface PickerEntry {
	id: number
	name: string
	cardType: string | null
	/** R / SR / SSR or her stars, 1 to 3. Blank reads as 3, as everywhere. */
	rarity: number | null
	apt: CatalogueUma["apt"] | null
	growth?: CatalogueUma["growth"]
	gold_types?: CatalogueSupportCard["gold_types"]
}

/** `recommended`: the guide's picks first, then the order the list arrived in. */
export type PickerSort = "recommended" | "name" | "release" | "effect" | `apt_${AptitudeKey}`

/** One pool's picks. An uma's ignore the card's fields and the other way round. */
export interface PickerPicks {
	types: TypeFilter[]
	rarities: RarityFilter[]
	effects: string[]
	effectMatch: Match
	golds: string[]
	stars: StarFilter[]
	aptitudes: AptitudeKey[]
	/** Each column's lowest grade, once moved off A. */
	mins: Partial<Record<AptitudeKey, string>>
	growth: GrowthStat[]
	growthMatch: Match
	years: string[]
	owned: OwnedFilter
	/** Null until one is chosen: the picker's own first order. */
	sort: PickerSort | null
	reversed: boolean
	/** Which effect "By effect" reads; "" is the first. */
	effect: string
}

export const NO_PICKS: PickerPicks = {
	types: [], rarities: [], effects: [], effectMatch: "all", golds: [],
	stars: [], aptitudes: [], mins: {}, growth: [], growthMatch: "all",
	years: [], owned: "all", sort: null, reversed: false, effect: "",
}

/** `picks` with every filter off. The order stays: it hides nothing. */
export function withoutFilters(picks: PickerPicks): PickerPicks {
	return { ...NO_PICKS, sort: picks.sort, reversed: picks.reversed, effect: picks.effect }
}

/** What the list can be filtered by: a pick it doesn't offer is ignored (utils/listFilters.ts knownPicks). */
export interface PickerOffer {
	effects: { value: string; label: string }[]
	golds: { value: string; label: string }[]
	growth: typeof GROWTH_OPTIONS
	years: { value: string; label: string }[]
}

/** Does an entry pass every filter of its pool? */
export function entryPasses(
	pool: PickerPool,
	entry: PickerEntry,
	picks: PickerPicks,
	{ offer, dates, effects, owned }: {
		offer: PickerOffer
		dates: Map<number, ReleaseDates>
		effects: CardEffectsData | null
		/** The player's Collection, when the picker filters by it. */
		owned: { has: (id: number) => boolean } | null
	},
): boolean {
	const years = knownPicks(offer.years, picks.years)
	if (owned && !ownedMatches(picks.owned, owned, entry.id)) return false
	if (pool === "support") {
		return matchesPick<string>(picks.types, entry.cardType ?? "")
			&& matchesPick<string>(picks.rarities, String(entry.rarity ?? 3))
			&& cardDetailsPass(entry, {
				effects: knownPicks(offer.effects, picks.effects), effectMatch: picks.effectMatch, golds: knownPicks(offer.golds, picks.golds), years,
			}, dates, effects)
	}
	return matchesPick<string>(picks.stars, String(entry.rarity ?? 3))
		&& umaDetailsPass({ id: entry.id, apt: entry.apt ?? NO_APT, growth: entry.growth }, {
			aptitudes: picks.aptitudes.map((key) => ({ key, min: picks.mins[key] ?? DEFAULT_GRADE })),
			growth: knownPicks(offer.growth, picks.growth), growthMatch: picks.growthMatch, years,
		}, dates)
}

const NO_APT = Object.fromEntries(APTITUDE_KEYS.map((key) => [key, null])) as Record<AptitudeKey, null>

/** The Sort menu: "Recommended" only when the open guide has picks, an effect or an aptitude only when there is one to read. */
export function pickerSorts(pool: PickerPool, { recommended, effects, aptitudes }: { recommended: boolean; effects: boolean; aptitudes: boolean }): { value: PickerSort; label: string; group?: string }[] {
	return [
		...(recommended ? [{ value: "recommended" as const, label: "Recommended" }] : []),
		{ value: "name", label: "Name" },
		{ value: "release", label: "Release date" },
		...(pool === "support"
			? (effects ? [{ value: "effect" as const, label: "By effect" }] : [])
			: (aptitudes ? APTITUDE_KEYS.map((key) => ({ value: `apt_${key}` as const, label: aptitudeLabel(key), group: "Aptitude" })) : [])),
	]
}

/** `entries` in the chosen order, as a new array. What a sort can't place stays last both ways round. */
export function sortEntries<T extends PickerEntry>(
	entries: readonly T[],
	{ sort, reversed, arrivesBy, recommended, dates, effects, effectType }: {
		sort: PickerSort
		reversed: boolean
		arrivesBy: "name" | "release"
		recommended: ReadonlySet<number>
		dates: Map<number, ReleaseDates>
		/** Null until they land: "By effect" keeps the order the list arrived in. */
		effects: CardEffectsData | null
		effectType: number | null
	},
): T[] {
	const arrived = [...entries]
	const aptitude = sortAptitude(sort as UmaSortOrder)
	if (aptitude) return sortByValue(arrived, (entry) => entry.apt?.[aptitude] ?? null, sortsHighFirst(sort, reversed))
	if (sort === "effect") {
		return effects && effectType !== null ? sortByEffect(arrived, effectType, () => 4, effects, reversed) : arrived
	}
	if ((sort === "name" || sort === "release") && sort !== arrivesBy) return sortList(arrived, sort, dates, reversed)
	if (reversed) arrived.reverse()
	// Array.sort is stable: the picks, then the rest, each in the order above.
	return sort === "recommended" ? arrived.sort((a, b) => Number(recommended.has(b.id)) - Number(recommended.has(a.id))) : arrived
}

/** The rows a picker always shows for an uma. Her other filters are behind the Filters button. */
export const QUICK_APTITUDES: readonly AptitudeGroupId[] = ["distance", "style"]

/** One aptitude row's columns. */
export function aptitudeColumns(group: AptitudeGroupId): AptitudeKey[] {
	return (APTITUDE_GROUPS.find((entry) => entry.id === group)?.keys ?? []).map((column) => column.value)
}

/** `picks.aptitudes` with one row's columns replaced. */
export function withAptitudes(aptitudes: readonly AptitudeKey[], group: AptitudeGroupId, picks: readonly AptitudeKey[]): AptitudeKey[] {
	const columns = aptitudeColumns(group)
	return [...aptitudes.filter((key) => !columns.includes(key)), ...picks]
}

/**
 * The active choices the always-visible line doesn't show: everything behind
 * the Filters button (`folded` counts those), and an uma's aptitudes, whose
 * lowest grade is set here. A lit type or rarity is in plain sight already.
 */
export function pickerTokens(
	pool: PickerPool,
	picks: PickerPicks,
	offer: PickerOffer,
	change: (next: Partial<PickerPicks>) => void,
	showsOwned: boolean,
): { tokens: FilterToken[]; folded: number } {
	const shared = [
		...pickTokens({ filter: "year", options: offer.years, picks: picks.years, onChange: (years) => change({ years }) }),
		...(showsOwned ? choiceTokens({ filter: "owned", options: OWNED_OPTIONS, value: picks.owned, none: "all", onChange: (owned) => change({ owned }) }) : []),
	]
	const tokens = pool === "support"
		? [
			...pickTokens({ filter: "effect", options: offer.effects, picks: picks.effects, onChange: (effects) => change({ effects }) }),
			...pickTokens({ filter: "gold", options: offer.golds, picks: picks.golds, onChange: (golds) => change({ golds }), word: (label) => `Gold: ${label}` }),
			...shared,
		]
		: [
			...aptitudeTokens({
				picksOf: (group) => picks.aptitudes.filter((key) => aptitudeColumns(group).includes(key)),
				onChange: (group, next) => change({ aptitudes: withAptitudes(picks.aptitudes, group, next) }),
				minOf: (key) => picks.mins[key] ?? DEFAULT_GRADE,
				onMin: (key, grade) => change({ mins: { ...picks.mins, [key]: grade } }),
			}),
			...pickTokens({ filter: "stars", options: STAR_OPTIONS, picks: picks.stars, onChange: (stars) => change({ stars }) }),
			...pickTokens({ filter: "growth", options: offer.growth, picks: picks.growth, onChange: (growth) => change({ growth }), word: (label) => `${label} growth` }),
			...shared,
		]
	return { tokens, folded: tokens.filter((token) => !QUICK_APTITUDES.some((group) => token.key.startsWith(`${group}:`))).length }
}
