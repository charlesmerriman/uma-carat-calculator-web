/**
 * The Encyclopedia screen's header: its title, and Umas, Support cards, Skills
 * and Compare as tabs, pinned as a slim bar under the navbar while a list scrolls (team board "Encyclopedia sticky nav",
 * 2026-11-25). Names only, no counts (the owner dropped them the same day).
 *
 * The header is the shared ScreenHeader (components/ScreenHeader.tsx), as the
 * Calculator's, the Timeline's and Rankings' are: a screen brings a list and
 * this wrapper, never a copy of the markup. The three lists and Compare are open
 * to everyone, and the build-time render draws the same header.
 *
 * Under it, on a list, go the settings every list shares, Where and Collection
 * (SharedFilters). Theirs is a strip of its own that scrolls away: the phone's
 * header is one bar of a fixed height that everything pinned below it counts
 * on. Collection joins once the player's own has loaded.
 *
 * The list's address is kept here too (useListAddress), and not in the page:
 * the page waits for its data, and until then a link's "JP only" would read
 * as All in the strip. Compare's cards are kept the same way.
 *
 * Not on a detail page, for now: it has its own pinned jump bar
 * (encyclopedia.css, ".enc-jump"), which would need moving down under this one.
 */

import { BookOpen, BookUser, Columns3, IdCard, Sparkles, type LucideIcon } from "lucide-react"
import { useLocation } from "react-router-dom"
import { ScreenHeader } from "../ScreenHeader"
import { useListAddress } from "../../hooks/useListAddress"
import { COMPARE_ADDRESS } from "../../utils/compareCards"
import { LIST_ADDRESSES } from "../../utils/encyclopediaFilters"
import type { AddressFilter } from "../../utils/listAddress"
import {
	CARD_LIST_PATH, COMPARE_PATH, ENCYCLOPEDIA_TABS, SKILL_LIST_PATH, UMA_LIST_PATH, encyclopediaListOf, isComparePath,
} from "../../utils/encyclopediaRoutes"
import { SharedFilters } from "./SharedFilters"

const ICONS: Record<(typeof ENCYCLOPEDIA_TABS)[number]["to"], LucideIcon> = {
	[UMA_LIST_PATH]: BookUser,
	[CARD_LIST_PATH]: IdCard,
	[SKILL_LIST_PATH]: Sparkles,
	[COMPARE_PATH]: Columns3,
}

export function EncyclopediaScreenTabs() {
	const { pathname } = useLocation()
	const list = encyclopediaListOf(pathname)
	return (
		<>
			<ScreenHeader
				kind="links"
				title="Encyclopedia"
				icon={BookOpen}
				label="Encyclopedia lists"
				// The lists' column (utils/encyclopedia.ts, PAGE_CONTAINER).
				column="max-w-6xl"
				tabs={ENCYCLOPEDIA_TABS.map((tab) => ({ ...tab, icon: ICONS[tab.to] }))}
			/>
			{list && (
				<>
					{/* Keyed: each list's search box starts its own typing pause. */}
					<ListAddress key={list} filters={LIST_ADDRESSES[list]} />
					<div className="enc-shared mx-auto w-[calc(100%-1rem)] max-w-6xl sm:w-[calc(100%-2rem)]">
						<SharedFilters list={list} />
					</div>
				</>
			)}
			{isComparePath(pathname) && <ListAddress key="compare" filters={COMPARE_ADDRESS} />}
		</>
	)
}

/** Keeps a list's address and what the tab remembers of it the same. Draws nothing. */
function ListAddress({ filters }: { filters: readonly AddressFilter[] }) {
	useListAddress(filters)
	return null
}
