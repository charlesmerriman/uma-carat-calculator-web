/**
 * A picker's filters and sort: what is picked, what the list offers, and the
 * two functions a picker runs its list through. Drawn by
 * components/filters/PickerFilters.tsx; the rules are utils/pickerFilters.ts.
 *
 * Kept as each picker already kept its own: a new opening starts clean, and
 * the team builder hands back what it remembered (`initial`, `remember`) until
 * the page reloads. Never the Encyclopedia's stored filters: a list browsed
 * there would open a picker half empty.
 */

import { useCallback, useId, useMemo, useState } from "react"
import { useCardEffects } from "../services/encyclopediaQueries"
import type { CatalogueSupportCard } from "../types/pvpTeam"
import { aptitudeFact, effectReading, sortAptitude, sortFact, type EffectReading, type UmaSortOrder } from "../utils/encyclopedia"
import { GROWTH_OPTIONS, effectChoices, goldOptions, yearOptions } from "../utils/encyclopediaFilters"
import { releaseYear } from "../utils/encyclopediaGroups"
import {
	NO_PICKS, entryPasses, pickerSorts, pickerTokens, sortEntries, withoutFilters,
	type PickerEntry, type PickerOffer, type PickerPicks, type PickerPool, type PickerSort,
} from "../utils/pickerFilters"
import { useEntryDates } from "./useEntryDates"

/** Both pools' picks: a skill search switches between umas and cards in one opening, and each keeps its own. */
export interface PickerMemory {
	uma: PickerPicks
	support: PickerPicks
	open: boolean
}

export const FRESH_MEMORY: PickerMemory = { uma: NO_PICKS, support: NO_PICKS, open: false }

const NOBODY: ReadonlySet<number> = new Set()

export function usePickerFilters({ pool, entries, cards, loading = false, arrivesBy, recommended = NOBODY, owned = null, fixedRarity = false, initial = FRESH_MEMORY, remember }: {
	pool: PickerPool
	/** Everything the picker offers, before the search. A stable array: the choices are read off it. */
	entries: readonly PickerEntry[]
	/** The catalogue's cards, for the game's own release dates. A stable array; left out for umas. */
	cards?: readonly CatalogueSupportCard[]
	/** The catalogue behind the entries is still on its way: draw the aptitude rows now, not when it lands. */
	loading?: boolean
	/** The order `entries` come in: the sort that leaves them alone. The first order, unless there are picks to put first. */
	arrivesBy: "name" | "release"
	/** The open guide's picks. */
	recommended?: ReadonlySet<number>
	/** The Collection, to filter by it. */
	owned?: { has: (id: number) => boolean } | null
	/** Every uma or card here has the same stars or rarity, so there is nothing to choose. */
	fixedRarity?: boolean
	initial?: PickerMemory
	remember?: (memory: PickerMemory) => void
}) {
	const [memory, setMemory] = useState(initial)
	const picks = memory[pool]
	const { open } = memory
	const save = (next: PickerMemory) => {
		setMemory(next)
		remember?.(next)
	}
	const change = (next: Partial<PickerPicks>) => save({ ...memory, [pool]: { ...picks, ...next } })

	const dates = useEntryDates(pool, cards)
	// Fetched once the filters that offer them are open, or something reads them.
	const effects = useCardEffects(pool === "support" && (open || picks.effects.length > 0 || picks.sort === "effect"))
	const effectData = effects.data ?? null

	const offer = useMemo<PickerOffer>(() => ({
		effects: effectChoices(effectData),
		golds: pool === "support" ? goldOptions(entries) : [],
		growth: pool === "uma" && entries.some((entry) => entry.growth) ? GROWTH_OPTIONS : [],
		years: yearOptions(entries.map((entry) => releaseYear(dates.get(entry.id)))),
	}), [pool, entries, dates, effectData])

	const passes = useCallback(
		(entry: PickerEntry) => entryPasses(pool, entry, picks, { offer, dates, effects: effectData, owned }),
		[pool, picks, offer, dates, effectData, owned]
	)

	// False once it is known that no aptitude is coming: the rows and sorts would read nothing.
	const hasAptitudes = loading || entries.some((entry) => entry.apt !== null)
	const sorts = useMemo(
		() => pickerSorts(pool, { recommended: recommended.size > 0, effects: !effects.isError, aptitudes: hasAptitudes }),
		[pool, recommended, effects.isError, hasAptitudes]
	)
	const first: PickerSort = recommended.size > 0 ? "recommended" : arrivesBy
	// A remembered sort this opening doesn't have ("Recommended" with no guide) falls to the first order.
	const sort = sorts.some((option) => option.value === picks.sort) ? (picks.sort as PickerSort) : first
	const effectType = sort === "effect" ? effectData?.types.find((entry) => String(entry.type) === picks.effect) ?? effectData?.types[0] ?? null : null
	const { reversed } = picks
	const order = useCallback(
		<T extends PickerEntry>(list: readonly T[]) =>
			sortEntries(list, { sort, reversed, arrivesBy, recommended, dates, effects: effectData, effectType: effectType?.type ?? null }),
		[sort, reversed, arrivesBy, recommended, dates, effectData, effectType]
	)

	/** What a tile says of what the list is sorted by; null when that is its name, or the order it always had. */
	const fact = (entry: PickerEntry): { text: string } | { type: NonNullable<typeof effectType>; reading: EffectReading } | null => {
		const aptitude = sortAptitude(sort as UmaSortOrder)
		if (effectType && effectData) {
			const row = effectData.cards[String(entry.id)]
			const reading = row ? effectReading(row, effectType.type, 4) : null
			return reading && { type: effectType, reading }
		}
		const text = aptitude ? entry.apt && aptitudeFact(entry.apt, aptitude) : sort === arrivesBy ? null : sortFact(sort, entry, dates)
		return text ? { text } : null
	}

	const { tokens, folded } = pickerTokens(pool, picks, offer, change, owned !== null)
	const filtering = tokens.length > 0 || (pool === "support" && (picks.types.length > 0 || picks.rarities.length > 0))
	return {
		pool, picks, change, offer, passes, order, fact, sorts, sort, effectType, tokens, folded, filtering, open, fixedRarity,
		hasAptitudes,
		hasEffects: !effects.isError,
		showsOwned: owned !== null,
		setOpen: (next: boolean) => save({ ...memory, open: next }),
		clear: () => change(withoutFilters(picks)),
		/** Names the folded part for its button. */
		panelId: useId(),
	}
}

export type PickerFilters = ReturnType<typeof usePickerFilters>
