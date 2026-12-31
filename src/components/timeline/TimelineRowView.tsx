import { memo, useCallback } from "react"
import { motion } from "framer-motion"
import type { DatedRelease } from "../../utils/dailyLegendRaces"
import type { BannerSupport, BannerUma, LegendRaceEvent, StoryEvent } from "../../types"
import { BannerWindowCard } from "./BannerWindowCard"
import { CompactBannerCard } from "./CompactBannerCard"
import { CompactEventsCard, CompactMarkerCard, CompactRaceCard } from "./CompactEventCards"
import { EventMarkerCard, EventMarkerPairCard } from "./EventMarkerCard"
import { EventStripCard } from "./EventStripCard"
import { RaceEventCard } from "./RaceEventCard"
import { RowCollapseContext } from "./rowCollapseContext"
import { TimelineMonthHeading } from "./TimelineCard"
import type { BannerWindowGroup, RunningPlace, TimelineFocusProps, TimelineRow } from "./timelineShared"

/**
 * One row of the Timeline: its month heading, then its card (or its compact
 * row).
 *
 * DRAWN AGAIN ONLY WHEN ONE OF ITS PROPS CHANGED (memo). The list holds a
 * hundred cards after some scrolling, and it draws on every press of a Stage
 * button and every ten cards loaded; before this each of those drew them all.
 *
 * So a new prop has to be the same value for as long as the row looks the
 * same: a plain value, a function from useCallback, or a list the Timeline
 * keeps (`useMemo`). A list or a function made in the Timeline's render puts
 * the old cost back, which timelineRedraws.test.tsx fails on. And whatever a
 * card reads from somewhere else needs its own way in: the calculator through
 * useTimelineCardData, the rest through hooks that redraw the card themselves
 * (favorites, Admin view, the hidden events, Legend Race marks).
 */
