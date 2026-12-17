/**
 * Which past runners the player pinned on each Team Trials race page, kept
 * ON THIS DEVICE (owner, 2026-12-17: "the 'ran it before' pins stay on the
 * device for now"; notes/team-trials-plan-2.md, PR 4). A pin puts a veteran
 * who ran the race before beside its active runners, to compare her figures.
 *
 * A pin is the game's own id for the veteran (`import_key`), the same key her
 * figures are stored under (utils/teamTrialsStats.ts), so a re-import that
 * brings her back as a new Collection row keeps the pin. Pins are kept per
 * race: pinning her on the Mile page says nothing about the Long page.
 *
 * No owner is stored with the pins: a key is one player's own veteran, so
 * another account on the same device has no figures under it and its page
 * simply shows nothing pinned. The page filters the pins against the figures
 * it has at render time and never prunes storage itself, so a pin survives
 * the moment before the matches load.
 *
 * An external store (useSyncExternalStore), the pattern of trialsPickerStore.ts,
 * because /app is prerendered and a render that reads localStorage throws in
 * Node (frontend-ui.md). The server snapshot is a module constant (no pins):
 * a fresh object on each call would make React re-render forever.
 */
import { useSyncExternalStore } from "react"
import type { TrialsRaceKey } from "../types/teamTrials"

export type TrialsPins = Partial<Record<TrialsRaceKey, number[]>>

const KEY = "uma-team-trials-pins"
const NONE: TrialsPins = {}
const RACES: TrialsRaceKey[] = ["sprint", "mile", "medium", "long", "dirt"]

const listeners = new Set<() => void>()
// The read is cached so every render gets the same object; undefined = not read yet.
let snapshot: TrialsPins | undefined

function read(): TrialsPins {
	try {
		const parsed: unknown = JSON.parse(localStorage.getItem(KEY) ?? "{}")
		if (typeof parsed !== "object" || parsed === null) return NONE
		// Only the five races and whole numbers: a hand-edited value never reaches the page.
		const pins: TrialsPins = {}
		for (const race of RACES) {
			const keys = (parsed as Record<string, unknown>)[race]
			if (Array.isArray(keys)) pins[race] = keys.filter((key): key is number => Number.isInteger(key))
		}
		return pins
	} catch {
		// Storage blocked or unreadable: nothing pinned.
		return NONE
	}
}

function write(pins: TrialsPins): void {
	snapshot = pins
	try {
		localStorage.setItem(KEY, JSON.stringify(pins))
	} catch {
		// Storage blocked: the pins last this page's life.
	}
	listeners.forEach((listener) => listener())
}

function subscribe(listener: () => void): () => void {
	listeners.add(listener)
	return () => listeners.delete(listener)
}

/** Every race's pins on this device (an empty object on the server). */
export function useTrialsPins(): TrialsPins {
	return useSyncExternalStore(
		subscribe,
		() => (snapshot === undefined ? (snapshot = read()) : snapshot),
		() => NONE
	)
}

/** Pin or unpin one veteran (by her game id) on one race's page. A new pin goes last. */
export function togglePin(race: TrialsRaceKey, importKey: number): void {
	const pins = snapshot ?? read()
	const now = pins[race] ?? []
	write({ ...pins, [race]: now.includes(importKey) ? now.filter((key) => key !== importKey) : [...now, importKey] })
}

/** Tests only: forget every pin, the cached read and the stored one. */
export function resetPinsForTests(): void {
	snapshot = undefined
	try {
		localStorage.removeItem(KEY)
	} catch {
		// No storage: nothing to forget.
	}
}
