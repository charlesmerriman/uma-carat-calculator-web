/**
 * What the umadump watch says about each reader, the same in every tab: whether
 * its files are in the folder, the last thing it saved, the line that waits
 * for the player, and a save that is failing. The panel, the menu row and the
 * pages' buttons draw it. On or off is not here: that is the record
 * (watchStore.ts), and the status of a reader that is off is never drawn.
 *
 * WHO WRITES IT. Only the tab that holds the watch (`workStatus`): its poll
 * reports `missing` and `failing`, a reader reports `last` and `waiting`. Each
 * change goes to the other tabs whole (tabs.ts, `status`), and they keep the
 * last one they heard. So a tab that takes the watch over starts from it, and
 * the last thing saved outlives the tab that saved it. A tab just opened asks
 * (`ask`) and the working one answers.
 *
 * WHAT HOLDS THE WHOLE WATCH stands beside the readers (`held`): the folder is
 * another game account's (accountCheck.ts). What the player answered is kept with
 * the folder (watchStore.ts, `Accounts`).
 *
 * Plain data on purpose: it crosses a BroadcastChannel. Kept in memory only.
 */

import { useSyncExternalStore } from "react"
import { READER_KEYS, type ReaderKey } from "./reader"
import { onTabs, tellTabs } from "./tabs"

/** One line that waits for the player, with the button that leads to where they settle it. */
export interface Waiting {
	/** Names these contents: the same key is the same news, already told. */
	key: string
	/** "3 replays need a look" */
	text: string
	/** The button: "Review". */
	action: string
	/** The page that settles it. It opens with `reviewState(reader)` as its router state (`reviewAsked`). */
	to: string
}

export interface ReaderStatus {
	/** The picked folder has no folder of this reader's files. */
	missing: boolean
	/** The last thing saved, and when (ms). */
	last: { text: string; at: number } | null
	waiting: Waiting | null
	/** The sentence of a save that failed, until one goes through. */
	failing: string | null
}

/** Nothing is read or saved: whose files these are isn't settled, or they are another game account's. */
export interface Held {
	/** "mixed": the folder's files are from two accounts, a switch half written. It is never asked about. */
	why: "mixed" | "different"
	/** The files' account, hashed (the id itself never leaves the check). Empty while mixed. */
	key: string
	/** The Collection is being overwritten with it, or that failed. `half`: the veterans are saved, the rest is not. */
	replace?: "busy" | { said: string; half: boolean }
}

/** The readers in a field of their own, so something said of the whole watch can stand beside them. */
export interface WatchStatus {
	readers: Partial<Record<ReaderKey, ReaderStatus>>
	held: Held | null
}

/** Change part of one reader's status. */
export type ReaderReport = (change: Partial<ReaderStatus>) => void

const NOTHING: ReaderStatus = { missing: false, last: null, waiting: null, failing: null }
const EMPTY: WatchStatus = { readers: {}, held: null }

let snapshot = EMPTY
/** The account it is about. */
let owner: string | null = null
/** This tab holds the watch. */
let working = false
const listeners = new Set<() => void>()

function set(next: WatchStatus): void {
	snapshot = next
	listeners.forEach((listener) => listener())
}
const tell = () => {
	if (working && owner) tellTabs({ kind: "status", owner, status: snapshot })
}

const subscribe = (listener: () => void) => {
	listeners.add(listener)
	return () => {
		listeners.delete(listener)
	}
}

/** Follow the watch of `account`; returns what stops. Another account starts from nothing. */
export function followStatus(account: string): () => void {
	if (owner !== account) set(EMPTY)
	owner = account
	const unhear = onTabs((message) => {
		if (message.kind === "status" && message.owner === account && !working) set(message.status)
	})
	tellTabs({ kind: "ask" })
	return () => {
		unhear()
		// The files may be another account's by the next visit: its first look says.
		if (snapshot.held) set({ ...snapshot, held: null })
	}
}

/** This tab holds the watch from now: it says what it heard so far, and answers who asks. Returns what ends it. */
export function workStatus(): () => void {
	working = true
	// Found out again by this tab's own first look.
	const heard = READER_KEYS.flatMap((key) => {
		const status = snapshot.readers[key]
		return status ? [[key, { ...status, missing: false, failing: null }] as const] : []
	})
	set({ ...snapshot, readers: Object.fromEntries(heard) })
	tell()
	const unhear = onTabs((message) => {
		if (message.kind === "ask") tell()
	})
	return () => {
		unhear()
		working = false
	}
}

export function reportStatus(key: ReaderKey, change: Partial<ReaderStatus>): void {
	const was = snapshot.readers[key] ?? NOTHING
	const next = { ...was, ...change }
	// The poll reports on every look: only news goes out. Four small fields, compared as text.
	if (JSON.stringify(next) === JSON.stringify(was)) return
	set({ ...snapshot, readers: { ...snapshot.readers, [key]: next } })
	tell()
}

/** What holds the watch, or null: it runs. */
export function reportHeld(held: Held | null): void {
	if (JSON.stringify(held) === JSON.stringify(snapshot.held)) return
	set({ ...snapshot, held })
	tell()
}

/** Forget what was said of these readers (switched on or off), or everything (stopped). */
export function forgetStatus(keys?: readonly ReaderKey[]): void {
	if (!keys) {
		if (snapshot === EMPTY) return
		set(EMPTY)
		tell()
		return
	}
	if (!keys.some((key) => snapshot.readers[key])) return
	set({ ...snapshot, readers: Object.fromEntries(Object.entries(snapshot.readers).filter(([key]) => !keys.includes(key as ReaderKey))) })
	tell()
}

export const useWatchStatus = (): WatchStatus => useSyncExternalStore(subscribe, () => snapshot, () => EMPTY)
/** Only what holds the watch: the readers' news renders nothing here. */
export const useHeld = (): Held | null => useSyncExternalStore(subscribe, () => snapshot.held, () => null)

/** The router state a waiting line's link carries: which reader the player came to settle. */
export const reviewState = (key: ReaderKey) => ({ umadumpReview: key })

/** Whether the player came to this page from `key`'s waiting line. */
export function reviewAsked(state: unknown, key: ReaderKey): boolean {
	return (state as Partial<ReturnType<typeof reviewState>> | null)?.umadumpReview === key
}
