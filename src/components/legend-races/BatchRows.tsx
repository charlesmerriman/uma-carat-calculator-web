import { memo, type RefObject } from "react"
import { Link } from "react-router-dom"
import { CalendarDays, Flag } from "lucide-react"
import { FOCUS_SCROLL_MARGIN } from "../../hooks/useFocusScroll"
import { useEncyclopediaHrefs } from "../../hooks/useEncyclopediaHrefs"
import { TIMELINE_FOCUS_HIGHLIGHT } from "../timeline/timelineShared"
import { timelineFocusHref } from "../../utils/timelineFocus"
import { hoverCardProps } from "../../utils/hoverCards"
import type { RaceBatch } from "../../utils/dailyLegendRaces"
import type { DailyLegendRaceUma } from "../../types"
import { MarkFlag } from "./MarkFlag"
import { markInPlace } from "./markInPlace"
import { BatchDate, Face, UmaName } from "./parts"
import { useMarkMotion, type BeforeMark } from "./useLegendMotion"

const RARITIES = [3, 2, 1] as const

/**
 * A batch's row: its name and date, then a column each for its 3, 2 and 1 star
 * umas. The widths are fixed, so the lines between the stars meet from row to
 * row. Below `lg` the stars stack, with the line across.
 *
 * The shared picture is the wide one at any screen size, so it can't use the
 * page's classes, which follow the screen.
 */
const LAYOUT = {
	page: {
		row: "lg:grid-cols-[9.5rem_minmax(0,1fr)_14.25rem_10.5rem]",
		head: "flex-wrap items-center lg:flex-col lg:items-stretch lg:pr-1 lg:pb-1",
		aside: "ml-auto lg:ml-0",
		stars: "lg:border-l-2 lg:border-gray-500",
		noStars: "max-lg:hidden",
		starsBelow: "max-lg:border-t-2 max-lg:border-gray-500",
		list: "grid grid-cols-[repeat(auto-fill,minmax(4.25rem,1fr))] justify-items-center lg:flex lg:flex-wrap lg:content-start",
	},
	picture: {
		row: "grid-cols-[9.5rem_minmax(0,1fr)_14.25rem_10.5rem]",
		head: "flex-col items-stretch pr-1 pb-1",
		aside: "",
		stars: "border-l-2 border-gray-500",
		noStars: "",
		starsBelow: "",
		list: "flex flex-wrap content-start",
	},
}

/**
 * One uma: her picture with her name under it.
 *
 * HER PICTURE MARKS HER, HER NAME IS THE LINK. The button lies over the whole
 * picture and the flag in its corner, which is always drawn, so a phone shows it
 * can be tapped. It is the link's sibling and never inside it: a button in a
 * link is two things under one finger. With no `onMark` (an API without marks)
 * the picture is a link too, as it is on every other page.
 */
const Tile = memo(function Tile({ uma, oshiIds, isMarked, onMark, beforeMark, picture }: {
	uma: DailyLegendRaceUma
	oshiIds: ReadonlySet<number>
	isMarked: boolean
	onMark: ((umaId: number) => void) | null
	beforeMark: BeforeMark
	picture: boolean
}) {
	const href = useEncyclopediaHrefs().uma(uma.id)
	const card = hoverCardProps("uma", uma.id)
	const face = <Face uma={uma} oshiIds={oshiIds} className="w-13" hover={picture || onMark || href ? undefined : card} />
	return (
		// Marked, she gets a tint and an outline, neither of which takes room, so nothing moves.
		<li
			title={uma.name}
			className={`relative flex w-17 flex-col items-center gap-[9px] rounded-lg px-0.5 pt-2.5 pb-1 ${isMarked ? "bg-legend-race/12 outline-1 -outline-offset-1 outline-legend-race/60" : ""}`}
		>
			{picture ? face : onMark ? (
				<span className="relative">
					{face}
					<button
						type="button"
						aria-pressed={isMarked}
						aria-label={`Mark ${uma.name}`}
						onClick={(event) => markInPlace(event.currentTarget, () => onMark(uma.id), (button) => beforeMark(button, uma.id))}
						className="group/mark absolute -top-1 -right-2 bottom-0 left-0 z-[1] cursor-pointer rounded-lg outline-none focus-visible:outline-2 focus-visible:outline-brand"
					>
						<span
							className={`absolute top-0 right-0 grid h-5 w-5 place-items-center rounded-md border bg-gray-900 ${
								isMarked ? "border-legend-race/60 text-legend-race" : "border-gray-600 text-gray-400 group-hover/mark:text-legend-race"
							}`}
						>
							<Flag className={`h-3 w-3 ${isMarked ? "fill-current" : ""}`} aria-hidden="true" />
						</span>
					</button>
				</span>
			) : href ? (
				// Her name below is the same link, and the one a keyboard and a screen reader get.
				<Link to={href} {...card} tabIndex={-1} aria-hidden="true">{face}</Link>
			) : face}
			<UmaName uma={uma} oshi={oshiIds.has(uma.id)} look="tile" plain={picture} />
		</li>
	)
})

