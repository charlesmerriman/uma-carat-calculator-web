/**
 * See it before you save (notes/admin-mode-plan.md, PR 13, round 2's m): the
 * unsaved values of every open admin form, by record, for the page to draw.
 *
 * Each form owns its entries (by its own token) and replaces them as its edits
 * change; saving, discarding or closing the form takes them away. Nothing here
 * is ever sent anywhere: CalculatorProvider lays these values over the
 * catalogue it hands out (utils/adminPreviewOverlay.ts), only while Admin
 * view is on, and the click layer marks the records "Not saved".
 *
 * Server snapshot empty, so a prerender and a hydration see the saved site.
 */

import { useSyncExternalStore } from "react"

export interface RecordPreview {
	resource: string
	id: number
	/** Catalogue keys and values as the page reads them (a picture as its address). */
	values: Record<string, unknown>
}

const EMPTY: ReadonlyMap<string, RecordPreview> = new Map()
let previews: ReadonlyMap<string, RecordPreview> = EMPTY
const byOwner = new Map<symbol, RecordPreview[]>()
const listeners = new Set<() => void>()

function rebuild(): void {
	const next = new Map<string, RecordPreview>()
	for (const list of byOwner.values()) {
		for (const preview of list) {
			const key = `${preview.resource}:${preview.id}`
			const held = next.get(key)
			next.set(key, held ? { ...preview, values: { ...held.values, ...preview.values } } : preview)
		}
	}
	previews = next.size ? next : EMPTY
	listeners.forEach((listener) => listener())
}

/** A form's unsaved values ([] when it has none). */
export function setPreviews(owner: symbol, list: RecordPreview[]): void {
	if (list.length === 0 && !byOwner.has(owner)) return
	if (list.length) byOwner.set(owner, list)
	else byOwner.delete(owner)
	rebuild()
}

export function currentPreviews(): ReadonlyMap<string, RecordPreview> {
	return previews
}

export function subscribePreviews(listener: () => void): () => void {
	listeners.add(listener)
	return () => listeners.delete(listener)
}

const none = () => EMPTY

export function useAdminPreviews(): ReadonlyMap<string, RecordPreview> {
	return useSyncExternalStore(subscribePreviews, currentPreviews, none)
}

/** Tests only. */
export function resetPreviewsForTests(): void {
	byOwner.clear()
	rebuild()
}
