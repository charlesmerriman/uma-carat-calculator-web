/**
 * The page's admin targets, read from the DOM: what a click, a key or a step
 * selects. Shared by the click layer (AdminLayer.tsx) and the editor card's
 * Previous and Next (EditorCard.tsx).
 *
 * A target is an element marked by `useAdminTarget` (`data-admin`), or any uma
 * or support card tile, which already carries the hover card's
 * `data-hover-card="uma:198"` (PR 7).
 */

import { parseAdminTarget } from "../../hooks/useAdminTarget"
import { parseHoverCard } from "../../utils/hoverCards"
import { confirmLeaveEditor, currentAdminSelection, selectAdminTarget } from "./adminSelection"

const TARGETS = "[data-admin], [data-hover-card]"

/** The target a click or key on `node` selects, or null. Never the admin's own chrome. */
export function adminTargetOf(node: EventTarget | null): HTMLElement | null {
	if (!(node instanceof Element)) return null
	if (node.closest("[data-admin-chrome]")) return null
	return node.closest<HTMLElement>(TARGETS)
}

/** A target's record: its own mark, else the hover card's uma or card. */
export function targetOf(element: HTMLElement): { resource: string; id: string } | null {
	const marked = parseAdminTarget(element.getAttribute("data-admin"))
	if (marked) return marked
	const hover = parseHoverCard(element.getAttribute("data-hover-card"))
	return hover ? { resource: hover.kind === "uma" ? "uma" : "supportcard", id: String(hover.id) } : null
}

/**
 * Select the record `element` draws, the editor card opening beside it.
 * Answers whether it IS a target (so the click is the admin's), even when the
 * editor kept its unsaved edits and nothing changed.
 */
export function selectElement(element: HTMLElement, force = false): boolean {
	const parsed = targetOf(element)
	if (!parsed) return false
	const box = element.getBoundingClientRect()
	selectAdminTarget({ ...parsed, rect: { top: box.top, left: box.left, width: box.width, height: box.height } }, force)
	return true
}

/**
 * The page's targets for one kind of record, in page order, one per record:
 * an uma drawn in five tiles is one stop, at her first tile.
 */
function pageTargets(resource: string): Array<{ element: HTMLElement; id: string }> {
	const seen = new Set<string>()
	const list: Array<{ element: HTMLElement; id: string }> = []
	for (const element of document.querySelectorAll<HTMLElement>(TARGETS)) {
		if (element.closest("[data-admin-chrome]")) continue
		const target = targetOf(element)
		if (!target || target.resource !== resource || seen.has(target.id)) continue
		seen.add(target.id)
		list.push({ element, id: target.id })
	}
	return list
}

/**
 * The next (1) or previous (-1) record of the open one's kind on the page, or
 * null: none, or the editor was not opened from the page (an add, a tool).
 */
export function adminNeighbour(step: 1 | -1): HTMLElement | null {
	const current = currentAdminSelection()
	if (current?.kind !== "record" || current.id === null || current.rect === null) return null
	const list = pageTargets(current.resource)
	const at = list.findIndex((item) => item.id === current.id)
	return at < 0 ? null : (list[at + step]?.element ?? null)
}

/** Mark the picked records' targets (`data-admin-picked`, outlined in admin.css), and only them. */
export function markPicked(resource: string, ids: readonly number[]): void {
	const wanted = new Set(ids.map(String))
	for (const element of document.querySelectorAll<HTMLElement>(TARGETS)) {
		const target = targetOf(element)
		const picked = Boolean(target && target.resource === resource && wanted.has(target.id))
		if (picked) element.setAttribute("data-admin-picked", "")
		else element.removeAttribute("data-admin-picked")
	}
}

/**
 * Mark the open record's targets (`data-admin-editing`), and only them; `key`
 * is "resource:id", or null for none. Answers the first one on the page, where
 * the layer hangs its "Editing" label (an uma drawn in five tiles is marked
 * five times and labelled once).
 */
export function markEditing(key: string | null): HTMLElement | null {
	let first: HTMLElement | null = null
	for (const element of document.querySelectorAll<HTMLElement>(TARGETS)) {
		const target = targetOf(element)
		if (key !== null && target && `${target.resource}:${target.id}` === key) {
			element.setAttribute("data-admin-editing", "")
			first ??= element
		} else {
			element.removeAttribute("data-admin-editing")
		}
	}
	return first
}

/** Mark the targets of records shown with unsaved values (`data-admin-preview`, "Not saved"). */
export function markPreviewed(keys: ReadonlySet<string>): void {
	for (const element of document.querySelectorAll<HTMLElement>(TARGETS)) {
		const target = targetOf(element)
		if (target && keys.has(`${target.resource}:${target.id}`)) element.setAttribute("data-admin-preview", "")
		else element.removeAttribute("data-admin-preview")
	}
}

/**
 * Every kind of record the page draws now, in the order each first appears,
 * with how many records of it there are and the first one's id (the bar's
 * "On this page"). One pass over the page, an uma drawn in five tiles counted once.
 */
export function pageKinds(): Array<{ resource: string; count: number; first: string }> {
	const kinds = new Map<string, Set<string>>()
	for (const element of document.querySelectorAll<HTMLElement>(TARGETS)) {
		if (element.closest("[data-admin-chrome]")) continue
		const target = targetOf(element)
		if (!target) continue
		const ids = kinds.get(target.resource) ?? new Set<string>()
		ids.add(target.id)
		kinds.set(target.resource, ids)
	}
	return [...kinds].map(([resource, ids]) => ({ resource, count: ids.size, first: [...ids][0] }))
}

/** One kind of record's targets on the page now, by id, in page order (the figures' anchors). */
export function pageTargetElements(resource: string): Map<string, HTMLElement> {
	return new Map(pageTargets(resource).map((target) => [target.id, target.element]))
}

/** The ids of one kind of record drawn on the page now (the window's "On this page"). */
export function pageRecordIds(resource: string): Set<string> {
	return new Set(pageTargets(resource).map((target) => target.id))
}

/** Open the editor beside a record drawn on the page, scrolled into view first. */
export function selectRecordOnPage(resource: string, id: string): boolean {
	const target = pageTargets(resource).find((item) => item.id === id)
	if (!target) return false
	target.element.scrollIntoView?.({ block: "nearest" })
	return selectElement(target.element)
}

/** Step the editor to the neighbouring record (J, K, Previous, Next). */
export function stepAdminTarget(step: 1 | -1): boolean {
	const next = adminNeighbour(step)
	if (!next) return false
	// Ask before scrolling, so a "stay" leaves the page where it was.
	if (!confirmLeaveEditor()) return true
	// Scrolled into view first, so the card opens beside where it now is.
	next.scrollIntoView?.({ block: "nearest" })
	return selectElement(next, true)
}
