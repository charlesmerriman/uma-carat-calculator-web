/**
 * The Selectors page's two pickers (SelectorTargetPicker, StepUpSelectionPicker):
 * their search, filters and sort over the cards a ticket or a step-up may take.
 *
 * IT ONLY NARROWS AND REORDERS WHAT IS DRAWN. What is eligible is
 * useEligibleCardCatalogue's alone; the caller keeps that full list, in its own
 * order, for the pick on the tile, the picks gone stale and a step-up's default
 * ten. Stars and rarity are fixed there (a selector gives a ★3 or an SSR), so
 * neither is a filter.
 *
 * /calculator-data has a card's type but no aptitudes, growth or gold skills:
 * those come from the PvP catalogue, joined by row id. Call this only while a
 * picker is open, since it loads that catalogue (about 100 KB, once a session).
 * If it doesn't load, the filters that need it aren't drawn.
 */

import { useMemo, useState } from "react"
import { useCalculatorDataSafe } from "../services/CalculatorContext"
import { nicknamesOf } from "../utils/characterNicknames"
import type { PickerEntry } from "../utils/pickerFilters"
import { nameMatches } from "../utils/searchText"
import type { CardPool, EligibleCard } from "./useEligibleCardCatalogue"
import { useOwned } from "./useOwned"
import { usePickerFilters } from "./usePickerFilters"
import { usePvpCatalogue } from "./usePvpCatalogue"

interface SelectorEntry extends PickerEntry {
	option: EligibleCard
}

export function useSelectorFilters(pool: CardPool, options: readonly EligibleCard[]) {
	const [search, setSearch] = useState("")
	const catalogue = usePvpCatalogue()
	const owned = useOwned()
	const nicknames = useCalculatorDataSafe()?.characterNicknames
	const entries = useMemo<SelectorEntry[]>(
		() => options.map((option) => {
			const uma = pool === "uma" && catalogue.status === "ready" ? catalogue.umasById.get(option.value) : undefined
			const card = pool === "support" && catalogue.status === "ready" ? catalogue.cardsById.get(option.value) : undefined
			return {
				id: option.value,
				name: option.label,
				cardType: option.frame?.card_type ?? card?.card_type ?? null,
				rarity: 3,
				apt: uma?.apt ?? null,
				growth: uma?.growth,
				gold_types: card?.gold_types,
				option,
			}
		}),
		[options, pool, catalogue]
	)
	const collection = pool === "uma" ? owned.umas : owned.cards
	const filters = usePickerFilters({
		pool,
		entries,
		loading: catalogue.status === "loading",
		arrivesBy: "release",
		owned: owned.signedIn && !owned.empty ? collection : null,
		fixedRarity: true,
	})
	const matching = filters.order(
		entries.filter((entry) => filters.passes(entry) && nameMatches(search, entry.name, ...nicknamesOf(entry.option.character, nicknames)))
	)
	const noun = pool === "uma" ? "umas" : "cards"
	return {
		search,
		setSearch,
		filters,
		matching,
		/** "89 eligible cards", or "12 of 89 eligible cards" once narrowed. */
		count: `${matching.length === options.length ? "" : `${matching.length} of `}${options.length} eligible ${noun}`,
	}
}
