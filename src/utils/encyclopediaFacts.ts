/**
 * What a tile on the Encyclopedia's Umas and Support cards lists says under its
 * name: what the list is sorted by, then its own value for each filter that is
 * picked ("Dirt B", "Speed +20%", "Race Bonus 10%"), so a filtered list says
 * how far past the filter each entry is without opening its page.
 *
 * Every function takes the picks the list OFFERS (`knownPicks`), the same
 * object the filtering reads. The facts run in the filter rows' own order,
 * whatever order they were picked in. A filter on what the list is already
 * sorted by adds nothing: the sort has said it. Stars, type and rarity are on
 * the tile already, and Where and Collection hold no value, so none is here.
 */

import type { AptitudeKey, CatalogueSupportCard, CatalogueUma, GrowthStat } from "../types/pvpTeam"
import type { CardEffectsData } from "../types/encyclopedia"
import {
	APTITUDE_KEYS, aptitudeFact, effectReading, sortAptitude, sortFact,
	type CardSortOrder, type EffectReading, type ReleaseDates, type UmaSortOrder,
} from "./encyclopedia"
import { GROWTH_OPTIONS, effectsGiven, goldMatches, type CardPicks, type UmaPicks } from "./encyclopediaFilters"

type EffectType = CardEffectsData["types"][number]

/**
 * One thing a tile says, on a line of its own; a `grade` ("Dirt B") is short
 * enough to share its line with the next one. An effect is drawn by `EffectFact`, which adds "+?" to a
 * value that may be higher.
 */
export type TileFact =
	| { key: string; text: string; grade?: boolean }
	| { key: string; type: EffectType; reading: EffectReading }

/** A line of words, or no line when there is nothing to say. */
function line(key: string, text: string | null): TileFact[] {
	return text ? [{ key, text }] : []
}

/** "Dirt B". */
function gradeLine(key: string, apt: CatalogueUma["apt"], aptitude: AptitudeKey): TileFact[] {
	return line(key, aptitudeFact(apt, aptitude)).map((fact) => ({ ...fact, grade: true }))
}

/** The date a picked year stands for, in the release sort's own form. The sort says it when it is the order. */
function yearFact(entry: { id: number }, years: readonly string[], sort: string, dates: Map<number, ReleaseDates>): TileFact[] {
	return years.length > 0 && sort !== "release" ? line("release", sortFact("release", entry, dates)) : []
}

/** "Speed +20%": a growth bonus, the figure as her page writes it. Null for a stat she has none in. */
export function growthFact(growth: CatalogueUma["growth"], stat: GrowthStat): string | null {
	const bonus = growth?.[stat]
	return bonus ? `${GROWTH_OPTIONS.find((option) => option.value === stat)?.label ?? stat} +${bonus}%` : null
}

/** An uma's lines: the sort's, then her grades, her growth and her date. */
export function umaFacts(
	uma: Pick<CatalogueUma, "id" | "game_id" | "apt" | "growth">,
	sort: UmaSortOrder,
	picks: UmaPicks,
	dates: Map<number, ReleaseDates>,
): TileFact[] {
	const sorted = sortAptitude(sort)
	const picked = new Set(picks.aptitudes.map((pick) => pick.key))
	return [
		...(sorted ? gradeLine("sort", uma.apt, sorted) : line("sort", sortFact(sort, uma, dates))),
		...APTITUDE_KEYS.filter((key) => picked.has(key) && key !== sorted).flatMap((key) => gradeLine(key, uma.apt, key)),
		// Matched by "any", she may lack one of the picked stats: `growthFact` leaves it out.
		...GROWTH_OPTIONS.filter((option) => picks.growth.includes(option.value))
			.flatMap(({ value }) => line(`growth-${value}`, growthFact(uma.growth, value))),
		...yearFact(uma, picks.years, sort, dates),
	]
}

/** What the card list knows beyond the card: its sort, and the effects once they land (null until then). */
export interface CardFactsContext {
	sort: CardSortOrder
	/** The effect the list is sorted by, or null for another sort. */
	sortedEffect: EffectType | null
	/** The limit break that sort reads this card at; null for a card it can't (not owned, by the player's own copies). */
	limitBreak: number | null
	effects: CardEffectsData | null
	/** The Gold skill chips, for their words. */
	golds: readonly { value: string; label: string }[]
	dates: Map<number, ReleaseDates>
}

/**
 * A card's lines: the sort's, then each picked effect it gives, its gold
 * skill's kind and its date. The Effect filter matches at max limit break, so
 * its values are max's. The sorted effect is left to the sort even when that
 * has nothing to say: under "My limit break" a max value among the player's
 * own would read as one of theirs.
 */
export function cardFacts(card: Pick<CatalogueSupportCard, "id" | "game_id" | "gold_types">, picks: CardPicks, context: CardFactsContext): TileFact[] {
	const { sort, sortedEffect, limitBreak, effects, golds, dates } = context
	const row = effects?.cards[String(card.id)]
	const effectLine = (type: EffectType, at: number): TileFact[] => {
		const reading = row ? effectReading(row, type.type, at) : null
		return reading ? [{ key: `effect-${type.type}`, type, reading }] : []
	}
	const given = new Set(picks.effects.length > 0 ? effectsGiven(row) : [])
	// One picked kind is every tile's, which its token says once; from two, which of them this card gives.
	const kinds = picks.golds.length > 1
		? golds.filter(({ value }) => picks.golds.includes(value) && goldMatches(card.gold_types, [value])).map(({ label }) => label)
		: []
	return [
		...(sortedEffect ? (limitBreak !== null ? effectLine(sortedEffect, limitBreak) : []) : line("sort", sortFact(sort, card, dates))),
		...(effects?.types ?? [])
			.filter(({ type }) => type !== sortedEffect?.type && picks.effects.includes(String(type)) && given.has(String(type)))
			.flatMap((type) => effectLine(type, 4)),
		...line("gold", kinds.length > 0 ? `Gold: ${kinds.join(", ")}` : null),
		...yearFact(card, picks.years, sort, dates),
	]
}
