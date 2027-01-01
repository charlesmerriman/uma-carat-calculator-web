/**
 * The last Team Trials match read, remembered ON THIS DEVICE
 * (notes/team-trials-plan.md, PR 9: "kept on the device with the lineup's
 * other local state (one match, the newest), not on the server").
 *
 * Three things, all the player's own side of their own match:
 *
 *   match    the read match (utils/gameImport/umadumpTeamTrials.ts), for
 *            Train next's review, the Ace note and the compare window
 *   filled   when a match set the Current lineup: the lineup it replaced
 *            (what Undo puts back) and the one it wrote (the notice shows
 *            only while the board still holds it)
 *   logged   the matches this device added to the Weekly log before the
 *            account stored matches (notes/team-trials-plan-2.md, PR 8), by
 *            when they were played. It no longer grows: a stored match is
 *            the server's to know. It is only read, so one of these matches
 *            read again is sent as already counted and its week is not
 *            counted twice.
 *
 * It is tagged with the account's handle and read back only for that
 * account: a second person signing in on the same browser starts with none.
 *
 * An external store (useSyncExternalStore), like rankingsPinStore.ts and for
 * its reason: a render must never read localStorage, and the server snapshot
 * is "nothing read".
 */

import { useSyncExternalStore } from "react"
import type { TrialsRaces } from "../types/teamTrials"
import type { TrialsMatch } from "../utils/gameImport/umadumpTeamTrials"

const KEY = "uma-team-trials-match"

export interface MatchFill {
	/** When the match that filled the lineup was played (ms). */
	playedAt: number
	previous: TrialsRaces
	result: TrialsRaces
}

export interface TrialsMatchMemory {
	owner: string
	match: TrialsMatch | null
	filled: MatchFill | null
	logged: number[]
}

let snapshot: TrialsMatchMemory | null | undefined
const listeners = new Set<() => void>()

function read(): TrialsMatchMemory | null {
	try {
		const parsed: unknown = JSON.parse(localStorage.getItem(KEY) ?? "null")
		if (typeof parsed !== "object" || parsed === null) return null
		const memory = parsed as Partial<TrialsMatchMemory>
		if (typeof memory.owner !== "string") return null
		// A match remembered before the Victory line was read has no `victory`: it reads as 0 until the file is read again.
		const match = memory.match ? { ...memory.match, victory: memory.match.victory ?? 0 } : null
		return { owner: memory.owner, match, filled: memory.filled ?? null, logged: Array.isArray(memory.logged) ? memory.logged : [] }
	} catch {
		// Storage blocked or a hand-edited value: nothing remembered.
		return null
	}
}

function getSnapshot(): TrialsMatchMemory | null {
	// Cached: useSyncExternalStore needs the same object until something changes.
	if (snapshot === undefined) snapshot = read()
	return snapshot
}

// Another tab remembered something: the umadump watch saves in one tab while the
// planner may be open in another. Without this, the next write here would put
// an old lineup or match back over the other tab's.
if (typeof window !== "undefined") {
	window.addEventListener("storage", (event: StorageEvent) => {
		if (event.key !== KEY && event.key !== null) return
		snapshot = undefined
		listeners.forEach((listener) => listener())
	})
}

function subscribe(listener: () => void): () => void {
	listeners.add(listener)
	return () => listeners.delete(listener)
}

const getServerSnapshot = (): TrialsMatchMemory | null => null

const blank = (owner: string): TrialsMatchMemory => ({ owner, match: null, filled: null, logged: [] })

/** What this device remembers for `owner`: never another account's. */
export function trialsMatchMemory(owner: string): TrialsMatchMemory {
	const memory = getSnapshot()
	return memory && memory.owner === owner ? memory : blank(owner)
}

/** Whether the match this device remembers is another account's than `owner`. */
export function matchKeptForAnother(owner: string): boolean {
	const memory = getSnapshot()
	return memory !== null && memory.owner !== owner
}

/**
 * Change what is remembered for `owner`: each given field replaces (null
 * forgets), and `logged` is carried over as it is. Another account's memory
 * is dropped.
 */
export function rememberTrialsMatch(owner: string, change: { match?: TrialsMatch | null; filled?: MatchFill | null }): void {
	const before = trialsMatchMemory(owner)
	const next: TrialsMatchMemory = {
		owner,
		match: change.match !== undefined ? change.match : before.match,
		filled: change.filled !== undefined ? change.filled : before.filled,
		logged: before.logged,
	}
	snapshot = next
	if (change.match) justRead = change.match
	try {
		localStorage.setItem(KEY, JSON.stringify(next))
	} catch {
		// Kept in memory for this page's life.
	}
	listeners.forEach((listener) => listener())
}

/**
 * The match read in this tab that nobody has looked at yet: on Max its review adds it
 * up once. One remembered from an earlier visit, or opened again, never does.
 */
let justRead: TrialsMatch | null = null
export const isJustRead = (match: TrialsMatch): boolean => match === justRead
/** It has been looked at. */
export function matchSeen(match: TrialsMatch): void {
	if (match === justRead) justRead = null
}

const NOTHING: TrialsMatchMemory = blank("")

/** The device's memory for this account, live. Empty for a guest and on the server. */
export function useTrialsMatchMemory(owner: string | null | undefined): TrialsMatchMemory {
	const memory = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot)
	return owner && memory && memory.owner === owner ? memory : NOTHING
}
