/**
 * The timeline card for a race event — a Champions Meeting or a League of Heroes
 * event.
 *
 * One component for both because the two models hold identical data (course
 * details) and are meant to present identically.
 * This started as the Champions Meeting branch inlined in Timeline.tsx; it was
 * lifted out rather than copied so the two can't drift into "almost the same
 * card" — the failure mode where a tweak lands on one and quietly misses the
 * other.
 *
 * Nothing here reads `event_type`. That tag exists to narrow the *union*, not to
 * branch on inside the card: if this component ever needs to know which type it
 * has, the two have stopped being the same card and should be split again.
 */

import { useAdminTarget } from "../../hooks/useAdminTarget"
import { BookOpen, Loader2, Trophy } from "lucide-react"
import { Link } from "react-router-dom"
import PredictedBadge from "../PredictedBadge"
import { DateTimeRange } from "./DateTimeRange"
import { JpDates } from "./JpDates"
import { BannerArtPlaceholder } from "./BannerArtPlaceholder"
import { getCountdownLabel, getCountdownState } from "./timelineShared"
import { CourseDetails } from "./CourseDetails"
import { RaceRewards } from "./RaceRewards"
import { CopyTimelineLink } from "./CopyTimelineLink"
import { availableCourseDetails, courseDetails } from "../../utils/courseDetails"
import { pvpEventHref, refForRaceEvent } from "../../utils/pvpEvent"
import { TimelineCard, TimelineCardHeader, TimelineCountdown } from "./TimelineCard"
import { useRaceParticipation } from "../../hooks/useRaceParticipation"
import { useRaceRewards } from "../../hooks/useRaceRewards"
import { ToggleSwitch } from "../ToggleSwitch"
import CourseDrawer from "../course/CourseDrawer"
import type { RefObject } from "react"
import type { RaceEvent } from "../../types"

/**
 * `focusRef` and `isFocused`, like the other cards. The ref goes to whichever
 * row the Timeline is anchored on (a search can leave a race event on top);
 * the ring marks the card a deep link named, which for a race event is the
 * PvP page's "View on Timeline" (?focus=cm-12 / loh-7).
 */
export function RaceEventCard({
	event,
	today,
	focusRef,
	isFocused = false,
}: {
	event: RaceEvent
	today: Date
	focusRef?: RefObject<HTMLDivElement | null>
	isFocused?: boolean
}) {
	const availableTrackDetails = availableCourseDetails(event)
	const hasPendingDetails = availableTrackDetails.length !== courseDetails(event).length
	const hasEventDetails = availableTrackDetails.length > 0
	const countdownLabel = getCountdownLabel(event.start_date, event.end_date, today)
	// Null when there's nothing to switch (see the hook), and the switch is
	// simply not drawn.
	const participation = useRaceParticipation(event)
	const skipped = participation?.participating === false
	// What the event pays at the player's finish; null with nothing to show
	// (see the hook), which is also when the switch above is missing.
	const rewards = useRaceRewards(event)
	const hasSidePanel = hasEventDetails || rewards !== null
	// The two hold the same data; the backend's tag says which table.
	const adminTarget = useAdminTarget(event.event_type === "champions_meeting" ? "championsmeeting" : "leagueofheroes", event.id)

	return (
		<TimelineCard focusRef={focusRef} isFocused={isFocused} adminTarget={adminTarget}>
			<TimelineCardHeader
				icon={Trophy}
				actions={
					<>
						{/* Only when a guide is PUBLISHED (has_guide). The href comes from
						    the shared helper, so this card still never reads event_type. */}
						{event.has_guide && (
							<Link
								to={pvpEventHref(refForRaceEvent(event))}
								data-size="md"
								className="tl-pill gap-1.5 border-brand/50 bg-brand/10 font-semibold text-brand transition hover:bg-brand/20"
							>
								<BookOpen className="h-4 w-4" />
								PvP guide
							</Link>
						)}
						{participation && (
							<div
								data-size="md"
								// Tighter than the other pills, to hug the switch inside it.
								className="tl-pill gap-2 border-gray-600 bg-gray-700 py-0.5 pl-3 pr-1 font-semibold text-gray-100"
								title="Turn this off if you won't play it. Its rewards then stay out of your projected income."
							>
								<span>Taking part</span>
								<ToggleSwitch
									checked={participation.participating}
									onChange={participation.setParticipating}
									ariaLabel={`Taking part in ${event.name}`}
								/>
							</div>
						)}
						{/* A race ref is already a TimelineFocus (cm-12 / loh-3). */}
						<CopyTimelineLink focus={refForRaceEvent(event)} name={event.name} />
						<TimelineCountdown
							label={countdownLabel}
							state={getCountdownState(event.start_date, event.end_date, today)}
						/>
					</>
				}
			>
				<div className="min-w-0">
					<div className="flex flex-wrap items-center gap-2">
						<h2 className="tl-title text-xl font-semibold text-gray-100 sm:text-2xl">{event.name}</h2>
						{event.is_predicted && <PredictedBadge />}
					</div>
					<p className="mt-0.5 text-sm text-gray-400">
						<DateTimeRange start={event.start_date} end={event.end_date} />
						<JpDates place="card" rows={[event]} />
					</p>
					{skipped && (
						<p className="mt-0.5 text-sm text-gray-400">
							You're skipping this one, so its rewards aren't counted in your income.
						</p>
					)}
				</div>
			</TimelineCardHeader>

			{hasPendingDetails && (
				<div className="mb-4 flex items-center gap-2 rounded-lg border border-brand/25 bg-brand/5 px-3 py-2 text-sm text-gray-300">
					<Loader2 className="h-4 w-4 shrink-0 text-brand" />
					<span>Some course details are coming soon.</span>
				</div>
			)}

			{/*
			 * The art track is `--timeline-art-width`, the same width the banner
			 * cards' art has (`.tl-race-row` in timeline.css). This used to be the
			 * banner row's 1.28fr weight against one gap instead of two, which
			 * came out 6px wider than the banners above and below it. The
			 * side panels (course details, your rewards) take the rest. With
			 * neither the art sits alone and centred, still at the shared width
			 * from xl up.
			 */}
			<div className={hasSidePanel ? "tl-race-row" : "tl-art-frame"}>
				<div className="min-w-0">
					{event.image ? (
						/* 16:9 declared so the box is reserved before the image
						   loads: `.tl-art` in timeline.css. */
						<img
							src={event.image}
							alt={event.name}
							loading="lazy"
							decoding="async"
							className="tl-art"
						/>
					) : (
						<BannerArtPlaceholder />
					)}
				</div>

				{hasSidePanel && (
					<div className="flex min-w-0 flex-col gap-4">
						<CourseDetails event={event} />
						{rewards && <RaceRewards rewards={rewards} />}
					</div>
				)}
			</div>

			{/* The course map's drawer (notes/course-map-plan.md, PR 5): only
			    for an event with a course, closed until opened. */}
			{event.course && <CourseDrawer course={event.course} guideHref={pvpEventHref(refForRaceEvent(event))} />}
		</TimelineCard>
	)
}
