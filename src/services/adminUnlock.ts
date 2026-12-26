/**
 * Admin mode's authenticator code, on this side (notes/admin-mode-code-plan.md):
 * the one owner of the string the API gives a browser for a right code, and
 * of the one question every refused call waits for.
 *
 * THE STRING. Signed by the server, good for 14 days, sent as X-Admin-Unlock
 * on every /site-admin/ call (siteAdminFetchCalls.ts). It means nothing here:
 * the server alone decides whether it still counts, so this file never reads
 * a date out of it. Kept in localStorage beside the Admin mode switch, so
 * every tab of the browser shares one. Forgotten when Admin mode is switched
 * off, on sign-out, and when the sign-in changes at all: it is signed with
 * that sign-in, so it could not work under another.
 *
 * AN API THAT ASKS FOR NO CODE never hands one out and never refuses for one,
 * so nothing here runs and no header is sent.
 *
 * THE QUESTION. Several calls can be refused at once (a page's reads), and
 * they share one dialog (components/admin/AdminCodeDialog.tsx, mounted by
 * AdminMount). `waitForAdminCode()` answers true once a code is right, here
 * or in another tab, and false on Cancel.
 *
 * An external store like adminModeStore.ts, for the same reason: the pages are
 * prerendered, and the server snapshot is "nothing asked".
 */

import { useSyncExternalStore } from "react"
import { subscribeToAuthToken } from "./authToken"

export const ADMIN_UNLOCK_KEY = "uma-planner-admin-unlock"

interface CodeState {
	/** The dialog is up. */
	asking: boolean
	/** A call was refused and nobody has typed a code since: the "Enter code" buttons show. */
	needed: boolean
	/** Goes up with every right code, here or in another tab: the refused reads are read again. */
	unlocks: number
}

const NOTHING: CodeState = { asking: false, needed: false, unlocks: 0 }
let state = NOTHING
const listeners = new Set<() => void>()
const waiting = new Set<(typed: boolean) => void>()
/** Someone pressed Cancel: a read doesn't open the dialog again on this page load. */
let declined = false

function update(next: Partial<CodeState>): void {
	state = { ...state, ...next }
	listeners.forEach((listener) => listener())
}

function settle(typed: boolean): void {
	const callers = [...waiting]
	waiting.clear()
	for (const caller of callers) caller(typed)
}

/** The string to send, or null. Read live, so another tab's is seen at once. */
export function adminUnlock(): string | null {
	try {
		return localStorage.getItem(ADMIN_UNLOCK_KEY)
	} catch {
		return null
	}
}

/** A right code: keep the string, close the dialog, let every waiting call go. */
export function setAdminUnlock(unlock: string): void {
	try {
		localStorage.setItem(ADMIN_UNLOCK_KEY, unlock)
	} catch {
		// Storage blocked. The sign-in lives there too, so there is no Admin mode to open.
	}
	unlocked()
}

function unlocked(): void {
	declined = false
	update({ asking: false, needed: false, unlocks: state.unlocks + 1 })
	settle(true)
}

/** Forget it: Admin mode switched off, a sign-out, another sign-in. */
export function clearAdminUnlock(): void {
	try {
		localStorage.removeItem(ADMIN_UNLOCK_KEY)
	} catch {
		// Nothing was kept.
	}
	declined = false
	if (state.asking || state.needed) update({ asking: false, needed: false })
	settle(false)
}

/**
 * Open the dialog, or join the one that is up. `signal` lets a call that is
 * no longer wanted leave the queue without closing the dialog on the others.
 */
export function waitForAdminCode(signal?: AbortSignal): Promise<boolean> {
	return new Promise((resolve, reject) => {
		if (signal?.aborted) {
			reject(signal.reason as Error)
			return
		}
		const caller = (typed: boolean) => {
			signal?.removeEventListener("abort", leave)
			resolve(typed)
		}
		const leave = () => {
			waiting.delete(caller)
			reject(signal?.reason as Error)
		}
		signal?.addEventListener("abort", leave, { once: true })
		waiting.add(caller)
		if (!state.asking) update({ asking: true })
	})
}

/** Whether a read may wait for the dialog: it is up already, or nobody has cancelled it on this page load. */
export function readMayAsk(): boolean {
	return state.asking || !declined
}

/** Cancel in the dialog: every waiting call is told no. */
export function cancelAdminCode(): void {
	declined = true
	update({ asking: false })
	settle(false)
}

/** A call went unanswered for want of a code. */
export function noteCodeNeeded(): void {
	if (!state.needed) update({ needed: true })
}

function subscribe(listener: () => void): () => void {
	listeners.add(listener)
	return () => {
		listeners.delete(listener)
	}
}

const now = () => state
const onServer = () => NOTHING

export function useAdminCode(): CodeState {
	return useSyncExternalStore(subscribe, now, onServer)
}

if (typeof window !== "undefined") {
	// Another tab typed a code: whatever waits here can go on with it.
	window.addEventListener("storage", (event: StorageEvent) => {
		if (event.key === ADMIN_UNLOCK_KEY && event.newValue) unlocked()
	})
	// A sign-out, a refused token, or another account signing in.
	subscribeToAuthToken(clearAdminUnlock)
}

/** Tests only: a fresh page load. */
export function resetAdminUnlockForTests(): void {
	waiting.clear()
	declined = false
	state = NOTHING
}
