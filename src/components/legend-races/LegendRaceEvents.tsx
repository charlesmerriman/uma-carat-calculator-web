import { useRef, useState, type RefObject } from "react"
import { Link, useSearchParams } from "react-router-dom"
import { ArrowUpRight } from "lucide-react"
import PredictedBadge from "../PredictedBadge"
import { LegendRacePicture } from "./LegendRacePicture"
import { useAdminTarget } from "../../hooks/useAdminTarget"
import { formatDate } from "../../utils/dateFormat"
import { FOCUS_SCROLL_MARGIN, useFocusScroll } from "../../hooks/useFocusScroll"
import { TIMELINE_FOCUS_HIGHLIGHT } from "../timeline/timelineShared"
import { LEGEND_RACES_EVENT_PARAM, parseReleaseFocus } from "../../utils/dailyLegendRaces"
import { timelineFocusHref } from "../../utils/timelineFocus"
import type { LegendRace, LegendRaceEvent } from "../../types/legendRaceEvent"

/**
 * The time-limited Legend Race events, at the top of the Legend Races page,
 * above everything about the daily batches (notes/carat-data-sheet-plan.md, PR 7; laid out as the plan's
 * canvas): one card per event, its two to four races side by side, so an event
 * is never split. Only events still running or ahead are shown, the next
 * SHOWN_AT_FIRST of them until the button opens the rest: the sheet dates
 * events years ahead, and forty cards would bury the daily batches below.
 * Once open, the same button folds the list back (Daptrius, 2026-12-08).
 */
const SHOWN_AT_FIRST = 3

export function LegendRaceEvents({ events, now }: { events: LegendRaceEvent[]; now: Date }) {
	// null until the reader clicks: the list then follows the click, else it
	// opens only when a Timeline link names an event past the first few.
	const [all, setAll] = useState<boolean | null>(null)
	const current = events.filter((event) => !event.end_date || new Date(event.end_date) >= now)
	// A link from the event's Timeline row names it (`?event=`): its card is
	// highlighted and scrolled to, and the list opens past the first few if
	// that is where it is, as a batch's link does below.
	const [searchParams] = useSearchParams()
	const focusId = parseReleaseFocus(searchParams.get(LEGEND_RACES_EVENT_PARAM))
	const focusIndex = focusId === null ? -1 : current.findIndex((event) => event.id === focusId)
	const focusRef = useRef<HTMLElement | null>(null)
	useFocusScroll(focusRef, focusIndex >= 0 ? focusId : null)
	if (current.length === 0) return null
	const open = all ?? focusIndex >= SHOWN_AT_FIRST
	const shown = open ? current : current.slice(0, SHOWN_AT_FIRST)
	const rest = current.length - SHOWN_AT_FIRST
	return (
		<section aria-labelledby="legend-races-events" className="flex flex-col gap-3">
			<h2 id="legend-races-events" className="text-base font-semibold text-gray-100">
				Limited-time Legend Race events
			</h2>
			{shown.map((event) => (
				<EventCard
					key={event.id}
					event={event}
					focusRef={event.id === focusId ? focusRef : undefined}
					isFocused={event.id === focusId}
				/>
			))}
			{rest > 0 && (
				<button
					type="button"
					aria-expanded={open}
					onClick={() => setAll(!open)}
					className="self-start rounded-lg border border-gray-600 px-3 py-1.5 text-sm font-semibold text-gray-200 transition hover:border-brand hover:text-brand"
				>
					{open ? "Show fewer" : `Show ${rest} more`}
				</button>
			)}
		</section>
	)
}

const count = (amount: number, one: string, many: string) =>
	`${amount.toLocaleString("en-US")} ${amount === 1 ? one : many}`

function rewardChips(race: Pick<LegendRace, "carat_amount" | "ssr_shard_amount" | "sr_shard_amount">): string[] {
	return [
		[race.carat_amount, "Carat", "Carats"],
		[race.ssr_shard_amount, "SSR Shard", "SSR Shards"],
		[race.sr_shard_amount, "SR Shard", "SR Shards"],
	]
		.filter(([amount]) => (amount as number) > 0)
		.map(([amount, one, many]) => count(amount as number, one as string, many as string))
}

