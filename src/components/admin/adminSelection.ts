/**
 * The record the editor last clicked in Admin view: which resource and id,
 * and where it is on screen (so its editor card can open beside it). Set by
 * the admin layer, read by the window (and, from PR 5, the editor card).
 * A tiny external store: both readers live in the lazy admin chunk, but
 * outside one React subtree.
 */

import { useSyncExternalStore } from "react"

export interface AdminSelection {
	resource: string
	id: string
	/** The clicked element's box, in viewport pixels, at the moment of the click. */
	rect: { top: number; left: number; width: number; height: number }
}

let selection: AdminSelection | null = null
const listeners = new Set<() => void>()

export function selectAdminTarget(next: AdminSelection | null): void {
	selection = next
	listeners.forEach((listener) => listener())
}

function subscribe(listener: () => void): () => void {
	listeners.add(listener)
	return () => listeners.delete(listener)
}

const now = () => selection
const none = () => null

export function useAdminSelection(): AdminSelection | null {
	return useSyncExternalStore(subscribe, now, none)
}
