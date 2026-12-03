/**
 * "X-ray" (notes/data-lab-plan.md, PR 7): one switch in the admin bar, off by
 * default and remembered on the device. On, a click in Admin view opens what
 * the record is made of (XrayWindow.tsx: why its date, its stored fields, its
 * history) where it would otherwise open the editor.
 *
 * The switch is read ONCE per click, when the selection is made
 * (adminSelection.ts `selectAdminTarget`), and the answer travels in the
 * selection. So flipping the switch never swaps an open editor, with its
 * unsaved edits, for a read-only window.
 *
 * An external store like the figures' (adminFigures.ts), in the admin's lazy
 * chunk: only an editor's browser ever reads the key.
 */

import { useSyncExternalStore } from "react"

const XRAY_KEY = "uma-planner-admin-xray"

let snapshot: boolean | null = null
const listeners = new Set<() => void>()

/** Whether X-ray is on, outside React: the selection store asks at each click. */
export function adminXrayIsOn(): boolean {
	if (snapshot === null) {
		try {
			snapshot = localStorage.getItem(XRAY_KEY) === "true"
		} catch {
			// Storage blocked: off, and the switch lasts only this page's life.
			snapshot = false
		}
	}
	return snapshot
}

function subscribe(listener: () => void): () => void {
	listeners.add(listener)
	return () => listeners.delete(listener)
}

/** Whether X-ray is switched on on this device. */
export function useAdminXray(): boolean {
	return useSyncExternalStore(subscribe, adminXrayIsOn, () => false)
}

export function setAdminXray(on: boolean): void {
	try {
		if (on) localStorage.setItem(XRAY_KEY, "true")
		else localStorage.removeItem(XRAY_KEY)
	} catch {
		// Kept in memory only; see adminXrayIsOn().
	}
	snapshot = on
	listeners.forEach((listener) => listener())
}

/** Tests only: forget the cached answer so the next read is from storage. */
export function resetAdminXrayForTests(): void {
	snapshot = null
}
