/**
 * Admin view's extra events on the Timeline (notes/carat-data-sheet-plan.md,
 * PR 8): the events players don't see, and the one switch each event has.
 *
 * A tiny store, so the Timeline stays free of admin code: the lazy admin
 * chunk (components/admin/AdminTimelineEvents.tsx) fetches the hidden events
 * and publishes them here with the save, and the Timeline only reads. For a
 * player, a build-time render and Admin view off, it holds nothing, so the
 * page and every geometry check are unchanged.
 */

import { useSyncExternalStore } from "react"
import type { StoryEvent } from "../types"

export interface AdminTimelineEvents {
	/** The events the Timeline does not show, placed under their banners. */
	hidden: StoryEvent[]
	/** Show (true) or hide (false) an event: an ordinary admin save, undone with Ctrl+Z. */
	setShown: (id: number, shown: boolean) => Promise<void>
	/** Open a new event's editor, filled in from this one (Start from this one). */
	startFrom: (id: number) => void
}

let current: AdminTimelineEvents | null = null
const listeners = new Set<() => void>()

function subscribe(listener: () => void): () => void {
	listeners.add(listener)
	return () => listeners.delete(listener)
}

const snapshot = () => current
const none = () => null

/** What Admin view adds to the Timeline, or null (always, for a player). */
export function useAdminTimelineEvents(): AdminTimelineEvents | null {
	return useSyncExternalStore(subscribe, snapshot, none)
}

/** Set by the admin chunk while Admin view is on; null clears it. */
export function publishAdminTimelineEvents(next: AdminTimelineEvents | null): void {
	current = next
	listeners.forEach((listener) => listener())
}
