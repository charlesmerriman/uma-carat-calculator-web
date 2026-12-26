/**
 * Admin mode's two switches, remembered on the device (notes/admin-mode-plan.md,
 * Design 7 and 9):
 *
 *   mode  "Admin mode" in the menu. On, the navbar gains the Admin view button
 *         and (on a computer) the Admin place. Staff only: the menu offers the
 *         switch to an account whose `site_admin.on` is true, and the admin
 *         code mounts only for such an account (components/admin/AdminMount.tsx),
 *         so a flag left on a shared browser opens nothing.
 *   view  The Admin view button. On, records on the page are outlined and a
 *         click opens their editor instead of doing what it does for a player,
 *         and the admin bar shows. Off, the page is exactly what a player
 *         sees, which is also the preview.
 *
 * An external store (useSyncExternalStore) like themeStore.ts and
 * rankingsPinStore.ts, for the same reason: pages are prerendered, and a
 * render that reads localStorage throws in Node. The server snapshot is "off"
 * for both, so the build-time HTML and the first hydrating render agree, and
 * an editor's outlines appear right after.
 *
 * Both switches are cleared on sign-out (AuthProvider), with the staff marker,
 * so the next person on that browser starts as a player. Turning the mode off
 * turns the view off too, and forgets the authenticator code's string
 * (adminUnlock.ts): turning it on again asks. The view button does not.
 */

import { useSyncExternalStore } from "react"
import { clearAdminUndo } from "./adminUndo"
import { clearAdminUnlock } from "./adminUnlock"

export const ADMIN_MODE_KEY = "uma-planner-admin-mode"
export const ADMIN_VIEW_KEY = "uma-planner-admin-view"

interface AdminFlags {
	mode: boolean
	view: boolean
}

const OFF: AdminFlags = { mode: false, view: false }
let snapshot: AdminFlags | null = null
const listeners = new Set<() => void>()

function read(): AdminFlags {
	try {
		const mode = localStorage.getItem(ADMIN_MODE_KEY) === "true"
		return { mode, view: mode && localStorage.getItem(ADMIN_VIEW_KEY) === "true" }
	} catch {
		// Storage blocked: both off, and a switch lasts only this page's life.
		return snapshot ?? OFF
	}
}

function current(): AdminFlags {
	if (snapshot === null) snapshot = read()
	return snapshot
}

function write(next: AdminFlags): void {
	try {
		if (next.mode) localStorage.setItem(ADMIN_MODE_KEY, "true")
		else localStorage.removeItem(ADMIN_MODE_KEY)
		if (next.mode && next.view) localStorage.setItem(ADMIN_VIEW_KEY, "true")
		else localStorage.removeItem(ADMIN_VIEW_KEY)
	} catch {
		// Kept in memory only; see read().
	}
	snapshot = { mode: next.mode, view: next.mode && next.view }
	listeners.forEach((listener) => listener())
}

function subscribe(listener: () => void): () => void {
	listeners.add(listener)
	// Another tab switching it changes this one too.
	const onStorage = (event: StorageEvent) => {
		if (event.key === ADMIN_MODE_KEY || event.key === ADMIN_VIEW_KEY || event.key === null) {
			snapshot = read()
			listener()
		}
	}
	window.addEventListener("storage", onStorage)
	return () => {
		listeners.delete(listener)
		window.removeEventListener("storage", onStorage)
	}
}

const modeNow = () => current().mode
const viewNow = () => current().view
const offOnServer = () => false

/** Whether Admin mode is switched on on this device. */
export function useAdminMode(): boolean {
	return useSyncExternalStore(subscribe, modeNow, offOnServer)
}

/** Whether Admin view is on: Admin mode on AND the view button pressed. */
export function useAdminView(): boolean {
	return useSyncExternalStore(subscribe, viewNow, offOnServer)
}

/** The same answer outside React (siteAdminFetchCalls.ts). */
export function adminViewNow(): boolean {
	return viewNow()
}

export function setAdminMode(on: boolean): void {
	if (!on) clearAdminUnlock()
	write({ mode: on, view: on && current().view })
}

export function setAdminView(on: boolean): void {
	write({ mode: current().mode, view: on })
}

/** Sign-out: both off, so the next person on this browser starts as a player. */
export function clearAdminFlags(): void {
	write(OFF)
	clearAdminUndo()
	clearAdminUnlock()
}

/** Tests only: forget the cached snapshot so the next read is from storage. */
export function resetAdminModeStoreForTests(): void {
	snapshot = null
}
