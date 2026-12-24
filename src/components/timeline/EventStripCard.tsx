import { CollapseRow } from "./CollapseRow"
import { FOCUS_SCROLL_MARGIN } from "../../hooks/useFocusScroll"
import { LegendRaceEventRow } from "./LegendRaceEventRow"
import { StoryEventStrip } from "./StoryEventStrip"
import type { TimelineFocusProps, TimelineRow } from "./timelineShared"

/**
 * Events with no banner card above them: the filter has their banner's type
 * off and their own on. The same strip that hangs under a banner, on its own.
 * The gutter and `tl-anchor` are TimelineCard's, so it lines up with the cards
 * around it and lands clear of the control bar.
 */
export function EventStripCard({ row, focusRef }: { row: Extract<TimelineRow, { kind: "events" }> } & TimelineFocusProps) {
	return (
		<div ref={focusRef} className={`tl-anchor my-3 w-full px-2 ${FOCUS_SCROLL_MARGIN}`}>
			<CollapseRow className="mb-2 ml-auto" />
			<StoryEventStrip
				withoutBanner
				events={row.storyEvents}
				lead={row.legendRaceEvents.map((event) => (
					<LegendRaceEventRow key={`legend-${event.id}`} event={event} />
				))}
			/>
		</div>
	)
}
