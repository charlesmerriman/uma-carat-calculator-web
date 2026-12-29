/**
 * One banner on the Pull plans tab (mocks 07-pull.png, 20-pull-light.png):
 * the date block, the kind badge, the name over its status, a planners bar
 * scaled to the list's leader, planners as a share of everyone planning
 * (never a count: owner, 2026-10-28), and the typical (median) figure with
 * the average beside it.
 *
 * A step-up's figures are ladder STEPS, never pulls (rules file step-up.md),
 * and the row says so in both places it shows one. A Stamp Banner's are pulls,
 * on a row of type step_up: the unit is what tells the three apart. Under 47.5rem of
 * container the date block, the bar and the typical column go; the dates
 * move into the sub line and a hairline under the name carries the bar.
 *
 * OPENED (step 4, mock 07-pull.png's first row): how planners spread what
 * they plan over five buckets, and the banners its planners also plan, each
 * a chip to that banner's Timeline card.
 *
 * FACES (the 2026-11-25 polish, notes/rankings-polish-plan.md, canvas shot
 * 15): the umas or cards on the banner, between the kind badge and the name.
 * THEY LINE UP (the owner: "those faces need to line up with each other"):
 * the badge has a FIXED column, never `auto`, so UMA and SUPPORT badges of
 * different widths can't push the faces to different places, and the faces
 * have a fixed column of their own, so the names line up too.
 */

import { useState, type ReactNode } from "react"
import { Link } from "react-router-dom"
import { ChevronDown } from "lucide-react"
import type { PlannedBannerRank, PlannedBannerType } from "../../types/pullPlanRankings"
import { formatDate } from "../../utils/dateFormat"
import { formatShare } from "../../utils/guideRankings"
import { spreadLabel } from "../../utils/pullPlanRankings"
import { timelineFocusHref } from "../../utils/timelineFocus"
import { Bar } from "./kit/Bar"
import { Detail, DetailBlock } from "./kit/Detail"
import { Movement, type MovementValue } from "./kit/Movement"
import { StatusPill, type Status } from "./kit/StatusPill"

const KINDS: Record<PlannedBannerRank["type"], { label: string; className: string }> = {
	uma: { label: "Uma", className: "banner-type-tile--uma" },
	support: { label: "Support", className: "banner-type-tile--support" },
	step_up: { label: "Step-up", className: "banner-type-tile--step-up" },
}

/** Running and ended as the server says; an upcoming banner on JP-schedule dates is "Predicted". */
function statusOf(row: PlannedBannerRank): Status {
	if (row.status === "upcoming" && row.predicted) return "predicted"
	return row.status
}

