/**
 * Which list the Team Trials picker last showed, "My veterans" or "Plan
 * ahead", remembered ON THIS DEVICE (a tester, 2026-12-17: the picker kept
 * forgetting the mode they were in). A per-device convenience, like the course
 * map's track view: never part of a lineup or a save.
 *
 * An external store (useSyncExternalStore), the pattern of courseShapeStore.ts,
 * because /app is prerendered and a render that reads localStorage throws in
 * Node (frontend-ui.md). The server snapshot is "nothing remembered" (null),
 * so the picker falls back to its own default; the picker only mounts after a
 * click anyway, so in practice the stored value is read on the first render.
 *
 * Null, not a default tab, is the "never chosen" value on purpose: the picker
 * decides its default itself (an empty Collection opens on Plan ahead), and a
 * store that answered "mine" for "never chosen" would hide that difference.
 */
import { useSyncExternalStore } from "react"

/** The picker's two lists: the player's veterans, or every uma to plan ahead with. */
export type PickerTab = "mine" | "plan"

const KEY = "uma-team-trials-picker-tab"

const listeners = new Set<() => void>()
// The read is cached so every render does not hit storage; undefined = not read yet.
let snapshot: PickerTab | null | undefined

function read(): PickerTab | null {
	try {
		const stored = localStorage.getItem(KEY)
		// Anything else (a hand-edited or older value) reads as "never chosen".
		return stored === "mine" || stored === "plan" ? stored : null
	} catch {
		// Storage blocked: nothing remembered, and a choice lasts this page's life.
		return null
	}
}

function subscribe(listener: () => void): () => void {
	listeners.add(listener)
	return () => listeners.delete(listener)
}

/** The list the player last picked from on this device, or null if they never switched. */
export function useRememberedPickerTab(): PickerTab | null {
	return useSyncExternalStore(
		subscribe,
		() => (snapshot === undefined ? (snapshot = read()) : snapshot),
		() => null
	)
}

export function rememberPickerTab(tab: PickerTab): void {
	snapshot = tab
	try {
		localStorage.setItem(KEY, tab)
	} catch {
		// Storage blocked: the choice lasts this page's life.
	}
	listeners.forEach((listener) => listener())
}

/** Tests only: forget the remembered tab, the cached read and the stored one, so one test's choice never opens the next test's picker. */
export function resetPickerTabForTests(): void {
	snapshot = undefined
	try {
		localStorage.removeItem(KEY)
	} catch {
		// No storage: nothing to forget.
	}
}