export const TimelineRowView = memo(function TimelineRowView({
	row,
	rowKey,
	today,
	compact,
	isOpen,
	month,
	place,
	stagger,
	marks,
	searchQuery,
	legendRacesForBanner,
	storyEventsForBanner,
	legendRaceEventsForBanner,
	focusedLegendEvent,
	onAddBanner,
	onRowOpen,
	focusRef,
	isFocused,
}: {
	row: TimelineRow
	/** timelineRowKey(row). */
	rowKey: string
	today: Date
	/** The compact view is on. */
	compact: boolean
	/** The row is its full card: always in the full view, and once opened in the compact one. */
	isOpen: boolean
	/** The month it opens, or null. */
	month: string | null
	/** Its place in the "Running now" block (timeline.css draws it), or null. */
	place: RunningPlace | null
	/** Its place in the batch it arrives with, for the entrance. */
	stagger: number
	/** Which of a window's banners are staged or in the plan (stageMarks). */
	marks: string
	/** What the search box holds, for a closed compact banner row; "" for every other row. */
	searchQuery: string
	legendRacesForBanner: ReadonlyMap<number, DatedRelease[]>
	storyEventsForBanner: ReadonlyMap<number, StoryEvent[]>
	legendRaceEventsForBanner: ReadonlyMap<number, LegendRaceEvent[]>
	/** The Legend Race event a deep link names, on the link's own row; null on every other. */
	focusedLegendEvent: number | null
	onAddBanner: (banner: BannerUma | BannerSupport, type: "Uma" | "Support", button: HTMLElement) => void
	/** Open or fold a row of the compact view. */
	onRowOpen: (rowKey: string, open: boolean) => void
	/**
	 * Nothing reads it. A race card asks the clock which payouts are behind, and
	 * this makes it ask again (the Timeline's `raceHour`). Null on every other row.
	 */
	hour: number | null
} & TimelineFocusProps) {
	const open = useCallback(() => onRowOpen(rowKey, true), [onRowOpen, rowKey])
	const fold = useCallback(() => onRowOpen(rowKey, false), [onRowOpen, rowKey])
	const focusProps: TimelineFocusProps = { focusRef, isFocused }

	// THE ENTRANCE. Each card rises in as it mounts, staggered within its batch
	// of ten (the page and the reveal chunk are both ten), so a page or a
	// freshly revealed chunk arrives top to bottom instead of all at once.
	// Mount-only: a card already on screen never replays it when a filter or
	// the search changes around it.
	//
	// The wrapper repeats the list's own column (flex-col, items-center, full
	// width), so every card lays out exactly as it did as a direct child.
	// The Animations setting stops it on None (services/motionStore.ts).
	//
	// The list is inside the /app loading gate, so the opacity-0 first frame
	// never reaches prerendered HTML.
	return (
		<motion.div
			// How measureAnchorRow (Timeline.tsx) finds this row again.
			data-row-key={rowKey}
			data-place={place ?? undefined}
			className={`flex w-full flex-col items-center${place ? " tl-running" : ""}`}
			initial={{ opacity: 0, y: 14 }}
			animate={{ opacity: 1, y: 0 }}
			transition={{ duration: 0.35, ease: "easeOut", delay: stagger * 0.04 }}
		>
			{place === "first" && <TimelineMonthHeading label="Running Now" />}
			{month !== null && <TimelineMonthHeading label={month} />}
			<RowCollapseContext value={compact ? fold : null}>{isOpen ? fullCard() : compactCard()}</RowCollapseContext>
		</motion.div>
	)

	function eventsOf<T>(byBanner: ReadonlyMap<number, T[]>, group: BannerWindowGroup): T[] {
		return group.banners.flatMap((banner) => byBanner.get(banner.id) ?? [])
	}

	// Champions Meetings and League of Heroes events share one card: they carry
	// the same data and are meant to look the same. Everything that isn't a
	// marker or a strip of events is a banner window, which may hold more than
	// one concurrent banner.
	//
	// A race event is a deep link target too since the PvP page's "View on
	// Timeline" link (?focus=cm-12), so it takes both focus props.
	function fullCard() {
		switch (row.kind) {
			case "race":
				return <RaceEventCard event={row.event} today={today} {...focusProps} />
			case "marker":
				return <EventMarkerCard marker={row.marker} {...focusProps} />
			case "marker_pair":
				return <EventMarkerPairCard scenario={row.scenario} anniversary={row.anniversary} {...focusProps} />
			case "events":
				return <EventStripCard row={row} {...focusProps} />
			case "banner_window":
				return (
					<BannerWindowCard
						group={row.group}
						today={today}
						marks={marks}
						onAddBanner={onAddBanner}
						legendRaces={eventsOf(legendRacesForBanner, row.group)}
						storyEvents={eventsOf(storyEventsForBanner, row.group)}
						legendRaceEvents={eventsOf(legendRaceEventsForBanner, row.group)}
						focusedLegendEvent={focusedLegendEvent}
						{...focusProps}
					/>
				)
		}
	}

	/** The compact view's row for it, until it is opened (CompactCard). */
	function compactCard() {
		switch (row.kind) {
			case "race":
				return <CompactRaceCard event={row.event} today={today} onOpen={open} {...focusProps} />
			case "marker":
				return <CompactMarkerCard markers={[row.marker]} onOpen={open} {...focusProps} />
			case "marker_pair":
				return <CompactMarkerCard markers={[row.anniversary, row.scenario]} onOpen={open} {...focusProps} />
			case "events":
				return <CompactEventsCard row={row} onOpen={open} {...focusProps} />
			case "banner_window":
				return (
					<CompactBannerCard
						group={row.group}
						today={today}
						marks={marks}
						onAddBanner={onAddBanner}
						legendRaces={eventsOf(legendRacesForBanner, row.group)}
						storyEvents={eventsOf(storyEventsForBanner, row.group)}
						legendRaceEvents={eventsOf(legendRaceEventsForBanner, row.group)}
						searchQuery={searchQuery}
						onOpen={open}
						{...focusProps}
					/>
				)
		}
	}
})
