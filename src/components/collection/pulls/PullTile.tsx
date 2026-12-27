/**
 * One banner on the Pulls tab, as a tile or as a full-width row (PullsViews.tsx).
 * Names, counts and pictures each keep one edge down the page in both.
 *
 * A banner that gave cards is a large box of what the player got. Any other
 * is a small one with the banner's own art: never dimmed, only smaller. Which
 * grid a box goes in is PullsTab's.
 *
 * The markup is the same in both views and pulls.css lays it out, so nothing
 * here may ask which one is on. `data-stretch` marks what moves in the switch
 * (stretch.ts).
 *
 * Open, the tile stays in its place, ringed, and its form is a panel of the
 * grid's full width under that line of tiles. That is what `contents` on the
 * <li> and `grid-flow-dense` on the list are for: the tile and the form are two
 * items of the grid, and the tiles after it fill the rest of its line. Every
 * tile is one column wide, so dense never puts two of them out of order.
 */

import { Fragment, type ReactNode } from "react"
import { formatDate } from "../../../utils/dateFormat"
import { totalPulls, type PullBanner, type PullCard } from "../../../utils/pullHistory"
import type { PullRecord } from "../../../types/pullRecord"
import { BannerTypeChip, BannerTypeIcon } from "../../carat-calculator/BannerTypeBadge"
import { ExtraCardsBadge } from "../../carat-calculator/ExtraCardsBadge"
import { FULL_SIZE_MAX, GotCards } from "./GotCards"
import { PullCardArt } from "./PullCardArt"

/** "2026/12/1 to 2026/12/25", or the half the game gives. */
function dateRange(row: PullBanner): string {
	if (row.startsAt && row.endsAt) return `${formatDate(row.startsAt)} to ${formatDate(row.endsAt)}`
	if (row.startsAt) return `From ${formatDate(row.startsAt)}`
	return row.endsAt ? `Until ${formatDate(row.endsAt)}` : ""
}

/** Up to FULL_SIZE_MAX pictures at full size, three to a line; more than that, five to a line in about the same width. The narrowest phones get fewer to a line, or the name has no room. */
function pictureGrid(count: number): string {
	if (count > FULL_SIZE_MAX) return "grid-cols-[repeat(5,2.625rem)] gap-x-1.5 gap-y-2 max-[23rem]:grid-cols-[repeat(3,2.625rem)]"
	if (count > 2) return "grid-cols-[repeat(3,4.25rem)] gap-x-2 gap-y-3 max-[23rem]:grid-cols-[repeat(2,4.25rem)]"
	return count === 2 ? "grid-cols-[repeat(2,4.25rem)] gap-x-2" : "grid-cols-[4.25rem]"
}

/** A row draws this many large, on one line of a computer's screen; more are smaller there (pulls.css). */
const ONE_LINE_MAX = 7

/**
 * The banner's rate-ups or, where it names none, what it is pulled with: the
 * game's ticket or carat icon, or its kind. A row has room to write that kind
 * out (`.pull-tile__kind`).
 */
