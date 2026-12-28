/**
 * One veteran window's filters and sort: what is picked, what its veterans
 * offer, and the two functions the window runs its list through. Drawn by
 * components/filters/VeteranFilters.tsx; the rules are utils/veteranFilters.ts.
 * The uma and card pickers have their own (hooks/usePickerFilters.ts), whose
 * bar, folded panel and tokens these follow.
 */

import { useCallback, useId, useMemo, useState } from "react"
import { useVeteranSparks } from "../services/trainedUmaQueries"
import type { TrainedUma } from "../types/trainedUma"
import {
	NO_VETERAN_PICKS, askedSparks, knownVeteranPicks, parentsSparks, sortVeterans, veteranOffer, veteranPasses,
	type SparksHeld, type VeteranOrder, type VeteranPicks, type VeteranWindow,
} from "../utils/veteranFilters"

interface VeteranMemory {
	picks: VeteranPicks
	open: boolean
}

/** While nobody's sparks are in. One object, so what is worked out from it stays put. */
const NOBODYS: SparksHeld = new Map()

/** What each kind of window was left on, until the page reloads, as the site's other pickers keep theirs. */
const remembered = new Map<VeteranWindow, VeteranMemory>()

export function resetVeteranFiltersForTests() {
	remembered.clear()
}

export function useVeteranFilters({ window, veterans, first = NO_VETERAN_PICKS.sort, onChange }: {
	window: VeteranWindow
	/** Everybody the window offers, before the search. A stable array: the choices are read off it. */
	veterans: readonly TrainedUma[]
	/** The order this kind of window starts on. */
	first?: VeteranOrder
	/** The list or its order just changed: a window goes back to its first tiles. */
	onChange?: () => void
}) {
	const [memory, setMemory] = useState<VeteranMemory>(() => remembered.get(window) ?? { picks: { ...NO_VETERAN_PICKS, sort: first }, open: false })
	const { open } = memory
	const save = (next: VeteranMemory) => {
		setMemory(next)
		remembered.set(window, next)
	}

	// Asked for when the panel opens, or when a spark is still asked for from earlier. A guest has no veterans, so never.
	const sparks = useVeteranSparks(veterans.length > 0 && (open || memory.picks.needs.length > 0))
	const held = sparks.data ?? NOBODYS
	const sparksState = sparks.data ?? (sparks.isError ? "failed" : "loading")
	const offer = useMemo(() => veteranOffer(veterans, window, sparksState), [veterans, window, sparksState])
	const picks = useMemo(() => knownVeteranPicks(memory.picks, offer), [memory.picks, offer])
	const change = (next: Partial<VeteranPicks>) => {
		// Over what is remembered, so an icon only this window doesn't offer is still there in the next.
		save({ ...memory, picks: { ...memory.picks, ...next } })
		onChange?.()
	}

	const passes = useCallback((veteran: TrainedUma) => veteranPasses(veteran, picks, held), [picks, held])
	const { sort, reversed } = picks
	const order = useCallback(
		<T extends { veteran: TrainedUma; uma: { name: string } }>(rows: readonly T[], figure?: (row: T) => number | null) => sortVeterans(rows, sort, reversed, figure),
		[sort, reversed]
	)

	const { needs } = picks
	// Kept between renders, for a list that draws its tiles again only when what they say changes.
	const asked = useCallback((veteran: number) => (needs.length > 0 ? askedSparks(held, veteran, needs) : null), [held, needs])

	return {
		window, picks, change, offer, passes, order, open,
		/** A spark is asked for and who holds it isn't in yet: the list is empty until it is. */
		waiting: picks.needs.length > 0 && offer.sparks === "loading",
		/** The sparks asked for that this veteran's parents carry. */
		parentsSparks: (veteran: number) => parentsSparks(held, veteran, picks.needs),
		/** The sparks asked for that she and her parents carry, each where it was asked for. Null while none is. */
		asked,
		setOpen: (next: boolean) => save({ ...memory, open: next }),
		/** How many choices the folded panel holds. The Favorites switch is in plain sight, so it isn't one. */
		folded: picks.needs.length + picks.aptitudes.length + picks.favorites.filter((pick) => pick !== "any").length,
		/** Names the folded panel for its button. */
		panelId: useId(),
	}
}

export type VeteranFilters = ReturnType<typeof useVeteranFilters>
