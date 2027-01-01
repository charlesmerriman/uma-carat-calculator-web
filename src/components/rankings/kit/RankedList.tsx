/**
 * A ranked list in its panel (mock 03-guides.png, the main column): the top
 * `start` rows, then "Show all N" in the footer. Each item is drawn by the
 * caller, usually as a RankRow, so the panel owns only the cut and the
 * hairlines between rows. With a `title` it draws Panel's head (mock
 * 09-pvp.png); `footnote` sits at the footer's left (a legend), "Show all"
 * at its right, or for a free reader the supporter link (kit/limited.ts).
 * The panel is the Encyclopedia section's surface (Panel.tsx).
 */

import { useRef, useState, type ReactNode } from "react"
import { EmptyBox } from "../../EmptyBox"
import { PANEL, PanelHead } from "./Panel"
import { useRankingsLimited } from "./limited"
import { SupporterLink } from "./SupporterLink"
import type { MovementValue } from "./Movement"
import { useOvertake } from "./useOvertake"
import { GlidingList } from "../../../motion/library/GlidingList"

export function RankedList<T>({ label, title, hint, items, render, itemKey, empty, start = 10, footnote, after, moves, asked }: {
	/** The list's accessible name ("Overall", "Umas"); also the drawn title when `title` is true. */
	label: string
	title?: boolean
	hint?: ReactNode
	items: T[]
	render: (item: T, index: number) => ReactNode
	itemKey: (item: T) => string | number
	empty: string
	/** How many rows show before "Show all". */
	start?: number
	/** At the footer's left: a legend. */
	footnote?: ReactNode
	/**
	 * Unplaced rows drawn after the ranked ones (What wins' thin rows), each a
	 * keyed <li>. They share the top-`start` cut with `items`: collapsed, the
	 * list shows `start` rows in total, ranked first, so "Show the top 10"
	 * means ten rows on screen however many are thin.
	 */
	after?: ReactNode[]
	/** Each row's movement over the week, by its key: the list opens in the week's first order (useOvertake.ts). */
	moves?: ReadonlyMap<string | number, MovementValue>
	/** What the list on screen was asked for. Its rows slide to their places when that changes (GlidingList.tsx). */
	asked?: unknown
}) {
	// Opened whole for one list and not for the next one drawn in its place.
	const [allOf, setAllOf] = useState<string | null>(null)
	const all = allOf === label
	// A free reader's list was cut by the server at `start` (kit/limited.ts):
	// the supporter link takes "Show all"'s place, wherever the cut fell.
	const limited = useRankingsLimited()
	const extra = after ?? []
	const total = items.length + extra.length
	const shown = all ? items : items.slice(0, start)
	// Whatever room the ranked rows leave under the cut goes to the thin rows.
	const shownAfter = all ? extra : extra.slice(0, Math.max(0, start - shown.length))
	// The server sends at most `start` rows to a free reader, so a full list may go on.
	const more = limited ? total >= start : total > start
	const list = useRef<HTMLOListElement>(null)
	const overtakes = useOvertake(list, label, moves && items.slice(0, start).map((item) => moves.get(itemKey(item)) ?? 0))
	return (
		<section className={`${PANEL} gap-2`} aria-label={label}>
			{title && <PanelHead title={label} hint={hint} />}
			{total === 0 ? (
				<EmptyBox>{empty}</EmptyBox>
			) : (
				<GlidingList on={asked} list={list} of="rows" unless={overtakes}>
					<ol ref={list} className="flex flex-col divide-y divide-edge">
						{shown.map((item, index) => (
							<li key={itemKey(item)}>{render(item, index)}</li>
						))}
						{shownAfter}
					</ol>
				</GlidingList>
			)}
			{(footnote || more) && (
				<div className="flex flex-wrap items-center justify-between gap-2 px-1 pt-2 text-[13px]">
					{footnote ?? <span className="text-gray-400">{all ? `Showing all ${total}` : `Showing the top ${start}`}</span>}
					{more && limited && <SupporterLink className="ml-auto" />}
					{more && !limited && (
						<button type="button" onClick={() => setAllOf(all ? null : label)} className="ml-auto font-semibold text-brand transition hover:text-brand/75">
							{all ? `Show the top ${start}` : `Show all ${total}`}
						</button>
					)}
				</div>
			)}
		</section>
	)
}
