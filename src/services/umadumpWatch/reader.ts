/**
 * What a feature tells the umadump watch (notes/umadump-watch-plan.md): which
 * of the folder's files it wants, how to read one, and what to do with what
 * was read. The watch (pollFolder.ts) owns the rest: the folder, the grant,
 * the timer, opening each file once, a file not whole yet, retries after a
 * failed save, the error notice, and stopping.
 *
 * ADDING A READER: a key in READER_KEYS, a component in WatchRunner.tsx's
 * READERS that loads what it needs with its own hooks and hands over a
 * UmadumpReader (null until it has loaded), and who may use it in
 * UmadumpWatchProvider.tsx. A reader's component draws nothing. It is mounted
 * only in the tab that holds the watch, so anything a page must draw goes in a
 * store of the feature's own, as Train next's match does (trialsMatchStore.ts).
 *
 * THE THREE THIS WAS SHAPED FOR
 *
 *              Team Trials            CM Runs (PR 2)          Collection (PR 3)
 *   folderOf   team_stadium           champions_race          the picked folder, when it
 *                                                             holds the three files
 *   wants      stamped names the      every name              the three names
 *              account lacks
 *   rewritten  no: a name is a match  yes                     yes: umadump writes the
 *                                                             same file again
 *   read       the match, or null     the race, or null       the file's list, or null
 *   take       store it, name it      first look: count them  compare with the account,
 *                                     ("needs a look"), save  raise the one waiting line;
 *                                     nothing. Later: save    never saves
 */

import type { DirectoryHandle } from "../replayFolder"

/** Every reader there is. A new watch starts with all of them on. */
export const READER_KEYS = ["teamTrials"] as const
export type ReaderKey = (typeof READER_KEYS)[number]

/** Names the watch has settled this visit. */
export type SettledNames = Pick<ReadonlySet<string>, "has">

export interface UmadumpReader<Item = unknown> {
	/** Where this reader's files are inside the picked folder, looked up on every look. Null while they aren't there. */
	folderOf: (picked: DirectoryHandle) => Promise<DirectoryHandle | null>
	/**
	 * Which of the folder's .json files to open, in the order to take them, from
	 * their names alone: a folder of a few hundred matches costs one listing.
	 */
	wants: (names: string[], settled: SettledNames) => string[]
	/**
	 * umadump writes the same file again: a file is then settled by name AND
	 * modified time, so a rewrite is read again. `wants` can leave `settled`
	 * alone; the watch checks the time before it opens the text.
	 */
	rewritten?: boolean
	/** One whole file. Null when it isn't one of the player's: it is not opened again (see `basis`). */
	read: (json: unknown, file: File) => Promise<Item | null>
	/**
	 * Told apart by this, the files `read` turned down are read again when it
	 * changes. Team Trials: the veterans' game ids, since a match is "not
	 * theirs" until their Collection holds its runners.
	 */
	basis?: string
	/**
	 * What this look read, never empty. `first` is true on the first look that
	 * found this reader's folder: those files were there before the watch.
	 * Resolved, every file is settled. A reader that saves throws what the save
	 * threw, and the watch settles the files, tries again later or stops.
	 */
	take: (items: Item[], look: { first: boolean }) => Promise<void>
	/** The error notice when a save fails without a sentence of the API's own. */
	unsaved: string
}

/** What the watch remembers of one reader while a folder is watched (a dropped and renewed grant included). */
export interface ReaderMemory {
	/** Taken, or refused by the API: by name, or by name and time for `rewritten`. */
	settled: Set<string>
	/** Read, and not the player's. */
	turnedDown: Set<string>
	basis: string | undefined
	/** Whether the reader's folder has been looked in. */
	looked: boolean
	/** One error notice until a save goes through. */
	failed: boolean
	/** After a failed save: none before `retryAt`, and the next pause. */
	retryAt: number
	wait: number
}

export type WatchMemory = Map<ReaderKey, ReaderMemory>

export interface ReaderProps {
	/** The account's handle. */
	owner: string
	/** The reader, or null while what it needs is loading. */
	onReader: (reader: UmadumpReader | null) => void
	/** A read the API answered 401: the watch stops. */
	onUnauthorized: () => void
}