export function PullPlanRow({ row, fill, faces, timelineOf, movement }: {
	row: PlannedBannerRank
	/** Rank movement by planners over the week; only drawn in the planners order. */
	movement?: MovementValue
	/** share / the list's leader. */
	fill: number
	/** The umas or cards on the banner, framed (PullPlans facesOf); null for a step-up. */
	faces?: ReactNode
	/** A banner's Timeline card (its BannerTimeline id), for the "also planning" chips. */
	timelineOf: (type: PlannedBannerType, id: number) => number | null
}) {
	const [open, setOpen] = useState(false)
	const opens = Boolean(row.spread || row.also?.length)
	const kind = KINDS[row.type]
	const kindLabel = row.type !== "step_up" ? kind.label : row.unit === "scouts" ? "Scout" : row.unit === "pulls" ? "Stamp" : kind.label
	const figure = (value: number) => value.toLocaleString(undefined, { maximumFractionDigits: 1 })
	const dates = row.start_date ? `${formatDate(row.start_date)}${row.end_date ? ` to ${formatDate(row.end_date)}` : ""}` : "Not dated yet"
	const head = (
		<>
			<span className="hidden flex-col @min-[47.5rem]:flex">
				<b className="whitespace-nowrap font-display text-base font-bold tabular-nums text-gray-100">{row.start_date ? formatDate(row.start_date) : "Undated"}</b>
				{row.end_date && <span className="text-xs tabular-nums text-gray-400">to {formatDate(row.end_date)}</span>}
			</span>
			{/* Left in its fixed column, so whatever follows starts at one edge on every row. */}
			<span className={`${kind.className} self-center justify-self-start rounded-[5px] px-1.5 py-1 text-[9px] font-bold uppercase leading-none tracking-wider`}>
				{kindLabel}
			</span>
			<span className="hidden items-center gap-1 @min-[47.5rem]:flex">{faces}</span>
			<span className="flex min-w-0 flex-col gap-0.5">
				<span className="flex min-w-0 items-center gap-1.5">
					<span className="line-clamp-2 min-w-0 text-[15px] font-bold leading-tight text-balance text-gray-100" title={row.name}>{row.name}</span>
					<Movement value={movement} />
				</span>
				<span className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs tabular-nums text-gray-400">
					<StatusPill status={statusOf(row)} />
					<span className="@min-[47.5rem]:hidden">{dates} ·</span>
					{/* The typical column's figure, for the widths that hide that column. */}
					<span className="@min-[47.5rem]:hidden">
						typical {figure(row.median)} {row.unit}
					</span>
				</span>
				<Bar fill={fill} hairline className="mt-1 @min-[47.5rem]:hidden" />
			</span>
			<Bar fill={fill} className="hidden @min-[47.5rem]:block" />
			<span className="flex flex-col items-end whitespace-nowrap text-right text-xs tabular-nums text-gray-400">
				<b className="font-display text-[17px] font-bold text-gray-100">{formatShare(row.share)}</b>
				of planners
			</span>
			<span className="hidden flex-col items-end whitespace-nowrap text-right text-xs tabular-nums text-gray-400 @min-[47.5rem]:flex">
				<b className="font-display text-[17px] font-bold text-gray-100">
					{figure(row.median)}
					{row.unit === "pulls" ? "" : ` ${row.unit}`}
				</b>
				typical · avg {figure(row.average)}
			</span>
			{opens ? (
				<ChevronDown className={`h-3.5 w-3.5 text-gray-400 transition-transform ${open ? "rotate-180" : ""}`} aria-hidden="true" />
			) : (
				<span />
			)}
		</>
	)
	// Fixed columns for the dates (6.75rem), the kind badge (4.6rem) and the faces (6.4rem, two
	// umas or two cards): an `auto` badge column made the faces zigzag (owner, 2026-11-25). Every
	// row is its own grid, so an `auto` column would size to that row alone. The dates' room fits
	// "2026/12/26" in the widest theme's display face (Winning Live ran it into the badge at
	// 5.9rem). Under 47.5rem the dates and faces go; the badge keeps its column so names line up.
	// The two figure columns after the bar are fixed too (planners 5.75rem, typical 8.5rem), so
	// every bar ends on one edge (owner, 2026-11-25: "pull plan bars need to end on one edge
	// too"); `auto` sized them to "1%" or "typical · avg 168.9" row by row. The phone's planners
	// column is fixed for the same reason: the hairline under the name ends where it starts.
	const grid =
		"grid w-full grid-cols-[4.6rem_minmax(0,1fr)_5.75rem_14px] items-center gap-3 rounded-xl px-1.5 py-2.5 text-left @min-[47.5rem]:grid-cols-[6.75rem_4.6rem_6.4rem_minmax(0,1.5fr)_minmax(0,1fr)_5.75rem_8.5rem_14px]"
	if (!opens) return <div className={grid}>{head}</div>
	return (
		<div>
			<button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className={`${grid} transition hover:bg-gray-700`}>
				{head}
			</button>
			{open && (
				<div className="px-2 pb-4 pt-2 @min-[47.5rem]:pl-[7.55rem]">
					<Detail>
						{row.spread && (
							<DetailBlock heading={`The ${row.unit} people plan`}>
								<Spread spread={row.spread} unit={row.unit} />
							</DetailBlock>
						)}
						{row.also && row.also.length > 0 && (
							<DetailBlock heading="Its planners also plan">
								<span className="flex flex-wrap gap-1">
									{row.also.map((other) => {
										const timeline = timelineOf(other.type, other.id)
										const label = `${other.name} · ${formatShare(other.share)}`
										const chip = "rounded-full border border-brand/40 px-2.5 py-0.5 text-[13px] tabular-nums text-brand"
										return timeline ? (
											<Link key={`${other.type}-${other.id}`} to={timelineFocusHref({ kind: "banner", id: timeline })} className={`${chip} transition hover:bg-brand/15`}>
												{label}
											</Link>
										) : (
											<span key={`${other.type}-${other.id}`} className={chip}>
												{label}
											</span>
										)
									})}
								</span>
							</DetailBlock>
						)}
					</Detail>
				</div>
			)}
		</div>
	)
}

/**
 * One small bar per bucket, each its share of the planners with a sane figure
 * (the server's). How many buckets is the server's call (six since the
 * 2026-11 edges: rankings_figures.EDGES), so the columns follow the edges.
 */
function Spread({ spread, unit }: { spread: NonNullable<PlannedBannerRank["spread"]>; unit: PlannedBannerRank["unit"] }) {
	const top = Math.max(0, ...spread.shares)
	return (
		<ol
			className="grid items-end gap-1.5"
			style={{ gridTemplateColumns: `repeat(${spread.shares.length}, minmax(0, 1fr))` }}
			aria-label={`Planners by ${unit} planned`}
		>
			{spread.shares.map((share, index) => (
				<li key={index} className="flex min-w-0 flex-col items-center gap-0.5">
					<span className="flex h-8 w-full items-end" aria-hidden="true">
						<span className="block w-full rounded-t bg-brand" style={{ height: `${top ? Math.max(4, (share / top) * 100) : 4}%` }} />
					</span>
					<span className="truncate text-xs tabular-nums text-gray-400">{spreadLabel(spread.edges, index)}</span>
					<b className="font-display text-sm font-bold tabular-nums text-gray-100">{formatShare(share)}</b>
				</li>
			))}
		</ol>
	)
}
