/**
 * The Encyclopedia screen's header: its title, and Umas, Support cards and
 * Skills as tabs, pinned as a slim bar under the navbar while a list scrolls (team board "Encyclopedia sticky nav",
 * 2026-11-25). Names only, no counts (the owner dropped them the same day).
 *
 * The header is the shared ScreenHeader (components/ScreenHeader.tsx), as the
 * Calculator's, the Timeline's and Rankings' are: a screen brings a list and
 * this wrapper, never a copy of the markup. The three lists are open to
 * everyone, and the build-time render draws the same header.
 *
 * Under it go the settings every list shares, Where and Collection
 * (SharedFilters). Theirs is a strip of its own that scrolls away: the phone's
 * header is one bar of a fixed height that everything pinned below it counts
 * on. Collection joins once the player's own has loaded.
 *
 * The list's address is kept here too (useListAddress), and not in the page:
 * the page waits for its data, and until then a link's "JP only" would read
 * as All in the strip.
 *
 * On the three lists only, for now: a detail page has its own pinned jump bar
 * (encyclopedia.css, ".enc-jump"), which would need moving down under this one.
 */

import { BookOpen, BookUser, IdCard, Sparkles, type LucideIcon } from "lucide-react"
import { useLocation } from "react-router-dom"
import { ScreenHeader } from "../ScreenHeader"
import { useListAddress } from "../../hooks/useListAddress"
import { LIST_ADDRESSES } from "../../utils/encyclopediaFilters"
import {
	CARD_LIST_PATH, ENCYCLOPEDIA_TABS, SKILL_LIST_PATH, UMA_LIST_PATH, encyclopediaListOf, type EncyclopediaList,
} from "../../utils/encyclopediaRoutes"
import { SharedFilters } from "./SharedFilters"

const ICONS: Record<(typeof ENCYCLOPEDIA_TABS)[number]["to"], LucideIcon> = {
	[UMA_LIST_PATH]: BookUser,
	[CARD_LIST_PATH]: IdCard,
	[SKILL_LIST_PATH]: Sparkles,
}

export function EncyclopediaScreenTabs() {
	const list = encyclopediaListOf(useLocation().pathname)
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
					<ListAddress key={list} list={list} />
					<div className="enc-shared mx-auto w-[calc(100%-1rem)] max-w-6xl sm:w-[calc(100%-2rem)]">
						<SharedFilters list={list} />
					</div>
				</>
			)}
		</>
	)
}

/** Keeps `list`'s address and its remembered filters the same. Draws nothing. */
function ListAddress({ list }: { list: EncyclopediaList }) {
	useListAddress(LIST_ADDRESSES[list])
	return null
}
