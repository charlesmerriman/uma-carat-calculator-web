/**
 * Where Admin mode's "JP dates" joins the Timeline's cards.
 *
 * A tiny store holding ONE thing: the function that draws a line of JP dates,
 * or null. The lazy admin chunk (components/admin/AdminJpDates.tsx) puts it
 * here while Admin view and its switch are both on, and the cards draw
 * whatever is here (components/timeline/JpDates.tsx). So the drawing, its
 * words and its styles are never in a player's download, and for a player, a
 * build-time render and the switch off, the cards add no element at all.
 * The same arrangement as adminTimelineEvents.ts.
 */

import { useSyncExternalStore, type ReactNode } from "react"

/** A record with JP dates: a banner window, a Champions Meeting, a League of Heroes. */
export interface JpDated {
	jp_start_date: string | null
	jp_end_date: string | null
}

export interface JpDatesProps {
	/**
	 * Which spot is asking: beside a full card's dates, on one banner's own line
	 * inside it, or under a compact line's dates.
	 */
	place: "card" | "section" | "line"
	/** The records whose dates belong at that spot. */
	rows: readonly JpDated[]
	/** `section` only: every banner on the section's card. */
	card?: readonly JpDated[]
}

type DrawJpDates = (props: JpDatesProps) => ReactNode

let drawing: DrawJpDates | null = null
const listeners = new Set<() => void>()

function subscribe(listener: () => void): () => void {
	listeners.add(listener)
	return () => listeners.delete(listener)
}

const snapshot = () => drawing
const none = () => null

/** What draws a line of JP dates, or null (always, for a player). */
export function useJpDatesDrawing(): DrawJpDates | null {
	return useSyncExternalStore(subscribe, snapshot, none)
}

/** Set by the admin chunk while its switch is on; null clears it. */
export function publishJpDatesDrawing(next: DrawJpDates | null): void {
	drawing = next
	listeners.forEach((listener) => listener())
}
