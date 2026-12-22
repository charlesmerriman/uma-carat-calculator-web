/**
 * The umadump panel's open state (components/umadump/): opened from the menu
 * row and from the pages' buttons, drawn once by AppShell. Not kept on the
 * device: it opens when asked for.
 *
 * `hosted` is whether the frame that draws it is on screen. The menu is also on
 * the pages outside /app, where the watch does not run: its row is a link
 * there, and the panel, already open, shows once /app is up.
 */

import { useSyncExternalStore } from "react"

interface PanelState {
	open: boolean
	hosted: boolean
}

const CLOSED: PanelState = { open: false, hosted: false }
let snapshot = CLOSED
/** What gets the focus back on closing. */
let opener: HTMLElement | null = null
const listeners = new Set<() => void>()

function set(next: PanelState): void {
	snapshot = next
	listeners.forEach((listener) => listener())
}
const subscribe = (listener: () => void) => {
	listeners.add(listener)
	return () => {
		listeners.delete(listener)
	}
}

export function openUmadumpPanel(from: HTMLElement | null): void {
	opener = from
	set({ ...snapshot, open: true })
}

/** Close it. `refocus`: hand the focus back to what opened it (not when the player went on to another page). */
export function closeUmadumpPanel(refocus = false): void {
	set({ ...snapshot, open: false })
	if (refocus && opener?.isConnected) opener.focus()
	opener = null
}

/**
 * The frame that draws it is up; returns what says it is gone. `open` stays as
 * it is: asked for from another page, it was set before the frame came up (and
 * StrictMode takes the frame down and up once on arrival).
 */
export function hostUmadumpPanel(): () => void {
	set({ ...snapshot, hosted: true })
	return () => set({ ...snapshot, hosted: false })
}

export const useUmadumpPanel = (): PanelState => useSyncExternalStore(subscribe, () => snapshot, () => CLOSED)
