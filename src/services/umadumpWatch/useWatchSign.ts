/**
 * The umadump watch in one word, for the menu row and the pages' buttons: each
 * draws the same dot and word, so they can't disagree.
 */

import { useOpenReaders } from "./openReaders"
import type { ReaderKey } from "./reader"
import { useUmadumpWatch, useWatchSnapshot } from "./watchStore"
import { useWatchStatus, type Held } from "./watchStatus"

export interface WatchSign {
	word: string
	/** Something waits for the player: the browser's grant, a waiting line, a save that failed, whose files these are. */
	needsPlayer: boolean
	/** Nothing is saved, and nothing is asked of them: another game account's files, as they said, or a switch half written. */
	paused?: boolean
}

/** "Paused", and whether the player has something to say to it: a question not answered, an overwrite that failed. */
export function heldSign({ why, key, replace }: Held, different: string[]): WatchSign {
	const needsPlayer = Boolean(replace) || (why === "different" && !different.includes(key))
	return { word: "Paused", needsPlayer, paused: true }
}

/**
 * `available`: the watch can work here at all (signed in, Chrome or Edge, a
 * reader open to the account); nothing is drawn otherwise. `sign` is null while
 * nothing is watched. With `reader`, a page's own: null while that one is off,
 * whatever the others do.
 */
export function useWatchSign(reader?: ReaderKey): { available: boolean; sign: WatchSign | null } {
	const { supported, state, readers } = useUmadumpWatch()
	const { readers: status, held } = useWatchStatus()
	const { different } = useWatchSnapshot().accounts
	const open = useOpenReaders()
	const available = supported && (reader ? open.includes(reader) : open.length > 0)
	const on = open.filter((key) => readers[key] && (!reader || key === reader))
	if (!available || state === "off" || on.length === 0) return { available, sign: null }
	if (state === "needs-grant") return { available, sign: { word: "Paused", needsPlayer: true } }
	if (held?.replace === "busy") return { available, sign: { word: "Overwriting", needsPlayer: false } }
	if (held) return { available, sign: heldSign(held, different) }
	if (on.some((key) => status[key]?.waiting)) return { available, sign: { word: "Needs a look", needsPlayer: true } }
	if (on.some((key) => status[key]?.failing)) return { available, sign: { word: "Not saved", needsPlayer: true } }
	return { available, sign: { word: "Watching", needsPlayer: false } }
}
