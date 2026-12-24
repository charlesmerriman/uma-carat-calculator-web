/**
 * Which stored matches the Team Trials page's figures are over
 * (utils/teamTrialsWindow.ts), remembered ON THIS DEVICE: the choice itself
 * ("Last 2 weeks"), never a date, so it still means the last two weeks next
 * month. It is a way of looking at the figures, so it is part of no lineup
 * and no save.
 *
 * An external store (useSyncExternalStore), the pattern of trialsPickerStore.ts,
 * because /app is prerendered and a render that reads localStorage throws in
 * Node (frontend-ui.md). The server snapshot is every match, the default.
 */
import { useSyncExternalStore } from "react"
import { TRIALS_WINDOWS, type TrialsWindow } from "../utils/teamTrialsWindow"

const KEY = "uma-team-trials-window"

const listeners = new Set<() => void>()
// The read is cached so every render does not hit storage; undefined = not read yet.
let snapshot: TrialsWindow | undefined

function read(): TrialsWindow {
	try {
		const stored = localStorage.getItem(KEY)
		// Anything else (never chosen, hand-edited, an older value) is every match.
		return TRIALS_WINDOWS.find((choice) => choice.value === stored)?.value ?? "all"
	} catch {
		// Storage blocked: every match, and a choice lasts this page's life.
		return "all"
	}
}

function subscribe(listener: () => void): () => void {
	listeners.add(listener)
	return () => listeners.delete(listener)
}

/** The choice on this device; every match until one is made. */
export function useTrialsWindow(): TrialsWindow {
	return useSyncExternalStore(
		subscribe,
		() => (snapshot === undefined ? (snapshot = read()) : snapshot),
		() => "all"
	)
}

export function rememberTrialsWindow(window: TrialsWindow): void {
	snapshot = window
	try {
		localStorage.setItem(KEY, window)
	} catch {
		// Storage blocked: the choice lasts this page's life.
	}
	listeners.forEach((listener) => listener())
}

/** Tests only: forget the choice, the cached read and the stored one, so one test's never narrows the next test's figures. */
export function resetTrialsWindowForTests(): void {
	snapshot = undefined
	try {
		localStorage.removeItem(KEY)
	} catch {
		// No storage: nothing to forget.
	}
}
