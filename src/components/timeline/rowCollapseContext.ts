import { createContext, useContext } from "react"

/**
 * How a card folds itself back to its compact row. Null in the full view (and
 * wherever a card is drawn outside the Timeline), where CollapseRow then draws
 * nothing at all: the full view's markup is the same with or without the mode.
 *
 * A context and not a prop because every kind of card draws the control, a few
 * components down from the list, and none of them has any other use for it.
 */
export const RowCollapseContext = createContext<(() => void) | null>(null)

/** Is this a full card opened from its compact row? */
export const useIsOpenedRow = (): boolean => useContext(RowCollapseContext) !== null

/**
 * The parts of a full card that can reach its top right corner, where an
 * opened row keeps its arrow (CollapseRow). timeline.css, "Room for the arrow",
 * says what each one gives up.
 *
 *   strip        the campaign strip above the panel
 *   head         a banner's or a race's header (TimelineCardHeader)
 *   line         a marker's first line
 *   line-first   ...the left half of a pair, on top while the halves are stacked
 *   line-second  ...the right half, in the corner once they are side by side
 *   events       the strip of events with no banner above it
 */
export type ToggleRoom = "strip" | "head" | "line" | "line-first" | "line-second" | "events"

/** Marks such a part. Spread it on: nothing at all in the full view, attribute included. */
export function useToggleRoom(part: ToggleRoom): { "data-toggle-room"?: ToggleRoom } {
	return useIsOpenedRow() ? { "data-toggle-room": part } : {}
}
