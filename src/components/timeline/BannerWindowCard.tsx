import { CalendarDays, Sparkles, Ticket } from "lucide-react"
import PredictedBadge from "../PredictedBadge"
import type { BannerKey } from "../../utils/bannerHelpers"
import { formatDate } from "../../utils/dateFormat"
import { DateTimeRange } from "./DateTimeRange"
import { JpDates } from "./JpDates"
import { AnniversaryEventStrip } from "./AnniversaryEventStrip"
import { LegendRaceNote } from "./LegendRaceNote"
import { StoryEventStrip } from "./StoryEventStrip"
import { RateUpRow } from "./RateUpRow"
import { PaidPictureShelf } from "../PaidPictureShelf"
import { useCalculatorDataSafe } from "../../services/CalculatorContext"
import { timelineNamedRateUps, timelineSupportTiles } from "../../utils/bannerHelpers"
import { CopyTimelineLink } from "./CopyTimelineLink"
import { BannerSection } from "./BannerSection"
import { TimelineCard, TimelineCardHeader, TimelineCountdown } from "./TimelineCard"
import type { DatedRelease } from "../../utils/dailyLegendRaces"
import type { LegendRaceEvent, StoryEvent } from "../../types"
import { LegendRaceEventRow } from "./LegendRaceEventRow"
import {
	buildWindowSections,
	featuredTitle,
	getCountdownLabel,
	getCountdownState,
	staggerNotes,
} from "./timelineShared"
import type { BannerWindowGroup, TimelineFocusProps } from "./timelineShared"
import type { BannerSupport, BannerUma, UserPlannedBanner } from "../../types"

/**
 * One timeline card: a date header, then one section per banner opening in that
 * window.
 *
 * Split out of Timeline.tsx when windows became groups. A card that renders N
 * banners instead of exactly one is too much JSX to keep inline in a component
 * that also owns paging, infinite scroll and search.
 *
 * See BannerWindowGroup for why concurrent banners are merged here rather than
 * in the database.
 *
 * The card is four files, one component each: this one (the header and the
 * list of sections), BannerSection (one banner: its chip, art and panels),
 * FeaturePanel (a panel of tiles and its Stage button) and FeaturedTile (one
 * uma or card). Which layout a section gets is `sectionLayout.ts`; what that
 * layout is, in widths and tracks, is `src/timeline.css`.
 */

type BannerWindowCardProps = {
	group: BannerWindowGroup
	today: Date
	plannedBannerKeys: Set<BannerKey>
	stagedBanners: UserPlannedBanner[]
	onAddBanner: (banner: BannerUma | BannerSupport, type: "Uma" | "Support") => void
	/** Daily legend race batches arriving with a banner in this window. */
	legendRaces?: DatedRelease[]
	/** Story events running with a banner in this window: the row beneath the card. */
	storyEvents?: StoryEvent[]
	/** Limited-time Legend Race events starting in this window, one row each. */
	legendRaceEvents?: LegendRaceEvent[]
	/**
	 * The Legend Race event a deep link names (?focus=legend-624), when this
	 * card is the link's row. The landing and the highlight then go to that
	 * event's bars beneath the card, not to the card: on a phone the card's top
	 * leaves them a screen or two below the fold.
	 */
	focusedLegendEvent?: number | null
} & TimelineFocusProps

