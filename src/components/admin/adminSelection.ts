/**
 * What the editor card shows (components/admin/EditorCard.tsx):
 *
 *   a record   clicked in Admin view (the layer sets it, with where it was on
 *              screen, so the card opens beside it), or opened by a window tool
 *              (an add: `id` null, no place, so the card opens in the middle)
 *   a tool     a window tool with a screen of its own ("confirm-dates")
 *
 * X-RAY IS DECIDED HERE, ONCE (adminXray.ts). A click on the page with the
 * bar's X-ray switch on makes a selection flagged `xray`, and the card draws
 * the read-only X-ray window for it. The flag is the selection's, so flipping
 * the switch never swaps an open editor for a window, and "Open the record"
 * is an ordinary `openAdminEditor`.
 *
 * A tiny external store, small on purpose: the Timeline's tools (main bundle)
 * open things through it, and the card that reads it lives in the lazy admin
 * chunk.
 *
 * UNSAVED EDITS ASK FIRST, HERE. The open editor registers whether it holds
 * unsaved edits (`registerEditorGuard`), and every change of selection asks
 * before dropping them: a click on another target, Enter, E, J and K, a
 * window tool, Escape, the close button. One check in the store, so no new
 * way of opening something can forget it. `force` is for when the edits are
 * gone anyway (the record was just deleted).
 */

import { useSyncExternalStore } from "react"
import type { WireValue } from "../../types/siteAdmin"
import { adminXrayIsOn } from "./adminXray"

export interface ScreenBox {
	top: number
	left: number
	width: number
	height: number
}

/**
 * Values to start an editor's draft with, for the editor to review before
 * saving (PR 15: a draft from the game's files). Never saved by themselves:
 * they are unsaved edits like any other, and `note` says where they came from.
 */
export interface EditorSeed {
	fields?: Record<string, WireValue>
	/** New inline rows to add, by the inline's prefix. */
	rows?: Record<string, Array<Record<string, WireValue>>>
	note?: string
}

export type AdminSelection =
	| { kind: "record"; resource: string; id: string | null; rect: ScreenBox | null; initial?: Record<string, string>; seed?: EditorSeed; xray?: boolean }
	| { kind: "tool"; tool: string }

let selection: AdminSelection | null = null
let serial = 0
const listeners = new Set<() => void>()
let editorGuard: (() => boolean) | null = null

/** The open editor says whether it holds unsaved edits; returns the unregister. */
export function registerEditorGuard(hasUnsaved: () => boolean): () => void {
	editorGuard = hasUnsaved
	return () => {
		if (editorGuard === hasUnsaved) editorGuard = null
	}
}

/** True when nothing would be lost, or the editor agreed to lose it. */
export function confirmLeaveEditor(): boolean {
	return !editorGuard?.() || window.confirm("Leave without saving your changes?")
}

/** Answers whether the selection changed (false: the editor kept its edits). */
function set(next: AdminSelection | null, force = false): boolean {
	if (!force && !confirmLeaveEditor()) return false
	selection = next
	serial += 1
	listeners.forEach((listener) => listener())
	return true
}

/** What is open now, outside React (the keys and the step buttons). */
export function currentAdminSelection(): AdminSelection | null {
	return selection
}

/** The layer's click: a record, and where it is on screen. */
export function selectAdminTarget(next: { resource: string; id: string; rect: ScreenBox } | null, force = false): boolean {
	return set(next ? { kind: "record", ...next, xray: adminXrayIsOn() } : null, force)
}

/** X-ray on a record named inside the X-ray window (a step's "measured from"): no place on screen. */
export function openAdminXray(resource: string, id: string): void {
	set({ kind: "record", resource, id, rect: null, xray: true })
}

/**
 * A window tool's "Add a ...": the add form (prefilled with `initial`, as the
 * Django admin's add page takes `?field=value`), or a record by id.
 */
export function openAdminEditor(resource: string, id: string | null = null, initial?: Record<string, string>, seed?: EditorSeed): void {
	set({ kind: "record", resource, id, rect: null, initial, seed })
}

/** A window tool with a screen of its own. */
export function openAdminTool(tool: string): void {
	set({ kind: "tool", tool })
}

export function closeAdminEditor(force = false): boolean {
	return set(null, force)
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
