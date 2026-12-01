/**
 * Tiles picked on a page for "edit many" (notes/admin-mode-plan.md, PR 12):
 * Shift-click a target in Admin view to pick or unpick it; the admin window
 * then offers the same bar as the Library's ticked rows (form/BulkBar.tsx).
 * One kind of record at a time: picking another kind starts again.
 *
 * A tiny external store, like adminSelection.ts, so the click layer and the
 * window share it without a provider.
 */

import { useSyncExternalStore } from "react"

export interface AdminPicks {
	resource: string
	ids: number[]
}

const EMPTY: AdminPicks = { resource: "", ids: [] }
let picks: AdminPicks = EMPTY
const listeners = new Set<() => void>()

function set(next: AdminPicks): void {
	picks = next
	listeners.forEach((listener) => listener())
}

export function togglePick(resource: string, id: number): void {
	if (picks.resource !== resource) {
		set({ resource, ids: [id] })
		return
	}
	set({ resource, ids: picks.ids.includes(id) ? picks.ids.filter((item) => item !== id) : [...picks.ids, id] })
}

export function clearPicks(): void {
	if (picks.ids.length) set(EMPTY)
}

export function currentPicks(): AdminPicks {
	return picks
}

function subscribe(listener: () => void): () => void {
	listeners.add(listener)
	return () => listeners.delete(listener)
}

const now = () => picks
const none = () => EMPTY

export function useAdminPicks(): AdminPicks {
	return useSyncExternalStore(subscribe, now, none)
}

/** For the click layer: redraw the marks whenever the picks change. */
export function subscribePicks(listener: () => void): () => void {
	return subscribe(listener)
}
