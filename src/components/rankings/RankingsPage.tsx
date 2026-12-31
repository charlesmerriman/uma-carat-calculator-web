/**
 * The Rankings page (/app/rankings, notes/rankings-page-plan.md): what the
 * guides recommend, what players plan to pull, what they build for PvP, and
 * how they play. One tab on screen at a time, `?view=`, in this order (owner,
 * 2026-12-02); the bare URL opens the first (sections.LANDING_SECTION):
 *
 *   pull-plans   the banners players plan to pull on (PullPlans)
 *   pvp          the teams players save, and what wins (PvpTab)
 *   players      favourite umas, ranks, income options, selectors (PlayersTab)
 *   guides       what the guides recommend, the source sheet's card table (GuideRankings)
 *
 * FOR EVERYONE, CUT FOR FREE READERS (owner, 2026-12-02, the team's board post
 * "Public Release for Rankings"; notes/rankings-public-plan.md): guests
 * included, everyone sees the page and its navbar item. Early access gets every
 * list whole; anyone else gets each list cut by the SERVER where "Show all"
 * sits, with "Become a supporter to see more" in its place (kit/limited.ts).
 * Prerendered and indexed like the other /app pages; the lists load in the
 * browser.
 */

import { useState } from "react"
import { useSearchParams } from "react-router-dom"
import { ListOrdered, Pin, PinOff } from "lucide-react"
import { pinRankings, useRankingsPin, type RankingsSection as Section } from "../../services/rankingsPinStore"
import { formatDate } from "../../utils/dateFormat"
import { formatTimeAgo } from "../../utils/relativeDate"
import { ScreenHeader } from "../ScreenHeader"
import { FloatingBackToTop } from "../BackToTop"
import { useBackToTop } from "../../hooks/useBackToTop"
import { RankingsSection } from "./RankingsSection"
import { OvertakeContext, useOvertakeCode } from "./kit/useOvertake"
import { RankingsUpdatedContext } from "./rankingsUpdated"
import { LANDING_SECTION, parseSection, useSectionBadges, useVisibleSections } from "./sections"

const VIEW_PARAM = "view"

/**
 * The column, and the colour variables the kit reads (`rk-vars`, rankings.css).
 */
const CONTAINER = "rk-vars mx-auto mb-3 mt-5 flex w-[calc(100%-1rem)] max-w-page-wide flex-col gap-[1.125rem] sm:w-[calc(100%-2rem)]"

export const RankingsPage = () => {
	const [searchParams, setSearchParams] = useSearchParams()
	const shown = useVisibleSections()
	const view = parseSection(searchParams.get(VIEW_PARAM), shown)
	const pin = useRankingsPin()
	const pinned = pin.section === view
	const badges = useSectionBadges(searchParams.get("event"))
	// The open tab's payload time (rankingsUpdated.ts), read against one clock reading.
	const [updated, setUpdated] = useState<string | null>(null)
	const [now] = useState(() => Date.now())
	const overtake = useOvertakeCode()
	// The floating arrow, as on the Encyclopedia (the team, 2026-11-13: the long tabs need one on a phone).
	const { topRef, isAwayFromTop, scrollToTop } = useBackToTop()
	const open = (next: Section) => {
		const params = new URLSearchParams(searchParams)
		// The PvP tab's event belongs to that tab.
		if (next !== "pvp") params.delete("event")
		if (next === LANDING_SECTION) params.delete(VIEW_PARAM)
		else params.set(VIEW_PARAM, next)
		setSearchParams(params)
	}

	return (
		<>
		{/* Outside the column, so the anchor adds no gap to its flex stack. */}
		<div ref={topRef} aria-hidden="true" />
		{/* On a phone it sits over the Filters button, which holds the same corner (kit/FilterSheet.tsx). */}
		<FloatingBackToTop onClick={scrollToTop} visible={isAwayFromTop} column="96rem" className="max-lg:bottom-[10rem]! max-lg:[.ad-free-member_&]:bottom-[calc(4.25rem+env(safe-area-inset-bottom))]!" />
		{/* The shared screen header (components/ScreenHeader.tsx): one pinned row of the
		    tabs on a phone; on a computer the masthead, then a slim pinned row once it
		    scrolls away. Outside the column: what pins has to be a child of the whole
		    page area to stick through it. */}
		<ScreenHeader
			kind="buttons"
			title="Rankings"
			icon={ListOrdered}
			label="Rankings"
			column="max-w-page-wide"
			tabs={shown.map((entry) => ({ id: entry.id, label: entry.label, icon: entry.icon, badge: badges[entry.id] }))}
			active={view}
			onSelect={open}
		/>
		<div className={CONTAINER}>
			<div className="-my-1.5 flex flex-wrap items-center justify-between gap-x-3.5 gap-y-2 sm:justify-end">
				{updated && (
					<time dateTime={updated} title={formatDate(updated)} className="text-[13px] text-gray-400">
						Updated {formatTimeAgo(updated, now)}
					</time>
				)}
				{/* Pins THIS tab beside the Calculator, Timeline and PvP; one at a time. A quiet
				    button: the page's answer, not its pin, is the strongest thing on it. */}
				<button
					type="button"
					aria-pressed={pinned}
					onClick={() => pinRankings(pinned ? null : view)}
					className="btn"
				>
					{pinned ? <PinOff aria-hidden="true" /> : <Pin aria-hidden="true" />}
					{pinned ? "Unpin" : "Pin to the side"}
				</button>
			</div>
			<div role="tabpanel" aria-label={shown.find((entry) => entry.id === view)?.label}>
				<RankingsUpdatedContext.Provider value={setUpdated}>
					<OvertakeContext.Provider value={overtake}>
						<RankingsSection section={view} />
					</OvertakeContext.Provider>
				</RankingsUpdatedContext.Provider>
			</div>
			{pin.section !== null && !pinned && (
				<p className="text-xs text-gray-400">
					{shown.find((entry) => entry.id === pin.section)?.label ?? "A tab"} is pinned to the side of the other pages.
				</p>
			)}
		</div>
		</>
	)
}
