import type { ReactNode } from "react"
import { BookOpen, Sparkles, Trophy } from "lucide-react"
import { Link } from "react-router-dom"
import { LegendRaceArt } from "../legend-races/LegendRacePicture"
import { useAdminTarget } from "../../hooks/useAdminTarget"
import { useRaceParticipation } from "../../hooks/useRaceParticipation"
import { availableCourseDetails } from "../../utils/courseDetails"
import { pvpEventHref, refForRaceEvent } from "../../utils/pvpEvent"
import { storyEventLabel, storyEventName, storyEventRewards } from "../../utils/storyEvents"
import type { LegendRaceEvent, RaceEvent, StoryEvent } from "../../types"
import { CompactArt, CompactCard, CompactLine, CompactWhen, LegendRaceMinis, StoryEventMinis } from "./CompactCard"
import { MarkerChip } from "./EventMarkerCard"
import type { TimelineFocusProps, TimelineMarker, TimelineRow } from "./timelineShared"

/**
 * The compact rows that hold no banner: a race event, a scenario or campaign,
 * and the events the filter left without their banner. The same columns as
 * CompactBannerCard, with the words in the space its two banners take.
 */

/** A row's name over a quieter line, the words every row here has. */
function Words({ name, line, chip }: { name: string; line?: string; chip?: ReactNode }) {
	return (
		<div className="tl-mini-words">
			<div className="flex flex-wrap items-center gap-x-1.5 gap-y-1">
				{chip}
				<h3 className="tl-title text-sm leading-tight font-semibold text-gray-100">{name}</h3>
			</div>
			{line && <p className="mt-0.5 text-[13px] leading-snug text-gray-300">{line}</p>}
		</div>
	)
}

/** A Champions Meeting or a League of Heroes: its course on one line, and its guide. */
export function CompactRaceCard({ event, today, onOpen, focusRef, isFocused }: {
	event: RaceEvent
	today: Date
	onOpen: () => void
} & TimelineFocusProps) {
	const adminTarget = useAdminTarget(event.event_type === "champions_meeting" ? "championsmeeting" : "leagueofheroes", event.id)
	const skipped = useRaceParticipation(event)?.participating === false
	return (
		<CompactCard focusRef={focusRef} isFocused={isFocused} adminTarget={adminTarget}>
			<CompactLine
				name={event.name}
				onOpen={onOpen}
				art={<CompactArt src={event.image} icon={Trophy} />}
				when={<CompactWhen start={event.start_date} end={event.end_date} isPredicted={event.is_predicted} today={today} jpRows={[event]} />}
			>
				<Words name={event.name} line={availableCourseDetails(event).map((detail) => detail.value).join(", ")} />
				<div className="tl-mini-aside">
					{skipped && (
						<span data-size="xs" className="tl-pill border-gray-600 font-semibold text-gray-200">Not taking part</span>
					)}
					{event.has_guide && (
						<Link
							to={pvpEventHref(refForRaceEvent(event))}
							data-size="xs"
							className="tl-pill inline-flex items-center gap-1 border-brand/50 bg-brand/10 font-semibold text-brand transition hover:bg-brand/20"
						>
							<BookOpen aria-hidden="true" className="h-3 w-3" />
							PvP guide
						</Link>
					)}
				</div>
			</CompactLine>
		</CompactCard>
	)
}

/** A scenario launch, a campaign, or the two that opened together, a line each. */
export function CompactMarkerCard({ markers, onOpen, focusRef, isFocused }: {
	/** One marker, or a pair with the campaign first, as the full card reads. */
	markers: TimelineMarker[]
	onOpen: () => void
} & TimelineFocusProps) {
	const tinted = markers.some((marker) => marker.kind === "scenario")
	return (
		<CompactCard focusRef={focusRef} isFocused={isFocused} panelClassName={tinted ? "border-brand/40" : ""}>
			{markers.map((marker, index) => (
				<MarkerLine key={marker.key} marker={marker} onOpen={index === 0 ? onOpen : undefined} />
			))}
		</CompactCard>
	)
}

function MarkerLine({ marker, onOpen }: { marker: TimelineMarker; onOpen?: () => void }) {
	const adminTarget = useAdminTarget(marker.kind === "scenario" ? "scenario" : "anniversaryevent", marker.sourceId)
	return (
		<CompactLine
			adminTarget={adminTarget}
			name={marker.name}
			onOpen={onOpen}
			art={<CompactArt src={marker.image} icon={Sparkles} whole={marker.kind === "scenario"} />}
			when={<CompactWhen start={marker.startDate} end={marker.endDate} isPredicted={marker.isPredicted} />}
		>
			<Words name={marker.name} chip={<MarkerChip kind={marker.kind} />} />
		</CompactLine>
	)
}

/** Events whose banner the filter took away: a line each, what each pays beside its name. */
export function CompactEventsCard({ row, onOpen, focusRef, isFocused }: {
	row: Extract<TimelineRow, { kind: "events" }>
	onOpen: () => void
} & TimelineFocusProps) {
	const first = row.legendRaceEvents.length > 0 ? "legend" : "story"
	return (
		<CompactCard focusRef={focusRef} isFocused={isFocused}>
			{row.legendRaceEvents.map((event, index) => (
				<LegendRaceLine key={`legend-${event.id}`} event={event} onOpen={first === "legend" && index === 0 ? onOpen : undefined} />
			))}
			{row.storyEvents.map((event, index) => (
				<StoryEventLine key={event.id} event={event} onOpen={first === "story" && index === 0 ? onOpen : undefined} />
			))}
		</CompactCard>
	)
}

function LegendRaceLine({ event, onOpen }: { event: LegendRaceEvent; onOpen?: () => void }) {
	const adminTarget = useAdminTarget("storyevent", event.id)
	const name = event.name || "Legend Race event"
	const pictured = event.races.find((race) => race.image)
	return (
		<CompactLine
			adminTarget={adminTarget}
			name={name}
			onOpen={onOpen}
			art={pictured ? (
				<span className="tl-mini-art"><LegendRaceArt race={pictured} className="w-full" /></span>
			) : (
				<CompactArt src={null} icon={Trophy} />
			)}
			when={<CompactWhen start={event.start_date ?? ""} end={event.end_date} isPredicted={event.is_predicted} />}
		>
			<Words name={name} line={[event.races.map((race) => race.name).join(", "), ...storyEventRewards(event)].join(". ")} />
			<div className="tl-mini-aside"><LegendRaceMinis event={event} /></div>
		</CompactLine>
	)
}

function StoryEventLine({ event, onOpen }: { event: StoryEvent; onOpen?: () => void }) {
	const adminTarget = useAdminTarget("storyevent", event.id)
	const name = storyEventName(event)
	const label = storyEventLabel(event)
	return (
		<CompactLine
			adminTarget={adminTarget}
			name={name}
			onOpen={onOpen}
			art={<CompactArt src={event.image} icon={Sparkles} whole />}
			when={<CompactWhen start={event.start_date ?? ""} end={event.end_date} isPredicted={event.is_predicted} />}
		>
			<Words
				name={name}
				chip={name !== label && (
					<span data-size="xs" className="tl-pill border-brand/50 font-semibold uppercase tracking-wide text-brand">{label}</span>
				)}
				line={storyEventRewards(event).join(", ")}
			/>
			<div className="tl-mini-aside"><StoryEventMinis event={event} /></div>
		</CompactLine>
	)
}