function dateRange(start: string | null, end: string | null): string | null {
	if (!start) return null
	return end ? `${formatDate(start)} to ${formatDate(end)}` : formatDate(start)
}

function EventCard({ event, focusRef, isFocused = false }: {
	event: LegendRaceEvent
	focusRef?: RefObject<HTMLElement | null>
	isFocused?: boolean
}) {
	const adminTarget = useAdminTarget("storyevent", event.id)
	const dates = dateRange(event.start_date, event.end_date)
	const summary = [count(event.races.length, "race", "races"), ...rewardChips(event).slice(0, 1)].join(", ")
	const name = event.name || "Legend Race event"
	// The Timeline draws the event beneath the banner running at its start,
	// unless none was or an editor hid it there: then there is nowhere to go,
	// and the card is plain.
	const onTimeline = event.banner_timeline != null && event.on_timeline !== false
	return (
		<section
			{...adminTarget}
			ref={focusRef}
			aria-label={`Legend Race event: ${event.name}`}
			className={`card-panel p-3 sm:p-4 ${onTimeline ? "group relative transition hover:border-brand/60" : ""} ${FOCUS_SCROLL_MARGIN} ${isFocused ? TIMELINE_FOCUS_HIGHLIGHT : ""}`}
		>
			<div className="flex flex-wrap items-center gap-x-3 gap-y-1">
				<h3 className="text-lg font-bold text-gray-100">
					{onTimeline ? (
						// The WHOLE card is the link (the owner, 2026-12-02: a click on
						// the event goes to its place on the Timeline): the link's
						// ::after is stretched over the card, so there is one link, in
						// the heading, for a keyboard and a screen reader to find.
						<Link
							to={timelineFocusHref({ kind: "legend", id: event.id })}
							title="See it on the Timeline"
							className="outline-none transition group-hover:text-brand after:absolute after:inset-0 after:rounded-[inherit] focus-visible:after:outline-2 focus-visible:after:outline-offset-2 focus-visible:after:outline-brand"
						>
							{name}
						</Link>
					) : (
						name
					)}
				</h3>
				{dates && <span className="text-sm text-gray-400">{dates}</span>}
				<span className="rounded-full border border-legend-race/50 bg-legend-race/15 px-2.5 py-0.5 text-xs font-semibold text-legend-race">
					{summary}
				</span>
				{event.is_predicted && <PredictedBadge />}
				{/* Says where the click goes. Not a second link: the heading's covers the card. */}
				{onTimeline && (
					<span aria-hidden="true" className="ml-auto inline-flex items-center gap-1 text-sm text-brand">
						On the Timeline
						<ArrowUpRight className="h-3.5 w-3.5" />
					</span>
				)}
			</div>
			<div className="mt-3 flex flex-wrap gap-3">
				{event.races.map((race, index) => (
					<RaceCard key={race.id} race={race} number={index + 1} />
				))}
			</div>
		</section>
	)
}

function RaceCard({ race, number }: { race: LegendRace; number: number }) {
	const dates = dateRange(race.start_date, race.end_date)
	return (
		<div className="flex min-w-0 flex-[1_1_20rem] items-center gap-3.5 rounded-lg border border-gray-700 px-3 py-2.5">
			<LegendRacePicture race={race} />
			<div className="min-w-0">
				<div className="text-lg leading-tight font-bold text-gray-100">{race.name}</div>
				<div className="text-sm text-gray-400">
					Race {number}
					{dates ? `: ${dates}` : ""}
				</div>
				<div className="mt-2 flex flex-wrap gap-1.5">
					{rewardChips(race).map((chip) => (
						<span
							key={chip}
							data-size="xs"
							className="tl-pill border-gray-600 bg-gray-700 px-2.5 text-[13px] font-semibold whitespace-nowrap text-gray-100"
						>
							{chip}
						</span>
					))}
				</div>
			</div>
		</div>
	)
}
