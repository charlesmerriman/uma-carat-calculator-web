/**
 * The Lab's time machine (notes/data-lab-plan.md, PR 15): which past day the
 * Lab is showing, or null for now.
 *
 * With a day on, the Lab's reads ask the API for the data as it stood at the
 * END of that day in UTC, rebuilt from the change trail
 * (`?as_of=<day>`, services/labSnapshot.ts). Everything is read-only then:
 * the past answer's columns are marked not editable as they are read, and
 * `stageCells` (services/labChanges.ts) refuses outright, whatever calls it.
 * The server cannot tell an edit typed while looking at the past from any
 * other edit, so that refusal is this app's to make.
 *
 * Per tab and in memory only: a reload is back on now, and the Lab's page
 * clears it when it unmounts, so nothing outside the Lab is ever on a past day.
 */

import { useSyncExternalStore } from "react"

let day: string | null = null
const listeners = new Set<() => void>()

/** The day on screen as "YYYY-MM-DD", or null for now. */
export function currentLabDay(): string | null {
	return day
}

export function setLabDay(next: string | null): void {
	if (next === day) return
	day = next
	for (const listener of listeners) listener()
}

function subscribe(listener: () => void): () => void {
	listeners.add(listener)
	return () => listeners.delete(listener)
}

export function useLabDay(): string | null {
	return useSyncExternalStore(subscribe, currentLabDay, () => null)
}

/** Yesterday in UTC, "YYYY-MM-DD": the newest day that is over, so the newest that can be shown. */
export function newestLabDay(now: Date = new Date()): string {
	return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - 1)).toISOString().slice(0, 10)
}