/** Every batch in one panel, a row each. A batch with no date has a dashed edge. */
export function BatchRows({ batches, marked, onMark, oshiIds, now, focusId = null, focusRef, picture = false }: {
	batches: RaceBatch[]
	marked: ReadonlySet<number>
	onMark: ((umaId: number) => void) | null
	oshiIds: ReadonlySet<number>
	now: Date
	/** The batch a link named: outlined, and scrolled to through `focusRef`. */
	focusId?: number | null
	focusRef?: RefObject<HTMLElement | null>
	/** Drawn into the shared picture: no flags to press and nothing to follow. */
	picture?: boolean
}) {
	const layout = LAYOUT[picture ? "picture" : "page"]
	const beforeMark = useMarkMotion()
	return (
		<div className="card-panel overflow-hidden">
			{batches.map(({ release, start, state, umas }) => {
				const isFocused = release.id === focusId
				const present = RARITIES.filter((rarity) => umas.some((uma) => uma.rarity === rarity))
				return (
					<section
						key={release.id}
						ref={isFocused ? focusRef : undefined}
						aria-label={release.name}
						className={`grid border-t border-edge first:border-t-0 ${start === null ? "border-dashed" : ""} ${layout.row} ${FOCUS_SCROLL_MARGIN} ${isFocused ? `${TIMELINE_FOCUS_HIGHLIGHT} -outline-offset-2` : ""}`}
					>
						<div className={`flex gap-x-2 px-3 pt-2.5 ${layout.head}`}>
							<h3 className="card-heading text-[0.9375rem]! whitespace-nowrap">{release.name}</h3>
							<BatchDate batch={{ release, start, state, umas }} now={now} />
							<span className={`flex items-center gap-1 ${layout.aside}`}>
								{!picture && release.banner_timeline !== null && (
									<Link
										to={timelineFocusHref({ kind: "banner", id: release.banner_timeline })}
										title="On the Timeline"
										aria-label="On the Timeline"
										className="grid h-6 w-6 shrink-0 place-items-center rounded text-gray-400 outline-none hover:text-brand focus-visible:outline-2 focus-visible:outline-brand"
									>
										<CalendarDays className="h-4 w-4" aria-hidden="true" />
									</Link>
								)}
								<MarkFlag size="xs" count={umas.filter((uma) => marked.has(uma.id)).length} />
							</span>
						</div>
						{RARITIES.map((rarity) => (
							<div
								key={rarity}
								className={`flex min-w-0 gap-0.5 pb-1 pl-1.5 ${layout.stars} ${present.includes(rarity) ? "" : layout.noStars} ${present.indexOf(rarity) > 0 ? layout.starsBelow : ""}`}
							>
								{present.includes(rarity) && (
									<>
										<span className="flex w-3.5 shrink-0 flex-col items-center pt-4 text-[0.8125rem] leading-[1.15] text-brand">
											{Array.from({ length: rarity }, (_, star) => <span key={star} aria-hidden="true">★</span>)}
											<span className="sr-only">{rarity} star</span>
										</span>
										<ul className={`min-w-0 flex-1 ${layout.list}`}>
											{umas.filter((uma) => uma.rarity === rarity).map((uma) => (
												<Tile key={uma.id} uma={uma} oshiIds={oshiIds} isMarked={marked.has(uma.id)} onMark={onMark} beforeMark={beforeMark} picture={picture} />
											))}
										</ul>
									</>
								)}
							</div>
						))}
					</section>
				)
			})}
		</div>
	)
}
