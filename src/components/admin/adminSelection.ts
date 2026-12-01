/**
 * What the editor card shows (components/admin/EditorCard.tsx):
 *
 *   a record   clicked in Admin view (the layer sets it, with where it was on
 *              screen, so the card opens beside it), or opened by a window tool
 *              (an add: `id` null, no place, so the card opens in the middle)
 *   a tool     a window tool with a screen of its own ("confirm-dates")
 *
 * A tiny external store, small on purpose: the Timeline's tools (main bundle)
 * open things through it, and the card that reads it lives in the lazy admin
 * chunk.
 */

import { useSyncExternalStore } from "react"

export interface ScreenBox {
	top: number
	left: number
	width: number
	height: number
}

export type AdminSelection =
	| { kind: "record"; resource: string; id: string | null; rect: ScreenBox | null; initial?: Record<string, string> }
	| { kind: "tool"; tool: string }

let selection: AdminSelection | null = null
let serial = 0
const listeners = new Set<() => void>()

function set(next: AdminSelection | null): void {
	selection = next
	serial += 1
	listeners.forEach((listener) => listener())
}

/** The layer's click: a record, and where it is on screen. */
export function selectAdminTarget(next: { resource: string; id: string; rect: ScreenBox } | null): void {
	set(next ? { kind: "record", ...next } : null)
}

/**
 * A window tool's "Add a ...": the add form (prefilled with `initial`, as the
 * Django admin's add page takes `?field=value`), or a record by id.
 */
export function openAdminEditor(resource: string, id: string | null = null, initial?: Record<string, string>): void {
	set({ kind: "record", resource, id, rect: null, initial })
}

/** A window tool with a screen of its own. */
export function openAdminTool(tool: string): void {
	set({ kind: "tool", tool })
}

export function closeAdminEditor(): void {
	set(null)
}

function subscribe(listener: () => void): () => void {
	listeners.add(listener)
	return () => listeners.delete(listener)
}

const now = () => selection
const none = () => null
const serialNow = () => serial
const zero = () => 0

export function useAdminSelection(): AdminSelection | null {
	return useSyncExternalStore(subscribe, now, none)
}

/** Bumps on every new selection, even of the same record: the card's key, so it starts fresh. */
export function useAdminSelectionSerial(): number {
	return useSyncExternalStore(subscribe, serialNow, zero)
}
