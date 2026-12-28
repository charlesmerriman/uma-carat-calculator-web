/**
 * One veteran window's filters and sort: what is picked, what its veterans
 * offer, and the two functions the window runs its list through. Drawn by
 * components/filters/VeteranFilters.tsx; the rules are utils/veteranFilters.ts.
 * The uma and card pickers have their own (hooks/usePickerFilters.ts), whose
 * bar, folded panel and tokens these follow.
 */

import { useCallback, useId, useMemo, useState } from "react"
import type { TrainedUma } from "../types/trainedUma"
import {
	NO_VETERAN_PICKS, knownVeteranPicks, sortVeterans, veteranOffer, veteranPasses,
	type VeteranPicks, type VeteranWindow,
} from "../utils/veteranFilters"

interface VeteranMemory {
	picks: VeteranPicks
	open: boolean
}

/** What each kind of window was left on, until the page reloads, as the site's other pickers keep theirs. */
const remembered = new Map<VeteranWindow, VeteranMemory>()

export function resetVeteranFiltersForTests() {
	remembered.clear()
}

export function useVeteranFilters({ window, veterans, onChange }: {
	window: VeteranWindow
	/** Everybody the window offers, before the search. A stable array: the choices are read off it. */
	veterans: readonly TrainedUma[]
	/** The list or its order just changed: a window goes back to its first tiles. */
	onChange?: () => void
}) {
	const [memory, setMemory] = useState<VeteranMemory>(() => remembered.get(window) ?? { picks: NO_VETERAN_PICKS, open: false })
	const { open } = memory
	const save = (next: VeteranMemory) => {
		setMemory(next)
		remembered.set(window, next)
	}

	const offer = useMemo(() => veteranOffer(veterans), [veterans])
	const picks = useMemo(() => knownVeteranPicks(memory.picks, offer), [memory.picks, offer])
	const change = (next: Partial<VeteranPicks>) => {
		// Over what is remembered, so an icon only this window doesn't offer is still there in the next.
		save({ ...memory, picks: { ...memory.picks, ...next } })
		onChange?.()
	}

	const passes = useCallback((veteran: TrainedUma) => veteranPasses(veteran, picks), [picks])
	const { sort, reversed } = picks
	const order = useCallback(
		<T extends { veteran: TrainedUma; uma: { name: string } }>(rows: readonly T[]) => sortVeterans(rows, sort, reversed),
		[sort, reversed]
	)

	return {
		window, picks, change, offer, passes, order, open,
		setOpen: (next: boolean) => save({ ...memory, open: next }),
		/** How many choices the folded panel holds. The Favorites switch is in plain sight, so it isn't one. */
		folded: picks.aptitudes.length + picks.favorites.filter((pick) => pick !== "any").length,
		/** Names the folded panel for its button. */
		panelId: useId(),
	}
}

export type VeteranFilters = ReturnType<typeof useVeteranFilters>
