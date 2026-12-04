/**
 * "Figures on the page" (notes/admin-overhaul-plan.md, PR 7): one switch in
 * the admin bar, off by default and remembered on the device. On, Admin view
 * draws what an editor would otherwise open a list to learn: a dot on each
 * record that needs attention and how many accounts planned each banner
 * (FiguresLayer.tsx).
 *
 * An external store like the mode's own (services/adminModeStore.ts), in the
 * admin's lazy chunk: only an editor's browser ever reads the key.
 */

import { useSyncExternalStore } from "react"

const FIGURES_KEY = "uma-planner-admin-figures"

let snapshot: boolean | null = null
const listeners = new Set<() => void>()

function current(): boolean {
	if (snapshot === null) {
		try {
			snapshot = localStorage.getItem(FIGURES_KEY) === "true"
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

/** Whether the figures are switched on on this device. */
export function useAdminFigures(): boolean {
	return useSyncExternalStore(subscribe, current, () => false)
}

export function setAdminFigures(on: boolean): void {
	try {
		if (on) localStorage.setItem(FIGURES_KEY, "true")
		else localStorage.removeItem(FIGURES_KEY)
	} catch {
		// Kept in memory only; see current().
	}
	snapshot = on
	listeners.forEach((listener) => listener())
}

/** Tests only: forget the cached answer so the next read is from storage. */
export function resetAdminFiguresForTests(): void {
	snapshot = null
}
