/**
 * "JP dates" on the Timeline: one switch, off by default and remembered on the
 * device. On, every banner, Champions Meeting and League of Heroes shows when
 * it ran on the JP server, for an editor matching a card to a JP article
 * (JpDatesLine.tsx draws it, AdminJpDates.tsx puts it on the page).
 *
 * An external store like the figures' (adminFigures.ts), in the admin's lazy
 * chunk: only an editor's browser ever reads the key.
 */

import { useSyncExternalStore } from "react"

const JP_DATES_KEY = "uma-planner-admin-jp-dates"

let snapshot: boolean | null = null
const listeners = new Set<() => void>()

function current(): boolean {
	if (snapshot === null) {
		try {
			snapshot = localStorage.getItem(JP_DATES_KEY) === "true"
		} catch {
			// Storage blocked: off, and the switch lasts only this page's life.
			snapshot = false
		}
	}
	return snapshot
}

function subscribe(listener: () => void): () => void {
	listeners.add(listener)
	return () => listeners.delete(listener)
}

/** Whether the JP dates are switched on on this device. */
export function useAdminJpDates(): boolean {
	return useSyncExternalStore(subscribe, current, () => false)
}

export function setAdminJpDates(on: boolean): void {
	try {
		if (on) localStorage.setItem(JP_DATES_KEY, "true")
		else localStorage.removeItem(JP_DATES_KEY)
	} catch {
		// Kept in memory only; see current().
	}
	snapshot = on
	listeners.forEach((listener) => listener())
}

/** Tests only: forget the cached answer so the next read is from storage. */
export function resetAdminJpDatesForTests(): void {
	snapshot = null
}
