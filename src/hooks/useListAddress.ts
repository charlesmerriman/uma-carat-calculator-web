/**
 * Keeps a list's address and its remembered filters the same, both ways
 * (utils/listAddress.ts has the rules):
 *
 *   - an address that names filters, arrived at by a link or by Back, becomes
 *     the tab's filters;
 *   - a filter changed on the page is written into the address, REPLACING the
 *     entry: Back leaves the list, it never steps through chips.
 *
 * Why the session stays the store and the address the copy: the Encyclopedia's
 * tabs and a page's breadcrumb link to the bare list, and a player coming back
 * by one of those still finds the filters (team board "Encyclopedia Filter
 * Memory", 2026-11-13).
 */

import { useDeferredValue, useEffect, useLayoutEffect, useRef } from "react"
import { useLocation, useNavigate } from "react-router-dom"
import { readRememberedFilter, setRememberedFilters, useRememberedSnapshot } from "./useRememberedFilter"
import { readListAddress, writeListAddress, type AddressFilter } from "../utils/listAddress"

/**
 * The query each list was last left with, by its first filter's key. Back to a
 * page whose address we wrote ourselves is not news: the session is at least as
 * fresh, and may be fresher (Where, set on another list since).
 */
const settled = new Map<string, string>()

/** Typing writes once it pauses: Safari refuses more than 100 address changes in ten seconds. */
const TYPING_PAUSE_MS = 400

/** `filters` must be a constant: one array per list, made at module level. The first is its search box, where it has one. */
export function useListAddress(filters: readonly AddressFilter[]): void {
	const { pathname, search, hash, state } = useLocation()
	const navigate = useNavigate()
	const list = filters[0].key
	// Deferred, as the page's grid is (CardListPage.tsx): the address is written
	// once the grid has caught up. A navigation in the middle made React throw away
	// a half-drawn grid and start again, twice the work on a slow phone.
	const snapshot = useDeferredValue(useRememberedSnapshot(filters.map((filter) => filter.key)))

	// Before paint, so a link's list never flashes unfiltered.
	useLayoutEffect(() => {
		const found = readListAddress(search, filters)
		const ours = settled.get(list) === search && filters.some((filter) => readRememberedFilter(filter.key) !== null)
		if (found && !ours) setRememberedFilters(found)
		settled.set(list, search)
	}, [list, search, filters])

	const lastQuery = useRef<string | null>(null)
	useEffect(() => {
		const write = () => {
			// Read now, not from the render: a link's filters may have landed since.
			const next = writeListAddress(search, filters, readRememberedFilter)
			if (next === search) return
			settled.set(list, next)
			void navigate({ pathname, search: next, hash }, { replace: true, state })
		}
		const query = readRememberedFilter(list) ?? ""
		// Only free text is typed; Compare's first filter is its cards, and each press is one change.
		const typing = filters[0].allow === undefined && lastQuery.current !== null && lastQuery.current !== query
		lastQuery.current = query
		if (!typing) {
			write()
			return
		}
		const timer = setTimeout(write, TYPING_PAUSE_MS)
		return () => clearTimeout(timer)
	}, [snapshot, list, filters, pathname, search, hash, state, navigate])
}