export function BannerWindowCard({
	group,
	today,
	plannedBannerKeys,
	stagedBanners,
	onAddBanner,
	legendRaces = [],
	storyEvents = [],
	legendRaceEvents = [],
	focusedLegendEvent = null,
	focusRef,
	isFocused = false,
}: BannerWindowCardProps) {
	// Only when the event really is beneath this card: otherwise the card keeps
	// the landing, so a link can never scroll to nothing.
	const legendTarget = legendRaceEvents.some((event) => event.id === focusedLegendEvent) ? focusedLegendEvent : null
	const countdownLabel = getCountdownLabel(group.start_date, group.end_date, today)
	// A campaign strip sits flush above the card, so the card's own top corners
	// have to square off or the two render as separate boxes with a seam between.
	const attachedEvent = group.anniversary_event
	// A step-up attaches to the campaign PART it runs in, so at most one banner
	// in this group carries any — flattening is how the group reaches them
	// without BannerWindowGroup having to hoist a second field.
	const stepUps = group.banners.flatMap((banner) => banner.banner_step_ups ?? [])
	// The ones with their pictures from the game entered are drawn beneath the card,
	// from their full records (the group carries a summary of each). The campaign
	// strip then counts only the rest, so none is announced twice.
	const data = useCalculatorDataSafe()
	const pictured = (data?.stepUpBannerData ?? []).filter(
		(banner) => (banner.game_banners?.length ?? 0) > 0 && stepUps.some((stepUp) => stepUp.id === banner.id)
	)
	const unpictured = stepUps.filter((stepUp) => !pictured.some((banner) => banner.id === stepUp.id))
	const isGrouped = group.banners.length > 1
	// Usually one section per banner. The two halves of a staggered release
	// fuse into one — see buildWindowSections.
	const sections = buildWindowSections(group.banners)
	// Every section's names, both halves of a fused one included, so a
	// staggered release is titled by the pair.
	const title = featuredTitle(
		sections.flatMap((section) => section.umaWindow.banner_umas.flatMap((b) => b.umas.map((uma) => uma.name))),
		sections.flatMap((section) =>
			// What the card draws: the SSRs and any pictured SR, as the link preview names them.
			section.supportWindow.banner_supports.flatMap((b) => timelineSupportTiles(b).map((card) => card.name))
		)
	)

	// The support banners with SRs or Rs to list under the card, one row each.
	// A row names its banner only when the card holds more than one such row.
	const rateUpBanners = sections.flatMap((section) =>
		section.supportWindow.banner_supports.filter((banner) => timelineNamedRateUps(banner).length > 0)
	)
	const hasStrip = pictured.length > 0 || storyEvents.length > 0 || rateUpBanners.length > 0 || legendRaceEvents.length > 0

	// How each side of a staggered release differs from the window in the
	// header, e.g. "Support banner starts 2026/10/27". A side that matches the
	// header says nothing.
	//
	// These live in the HEADER, and nowhere inside a section, on purpose. A line
	// inside a feature panel makes the panel taller, the art row stretches to
	// match, and the banner art grows with it. The header is outside that row, so
	// nothing here can change the size of the art or the panels.
	//
	// Drawn as a QUIET tag beside the countdown: an amber icon and ordinary
	// text. Enough to say "the header's range is not the whole truth for this
	// side" without outshouting the countdown. A filled amber pill with a
	// warning triangle was tried and was too loud. The icon is the panel's own,
	// so the tag points at the side it is about. The amber is
	// the staging token, already tuned per theme (see --color-staging in
	// index.css), so it never blends into a gold brand.
	const notes = staggerNotes(sections, group)

	return (
		// A campaign strip sits flush above the panel and the story events flush
		// beneath it, so the panel's corners on that side square off, or the two
		// render as separate boxes with a seam between.
		<TimelineCard
			focusRef={legendTarget === null ? focusRef : undefined}
			isFocused={legendTarget === null && isFocused}
			panelClassName={`${attachedEvent ? "rounded-t-none" : ""} ${hasStrip ? "rounded-b-none" : ""}`}
			before={attachedEvent && <AnniversaryEventStrip event={attachedEvent} stepUps={unpictured} />}
			// Outside the panel, so the art row above can't grow.
			// The paid banners come first in the strip, then the rate-up rows, then the story events.
			after={
				hasStrip && (
					<StoryEventStrip
						events={storyEvents}
						lead={[
							...(pictured.length > 0 ? [<PaidPictureShelf key="paid" banners={pictured} />] : []),
							...rateUpBanners.map((banner) => (
								<RateUpRow key={banner.id} banner={banner} label={rateUpBanners.length > 1 ? banner.name : null} />
							)),
							...legendRaceEvents.map((event) => (
								<LegendRaceEventRow
									key={`legend-${event.id}`}
									event={event}
									focusRef={event.id === legendTarget ? focusRef : undefined}
									isFocused={event.id === legendTarget && isFocused}
								/>
							)),
						]}
					/>
				)
			}
		>
			<TimelineCardHeader
				icon={CalendarDays}
				actions={
					<>
						{legendRaces.map((release) => (
							<LegendRaceNote
								key={release.id}
								release={release}
								windowStartDate={group.start_date}
								now={today}
							/>
						))}
						{notes.map(({ text, side }) => {
							const NoteIcon = side === "uma" ? Sparkles : Ticket
							return (
							<div
								key={text}
								role="note"
								className="tag"
							>
								<NoteIcon aria-hidden="true" className="h-3 w-3 shrink-0 text-staging" />
								<span>{text}</span>
							</div>
							)
						})}
						{/* By the first banner: a window is found by ANY of its banners
						    (rowMatchesFocus), so any one of them names the card. */}
						<CopyTimelineLink
							focus={{ kind: "banner", id: group.banners[0].id }}
							name={title || `the banners from ${formatDate(group.start_date)}`}
						/>
						<TimelineCountdown
							label={countdownLabel}
							state={getCountdownState(group.start_date, group.end_date, today)}
						/>
					</>
				}
			>
				{title ? (
					// Names lead, dates follow (design polish item 20). The date
					// range stays one element with the same text, which is what
					// the Timeline tests find a card by.
					<div className="min-w-0">
						<h3 className="tl-title text-lg leading-snug font-semibold text-balance text-gray-100 sm:text-xl">{title}</h3>
						<div className="mt-0.5 flex flex-wrap items-center gap-2 text-sm text-gray-400">
							<span>
								<DateTimeRange start={group.start_date} end={group.end_date} />
							</span>
							<JpDates place="card" rows={group.banners} />
							{group.is_predicted && <PredictedBadge />}
						</div>
					</div>
				) : (
					<div className="tl-title min-w-0 text-xl font-semibold text-gray-100 sm:text-2xl">
						<div className="flex flex-wrap items-center gap-2">
							<span>
								<DateTimeRange start={group.start_date} end={group.end_date} />
							</span>
							<JpDates place="card" rows={group.banners} />
							{group.is_predicted && <PredictedBadge />}
						</div>
					</div>
				)}
			</TimelineCardHeader>

			{/* Sections are separated by a rule rather than nested panels: two
			    banners in one window are peers, and boxing each would add a
			    frame inside a frame. */}
			<div className="flex flex-col gap-4">
				{sections.map((section, index) => (
					<div
						key={section.primary.id}
						className={index > 0 ? "border-t border-gray-700/70 pt-4" : undefined}
					>
						<BannerSection
							section={section}
							cardBanners={group.banners}
							isGrouped={isGrouped}
							groupStartDate={group.start_date}
							groupEndDate={group.end_date}
							today={today}
							plannedBannerKeys={plannedBannerKeys}
							stagedBanners={stagedBanners}
							onAddBanner={onAddBanner}
						/>
					</div>
				))}
			</div>
		</TimelineCard>
	)
}
