import { Link } from "react-router-dom"
import { Trophy } from "lucide-react"
import PredictedBadge from "../PredictedBadge"
import { FramedUma } from "../FramedUma"
import { LegendRaceArt } from "../legend-races/LegendRacePicture"
import { MarkFlag } from "../legend-races/MarkFlag"
import { useAdminTarget } from "../../hooks/useAdminTarget"
import { FOCUS_SCROLL_MARGIN } from "../../hooks/useFocusScroll"
import { useLegendRaceMarks } from "../../hooks/useLegendRaceMarks"
import { useOshiIds } from "../../hooks/useOshiIds"
import { useAdminTimelineEvents, type AdminTimelineEvents } from "../../services/adminTimelineEvents"
import { AdminEventControls, EventRewards } from "./StoryEventStrip"
import { formatDate } from "../../utils/dateFormat"
import { umaHref } from "../../utils/encyclopediaRoutes"
import { CARD_LINK_TITLE, hoverCardProps } from "../../utils/hoverCards"
import { storyEventRewards } from "../../utils/storyEvents"
import type { LegendRace, LegendRaceEvent } from "../../types"
import type { TimelineFocusProps } from "./timelineShared"

/**
 * A limited-time Legend Race event beneath the banner running when it starts:
 * ONE section, all its races together, so an event is never split across
 * banners (the owner, 2026-12-01; the team, 2026-11-30).
 *
 * Inside it, ONE BAR PER RACE, each laid out as a story event's row is
 * (StoryEventStrip), because the two sit in the same strip and are read
 * together (the owner, 2026-12-02: "it needs to look like the other two
 * events with images"):
 *
 *   the race's picture   first, as a story event's is
 *   her name             the bar's heading, with what the race pays under it,
 *                        and a flag beside it if the player marked her
 *   her framed portrait  at the far end of the bar; a click opens her card
 *
 * The first version put the event's name in a column on the left and every
 * race on one line after it, with 56px pictures: the pictures were too small
 * to read and the row matched nothing around it.
 *
 * It is also where a link to the event lands (?focus=legend-624,
 * utils/timelineFocus.ts), so the section takes the card's two focus props
 * itself. It wears `tl-anchor` for the scroll margin
 * that clears the pinned control bar (timeline.css, section 6).
 */
export function LegendRaceEventRow({ event, focusRef, isFocused = false }: { event: LegendRaceEvent } & TimelineFocusProps) {
	const adminTarget = useAdminTarget("storyevent", event.id)
	// Admin view only: null for a player, so the row is unchanged for them.
	const admin = useAdminTimelineEvents()
	const oshiIds = useOshiIds()
	const { marked } = useLegendRaceMarks()
	const name = event.name || "Legend Race event"
	return (
		<section
			{...adminTarget}
			ref={focusRef}
			aria-label={`Legend Race event: ${name}`}
			// The highlight sits INSIDE the edge (a negative offset): the section
			// is flush against the strip's border and its neighbours, so a ring
			// outside it would lie over them.
			className={`tl-anchor last:rounded-b-xl ${FOCUS_SCROLL_MARGIN} ${
				isFocused ? "outline-2 -outline-offset-2 outline-brand" : ""
			}`}
		>
			<ol className="flex flex-col divide-y divide-gray-700/70">
				{event.races.map((race, index) => (
					<RaceBar
						key={race.id}
						event={event}
						eventName={name}
						race={race}
						number={index + 1}
						oshi={oshiIds.has(race.uma_id)}
						marked={marked.has(race.uma_id)}
						// Once per event, on its first bar.
						admin={index === 0 ? admin : null}
					/>
				))}
			</ol>
		</section>
	)
}

function RaceBar({ event, eventName, race, number, oshi, marked, admin }: {
	event: LegendRaceEvent
	eventName: string
	race: LegendRace
	/** Which race of the event this is, from 1. */
	number: number
	oshi: boolean
	marked: boolean
	admin: AdminTimelineEvents | null
}) {
	const dates = [
		race.start_date ? `Starts ${formatDate(race.start_date)}.` : null,
		race.end_date ? `Ends ${formatDate(race.end_date)}.` : null,
	].filter(Boolean)
	return (
		// On a phone the picture takes a line of its own, centred, as a story
		// event's does, and her portrait stays at the end of the words. From md
		// it is one line: picture, words, portrait.
		<li className="flex flex-wrap items-center gap-3 p-3 sm:px-4 md:flex-nowrap md:gap-5">
			{race.image && (
				<div className="flex w-full justify-center md:w-auto">
					<LegendRaceArt race={race} className="tl-legend-art" />
				</div>
			)}
			<div className="min-w-0 flex-1">
				<div className="flex flex-wrap items-center gap-x-2 gap-y-1">
					{/* `inline-flex`: an xs pill sets no display of its own, and an
					    icon inside an inline one drops onto a line above the words. */}
					<span
						data-size="xs"
						className="tl-pill inline-flex items-center gap-1 border-legend-race/50 font-semibold uppercase tracking-wide text-legend-race"
					>
						<Trophy aria-hidden="true" className="h-3 w-3 shrink-0" />
						Legend Race
					</span>
					{/* The event, said on each of its bars. Not a link: these bars are
					    the only place an event is drawn. */}
					<span className="min-w-0 text-sm font-semibold text-gray-300">{eventName}</span>
					{event.is_predicted && <PredictedBadge />}
					{admin && <AdminEventControls admin={admin} id={event.id} shown={event.on_timeline !== false} />}
				</div>
				<h4 className="mt-1 text-lg leading-snug font-semibold text-balance text-gray-100">
					{race.name}
					{marked && <span className="ml-2 inline-block align-middle"><MarkFlag count={1} showCount={false} /></span>}
				</h4>
				<p className="mt-0.5 text-sm text-gray-400">
					Race {number} of {event.races.length}.{dates.length > 0 && ` ${dates.join(" ")}`}
				</p>
				<EventRewards rewards={storyEventRewards(race)} />
			</div>
			<RaceUma race={race} oshi={oshi} />
		</li>
	)
}

/**
 * The uma to beat, at the far end of her race's bar: FramedUma from her
 * `portrait`, as every uma is drawn. A click opens her card (the site's shared
 * one, HoverCardLayer), whose "Open Encyclopedia" goes on to her page; a tap
 * on a phone opens it too (`tap`, the owner 2026-12-02), as a tap on the free
 * rewards in the story rows beside it does. From the keyboard the link goes
 * straight to her page. With no page to open (no game id) she is plain art
 * that still opens the card.
 */
function RaceUma({ race, oshi }: { race: LegendRace; oshi: boolean }) {
	const card = hoverCardProps("uma", race.uma_id, { tap: true })
	// Too narrow for both pictures on a phone: the race's own art stays and her
	// portrait goes (the owner, 2026-12-14). A race with no art keeps her.
	const size = `w-16 shrink-0 md:w-20 ${race.image ? "max-md:hidden" : ""}`
	if (race.game_id == null) {
		return <FramedUma src={race.portrait} layers={race.portrait_layers} oshi={oshi} alt={race.name} className={size} hover={card} />
	}
	return (
		<Link
			to={umaHref(race.game_id)}
			aria-label={race.name}
			title={CARD_LINK_TITLE}
			{...card}
			className={`${size} rounded-lg outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand`}
		>
			<FramedUma src={race.portrait} layers={race.portrait_layers} oshi={oshi} className="w-full" />
		</Link>
	)
}
