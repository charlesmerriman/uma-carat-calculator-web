/**
 * The changes tray (notes/admin-mode-plan.md, PR 14, round 2's l): edits an
 * editor sets aside with "Add to changes" instead of saving one by one, then
 * publishes together as ONE batch (one transaction, one cache rebuild, one
 * History entry, one Undo).
 *
 * Each edit is one record's: the save body as it would be sent (with the
 * version the record was read at), the form's draft and picked pictures, so
 * reopening the record starts from it, and its previews, so the page shows it
 * "Not saved" (PR 13's overlay) until it is published.
 *
 * KEPT ON THE DEVICE, PER ACCOUNT (localStorage, keyed by the account's
 * handle), so a reload loses nothing. Sent nowhere until published. Signing
 * out asks before dropping them (SiteMenu). Only content (tier A) waits here:
 * an unpublished change to a person's record should not sit in a browser, so
 * a tier B edit always saves at once (RecordForm offers no tray for it).
 *
 * The store is read before any React render needs it only in the browser
 * (the admin chunk never renders on a server), and a hydration sees none.
 */

import { useSyncExternalStore } from "react"
import type { Draft } from "../components/admin/form/draft"
import type { SaveBody } from "../types/siteAdmin"
import { setPreviews, type RecordPreview } from "./adminPreviewStore"

export interface TrayEdit {
	resource: string
	id: number
	label: string
	/** The edited fields' own names ("Schedule offset (days)"), for the tray's list.
	 * Optional: an edit set aside before this existed lists its keys instead. */
	fieldLabels?: string[]
	body: SaveBody
	draft: Draft
	pictures: Record<string, string | null>
	previews: RecordPreview[]
	/** Set when a publish found the record changed since it was opened. */
	moved?: boolean
}

const KEY_PREFIX = "uma-planner-admin-tray:"
const PREVIEW_OWNER = Symbol("changes tray")
const EMPTY: readonly TrayEdit[] = []

let account: string | null = null
let edits: readonly TrayEdit[] = EMPTY
const listeners = new Set<() => void>()

function storageKey(): string | null {
	return account ? `${KEY_PREFIX}${account}` : null
}

function write(next: readonly TrayEdit[]): void {
	edits = next.length ? next : EMPTY
	const key = storageKey()
	try {
		if (key) {
			if (edits.length) localStorage.setItem(key, JSON.stringify(edits))
			else localStorage.removeItem(key)
		}
	} catch {
		// Kept for this page only.
	}
	setPreviews(PREVIEW_OWNER, edits.flatMap((edit) => edit.previews))
	listeners.forEach((listener) => listener())
}

/** Which account's tray this tab holds (its handle), read from the device. */
export function bindTray(handle: string | null): void {
	if (handle === account) return
	account = handle
	let stored: TrayEdit[] = []
	try {
		const raw = storageKey() ? localStorage.getItem(storageKey() as string) : null
		stored = raw ? (JSON.parse(raw) as TrayEdit[]) : []
	} catch {
		stored = []
	}
	edits = Array.isArray(stored) && stored.length ? stored : EMPTY
	setPreviews(PREVIEW_OWNER, edits.flatMap((edit) => edit.previews))
	listeners.forEach((listener) => listener())
}

const keyOf = (resource: string, id: number) => `${resource}:${id}`

/** Set an edit aside, in place of any earlier one for the same record. */
export function addToTray(edit: TrayEdit): void {
	write([...edits.filter((item) => keyOf(item.resource, item.id) !== keyOf(edit.resource, edit.id)), { ...edit, moved: false }])
}

export function dropFromTray(resource: string, id: number): void {
	if (!edits.some((item) => keyOf(item.resource, item.id) === keyOf(resource, id))) return
	write(edits.filter((item) => keyOf(item.resource, item.id) !== keyOf(resource, id)))
}

export function clearTray(): void {
	if (edits.length) write(EMPTY)
}

/** A publish found this record changed since it was opened: nothing was written. */
export function markMoved(index: number): void {
	write(edits.map((item, at) => (at === index ? { ...item, moved: true } : item)))
}

export function trayEditFor(resource: string, id: number | null): TrayEdit | undefined {
	return id === null ? undefined : edits.find((item) => item.resource === resource && item.id === id)
}

export function currentTray(): readonly TrayEdit[] {
	return edits
}

function subscribe(listener: () => void): () => void {
	listeners.add(listener)
	return () => listeners.delete(listener)
}

const now = () => edits
const none = () => EMPTY

export function useTray(): readonly TrayEdit[] {
	return useSyncExternalStore(subscribe, now, none)
}

/** Tests only. */
export function resetTrayForTests(): void {
	account = null
	edits = EMPTY
	setPreviews(PREVIEW_OWNER, [])
}
