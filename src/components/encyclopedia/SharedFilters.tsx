/**
 * Where and Collection as chips: the settings that hold on every list, so they
 * sit under the screen's header and not among one list's filters (the team,
 * 2026-12-24: a setting made on one list was on, and out of sight, on
 * another). They draw as two rows of whatever grid they are put in: the strip
 * under the header (EncyclopediaScreenTabs), and the filters dropped down from
 * the pinned bar, where that strip has scrolled away (listFilters.tsx).
 *
 * Skills can't be owned, so they get no Collection; only they have "Coming to
 * global", which an uma or card list reads, and shows, as JP only (`listWhere`).
 */

import { useCollectionFilter, useSharedWhere } from "../../hooks/useSharedFilters"
import { OWNED_OPTIONS, WHERE_OPTIONS, listWhere } from "../../utils/encyclopedia"
import type { EncyclopediaList } from "../../utils/encyclopediaRoutes"
import { WHERE_FILTERS } from "../../utils/skillSearch"
import { Chips } from "../filters/filterParts"

export function SharedFilters({ list }: { list: EncyclopediaList }) {
	const [where, setWhere] = useSharedWhere()
	if (list === "skills") return <Chips label="Where" options={WHERE_FILTERS} value={where} onChange={setWhere} />
	return (
		<>
			<Chips label="Where" options={WHERE_OPTIONS} value={listWhere(where)} onChange={setWhere} />
			<Collection />
		</>
	)
}

function Collection() {
	const { showOwned, ownedFilter, setOwnedFilter } = useCollectionFilter()
	if (!showOwned) return null
	return <Chips label="Collection" options={OWNED_OPTIONS} value={ownedFilter} onChange={setOwnedFilter} />
}
