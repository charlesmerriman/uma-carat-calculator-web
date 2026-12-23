/**
 * Copies of a card the player says they already have, for the planner's odds
 * (hooks/useOwnedCopies.ts reads it).
 *
 * In memory only, on purpose. What an account owns is the Collection's to say;
 * this is a "what if" on top of it (a copy just pulled, an uma, a guest with
 * no Collection), so it lasts until a reload and is never saved anywhere. At
 * module scope, like useRememberedOpen, so a trip to another page keeps it.
 *
 * Written by a click only, so a prerender never fills it.
 */

import { useSyncExternalStore } from "react"

interface OwnedCopiesEdit {
	/** The Collection's number when the player changed it. */
	from: number
	to: number
}

type Edits = ReadonlyMap<string, OwnedCopiesEdit>

const NONE: Edits = new Map()
// Replaced, never mutated: useSyncExternalStore compares by identity.
let edits: Edits = NONE
const listeners = new Set<() => void>()

function publish(next: Edits): void {
	edits = next
	listeners.forEach((listener) => listener())
}

const subscribe = (listener: () => void): (() => void) => {
	listeners.add(listener)
	return () => listeners.delete(listener)
}

/** The number for a card: the player's edit, else `fromCollection`. */
export function resolveOwnedCopies(all: Edits, key: string, fromCollection: number): number {
	const edit = all.get(key)
	// An edit made against an older Collection number gives way: the player
	// has since told the Collection itself.
	return edit && edit.from === fromCollection ? edit.to : fromCollection
}

export function editOwnedCopies(key: string, fromCollection: number, copies: number): void {
	const next = new Map(edits)
	// Back on the Collection's number, so back to following it.
	if (copies === fromCollection) next.delete(key)
	else next.set(key, { from: fromCollection, to: copies })
	publish(next)
}

export function useOwnedCopiesEdits(): Edits {
	return useSyncExternalStore(subscribe, () => edits, () => NONE)
}

/** Test setup: one test's edits must not reach the next. */
export function forgetOwnedCopies(): void {
	publish(NONE)
}