function BannerArt({ row, large, cardsById }: { row: PullBanner; large: boolean; cardsById: ReadonlyMap<number, PullCard> }) {
	const featured = row.featured.flatMap((id) => cardsById.get(id) ?? [])
	if (featured.length > 0) {
		return (
			<span className="pull-tile__banner relative flex shrink-0 gap-1" data-stretch="picture" data-only={large ? "rows" : undefined}>
				{featured.slice(0, 2).map((card) => (
					<PullCardArt key={card.gameId} card={card} size={large ? "large" : "medium"} alt={card.name} />
				))}
				<ExtraCardsBadge hidden={featured.length - 2} />
			</span>
		)
	}
	const isUma = row.cardType === "uma"
	const label = isUma ? "Uma" : "Support"
	const icon = row.kind === "paid_once" ? "00043" : isUma ? "00041" : "00111"
	const ownIcon = row.kind === "ticket" || row.kind === "paid_once"
	// On a small box the icon and the written kind move apart, each on its own; a large one has both on its row alone.
	return (
		<span className="pull-tile__banner relative flex shrink-0 items-center gap-1.5" data-stretch={large ? "slide" : undefined} data-only={large ? "rows" : undefined}>
			<span className="sr-only">{label}</span>
			{ownIcon && <img src={`/item_icon_${icon}.png`} alt="" loading="lazy" decoding="async" className="pull-tile__icon h-11 w-11" data-stretch={large ? undefined : "picture"} />}
			{!ownIcon && !large && (
				<span className="flex h-11 w-11 items-center justify-center rounded-lg border border-edge bg-gray-900/60 text-gray-200" data-stretch="picture" data-only="tiles">
					<BannerTypeIcon type={label} className="h-5 w-5" />
				</span>
			)}
			<span className={large ? "" : "pull-tile__kind"} aria-hidden="true" data-stretch={large ? undefined : "slide"} data-only={large ? undefined : "rows"}>
				<BannerTypeChip type={label} />
			</span>
		</span>
	)
}

export function PullTile({ row, record, large, cardsById, open, edited, onToggle, children }: {
	row: PullBanner
	record: PullRecord | undefined
	/** Shows what the player got, else the banner alone. */
	large: boolean
	cardsById: ReadonlyMap<number, PullCard>
	open: boolean
	/** Its form holds changes that aren't saved. */
	edited: boolean
	onToggle: () => void
	/** The form, while it is open. */
	children: ReactNode
}) {
	const pulls = record && row.kind !== "selector" ? totalPulls(record) : null
	return (
		<li className="contents">
			<button
				type="button"
				id={`pull-${row.key}`}
				aria-expanded={open}
				onClick={onToggle}
				className={`pull-tile group ${large ? "pull-tile--large" : ""}`}
				data-stretch-item=""
			>
				<span
					className={`pull-tile__box rounded-xl border transition ${open ? "border-brand bg-[color-mix(in_srgb,var(--color-brand)_10%,var(--card-fill))] ring-1 ring-brand" : "border-edge bg-(--card-fill) group-hover:border-gray-500"}`}
					data-stretch="box"
				/>
				<span className="pull-tile__words flex flex-col" data-stretch="slide">
					<span className={`text-sm font-semibold leading-snug text-gray-100 ${large ? "line-clamp-5" : "line-clamp-3"}`}>{row.name}</span>
					{/* inline-block: a line too long breaks between two facts before it breaks inside one. */}
					<span className="text-xs text-gray-300">
						{[row.campaign, dateRange(row), record?.source === "file" && "umadump"].filter(Boolean).map((fact, at, facts) => (
							<Fragment key={at}>
								<span className="inline-block">
									{fact}
									{at < facts.length - 1 && " ·"}
								</span>{" "}
							</Fragment>
						))}
					</span>
					{edited && !open && <span className="text-xs font-semibold text-highlight">Not saved</span>}
				</span>
				{pulls !== null && (
					<span className="pull-tile__count flex items-baseline gap-1 text-xs text-gray-300" data-stretch="slide">
						<span className={`font-display font-bold leading-none tabular-nums text-gray-100 ${large ? "text-xl" : "text-base"}`}>{pulls.toLocaleString("en-US")}</span>
						{pulls === 1 ? "pull" : "pulls"}
					</span>
				)}
				{large && record && (
					<span className={`pull-tile__got grid content-start ${pictureGrid(record.cards.length)}`} data-many={record.cards.length > ONE_LINE_MAX || undefined}>
						<GotCards cards={record.cards} cardsById={cardsById} size="fill" />
					</span>
				)}
				<BannerArt row={row} large={large} cardsById={cardsById} />
			</button>
			{open && (
				<div role="group" aria-label={row.name} className="card-panel col-span-full min-w-0 border-brand" data-stretch-item="" data-stretch="slide">
					{children}
				</div>
			)}
		</li>
	)
}
