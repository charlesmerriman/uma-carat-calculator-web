/**
 * Where and Collection, the two settings every Encyclopedia list shares
 * (utils/encyclopedia.ts, SHARED_WHERE_KEY). The control in the screen's
 * header (encyclopedia/SharedFilters.tsx) and the list under it both read them
 * here, so a list can't filter by a setting whose control isn't drawn.
 */

import { useRememberedFilter } from "./useRememberedFilter"
import { useOwned } from "./useOwned"
import {
	OWNED_OPTIONS, SHARED_OWNED_KEY, SHARED_WHERE_KEY, SHARED_WHERE_VALUES, values, type OwnedFilter, type SharedWhere,
} from "../utils/encyclopedia"

/** `[where, setWhere]` as it is stored; an uma or card list reads it through `listWhere`. */
export const useSharedWhere = () => useRememberedFilter<SharedWhere>(SHARED_WHERE_KEY, "all", SHARED_WHERE_VALUES)

/**
 * The Collection setting, with the Collection it reads. `showOwned` is false
 * for a guest and for a player with nothing in their Collection: no control and
 * no ticks then, and a remembered "Owned" reads as "all".
 */
export function useCollectionFilter() {
	const owned = useOwned()
	const [stored, setOwnedFilter] = useRememberedFilter<OwnedFilter>(SHARED_OWNED_KEY, "all", values(OWNED_OPTIONS))
	const showOwned = owned.signedIn && !owned.empty
	const ownedFilter: OwnedFilter = showOwned ? stored : "all"
	return { owned, showOwned, ownedFilter, setOwnedFilter }
}
