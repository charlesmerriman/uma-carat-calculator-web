/**
 * What changed in the site's guide, and when: one closed row under the band
 * that opens into a dated list, newest first.
 *
 * The API sends one entry per editing sitting, each with its time, and an
 * evening easily holds two sittings. A reader thinks in days, so entries of
 * one day (the READER's day, which only the browser knows) sit under one date,
 * with no times. A change undone in a later sitting shows as two lines on
 * purpose: both happened.
 *
 * An API that doesn't send the field and a guide with no entries both draw
 * nothing, and so does a player's own guide, which keeps no changelog.
 */

import { useState } from "react"
import { ChevronDown } from "lucide-react"
import { InlineNote } from "./PvpTiles"
import { useIsCommunityGuide } from "./communityGuideContext"
import { SECTION } from "./guideStyles"
import { formatDate } from "../../utils/dateFormat"
import type { PvpGuide, PvpGuideChangelogEntry } from "../../types/pvpGuide"

/** The most dates the list goes back. */
const MAX_DATES = 10

/**
 * The entries as dates, keeping the API's order (newest first). Grouped by the
 * very string the heading prints, so "the same day" can't disagree with the
 * date on screen.
 */
function changelogDates(entries: PvpGuideChangelogEntry[]): Array<{ date: string; lines: string[] }> {
	const byDate = new Map<string, string[]>()
	for (const entry of entries) {
		const date = formatDate(entry.changed_at)
		byDate.set(date, [...(byDate.get(date) ?? []), ...entry.lines])
	}
	// Cut after the grouping: ten DATES, however many sittings they took.
	return [...byDate].slice(0, MAX_DATES).map(([date, lines]) => ({ date, lines }))
}

export function GuideChangelog({ guide }: { guide: PvpGuide }) {
	const [open, setOpen] = useState(false)
	const community = useIsCommunityGuide()
	if (community || !guide.changelog?.length) return null
	const dates = changelogDates(guide.changelog)
	return (
		<section className={SECTION} aria-labelledby="pvp-guide-changelog">
			{/* The heading covers the box's padding, so the whole closed row is the
			    button and a thumb can't miss it. */}
			<h3 id="pvp-guide-changelog" className="-m-3 text-sm font-semibold text-gray-100">
				<button
					type="button"
					aria-expanded={open}
					onClick={() => setOpen(!open)}
					className="flex w-full items-center gap-1.5 p-3 text-left transition hover:text-brand"
				>
					<ChevronDown className={`h-4 w-4 shrink-0 transition-transform ${open ? "" : "-rotate-90"}`} aria-hidden="true" />
					<span>
						What changed{" "}
						{/* Open, the same date heads the list right under it. */}
						{!open && <span className="font-normal text-gray-400">· {dates[0].date}</span>}
					</span>
				</button>
			</h3>
			{open && (
				<div className="mt-3 flex flex-col gap-3 text-sm text-gray-300">
					{dates.map(({ date, lines }) => (
						// The date over its lines on a phone, beside them from sm, on the
						// first line's baseline (an uma's face makes that line taller).
						<div key={date} className="border-t border-gray-700/70 pt-3 sm:grid sm:grid-cols-[6rem_minmax(0,1fr)] sm:items-baseline">
							<h4 className="font-semibold tabular-nums text-gray-100">{date}</h4>
							<ul className="mt-1.5 list-disc space-y-1.5 pl-5 marker:text-gray-500 sm:mt-0">
								{lines.map((line, index) => (
									<li key={index}>
										<InlineNote text={line} umaNames />
									</li>
								))}
							</ul>
						</div>
					))}
				</div>
			)}
		</section>
	)
}
