/**
 * What a feature tells the umadump watch (notes/umadump-watch-plan.md): which
 * of the folder's files it wants, how to read one, and what to do with what
 * was read. The watch (pollFolder.ts) owns the rest: the folder, the grant,
 * the timer, opening each file once, a file not whole yet, retries after a
 * failed save, the error notice, and stopping.
 *
 * ADDING A READER: a key in READER_KEYS, a component in WatchRunner.tsx's
 * READERS that loads what it needs with its own hooks and hands over a
 * UmadumpReader (null until it has loaded), who may use it in openReaders.ts,
 * and its name in the panel (components/umadump/UmadumpPanel.tsx). A reader's
 * component draws nothing. It is mounted only in the tab that holds the watch.
 * What the player should see of it, in every tab, goes through `report`
 * (watchStatus.ts): the last thing saved, and the one line that waits for them.
 * Anything else a page must draw goes in a store of the feature's own, as Train
 * next's match does (trialsMatchStore.ts).
 *
 * WHOSE FILES. Before any reader looks, the watch makes sure the folder is the
 * game account the Collection holds (accountCheck.ts); while it isn't, no reader
 * is run and `still()` is false. A reader still compares each file that names
 * its account with the `account` it is handed: another account's matches and
 * replays stay in the folder after a pause.
 *
 * THE THREE THIS WAS SHAPED FOR (the fourth, Pulls, is the Collection's column
 * with one small file, nothing to ask and nothing removed: PullsReader.tsx)
 *
 *              Team Trials            CM Runs                 Collection
 *   folderOf   team_stadium           champions_race          the picked folder, down to
 *                                                             the three files by name
 *   wants      stamped names the      every name              all of them
 *              account lacks
 *   rewritten  no: a name is a match  no: a name is a race    yes: umadump writes the
 *                                                             same file again
 *   parse      on the page            on the page             in a worker: 3.5 MB
 *   round      none                   none                    "Ask first", and an account
 *                                                             that changed under the line
 *   read       the match, or null     the race, or null       the list's name, or null
 *   take       store it, name it      a file there before the compare with the account;
 *                                     watch: "needs a look",  raise the one waiting line,
 *                                     never saved. New: save  or save it, or hold it back
 *                                                             ({ again }) and save later
 *   options    none                   none                    "Ask first"
 */

import type { DirectoryHandle } from "../replayFolder"
import type { ReaderReport } from "./watchStatus"

/** Every reader there is, in the order the panel lists them. */
export const READER_KEYS = ["teamTrials", "cmRuns", "collection", "pulls"] as const
export type ReaderKey = (typeof READER_KEYS)[number]

/** The first pause after a failed save (pollFolder.ts doubles it). */
export const RETRY_MS = 60_000

/** The least time between two saves of a file umadump keeps rewriting. */
export const SPACING_MS = 5 * 60_000

/** After a read that failed (offline, the worker's script), when such a reader looks again. */
export const LOAD_RETRY_MS = 60_000

/**
 * What a player chose for one reader besides on or off, by name (Collection's
 * "Ask first"). Kept in the watch's record beside the switches and the same in
 * every tab (watchStore.ts, `setOption`). One not stored is `undefined`, so the
 * reader decides what a player who never touched it gets.
 */
export type ReaderOptions = Readonly<Record<string, boolean | undefined>>

/**
 * A change held back: nothing is settled, nothing is said, and after `again`
 * milliseconds the watch opens the files anew. So a save that waits goes out
 * with what they hold then, never with what was read before the wait.
 */
export interface HeldBack {
	again: number
}

/** Names the watch has settled this visit. */
export type SettledNames = Pick<ReadonlySet<string>, "has">

export interface UmadumpReader<Item = unknown> {
	/**
	 * Where this reader's files are inside the picked folder, looked up on every look. Null while they aren't there.
	 * `account`: the known game account, for files that say whose they are only by their folder's name.
	 */
	folderOf: (picked: DirectoryHandle, account: number | null) => Promise<DirectoryHandle | null>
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
	/**
	 * Whether a file is worth opening, from its time and size. One turned down
	 * here is never read. `before`: it was there when the watch began. Left
	 * out: every file is.
	 */
	opens?: (file: File, before: boolean) => boolean
	/**
	 * Turn the file into what `read` gets, for one too large for JSON.parse on
	 * the page: a worker does it. Throws while the file isn't whole yet. Left
	 * out: the watch parses it.
	 */
	parse?: (file: File) => Promise<unknown>
	/**
	 * One whole file. Null when it isn't one of the player's: it is not opened
	 * again (see `basis`; a change of `account` starts every reader over).
	 */
	read: (json: unknown, file: File, account: number | null) => Promise<Item | null>
	/**
	 * Told apart by this, the files `read` turned down are read again when it
	 * changes. Team Trials: the veterans' game ids, since a match is "not
	 * theirs" until their Collection holds its runners.
	 */
	basis?: string
	/**
	 * Told apart by this, EVERY file is opened again when it changes, at once and
	 * without waiting out a pause: what was settled was settled for another case.
	 * The Collection: "Ask first" turned off saves what was only told of.
	 */
	round?: string
	/**
	 * What this look read, never empty. `first` is true on the first look that
	 * found this reader's folder: those files were there before the watch.
	 * Resolved, every file is settled, unless it resolves to `HeldBack`. A reader
	 * that saves throws what the save threw, and the watch settles the files,
	 * tries again later or stops. A file settled earlier isn't in `items` again:
	 * a reader that needs several together keeps the rest in `kept`.
	 */
	take: (items: Item[], look: Look) => Promise<void | HeldBack>
	/** The error notice when a save fails without a sentence of the API's own. */
	unsaved: string
}

export interface Look {
	/** The first look that found this reader's folder: every file was there before the watch. */
	first: boolean
	/** The file names there on that first look. Still right when a save is tried again, or a file rewritten. */
	before: SettledNames
	/**
	 * Whether this may still save: signed in as before, the folder this account's, and the reader still on.
	 * The watch asks right before `take`; a reader that waits for anything
	 * between then and its save asks again.
	 */
	still: () => boolean
	/** The game account the files are from, null while nothing says. Compared, never kept or sent. */
	account: number | null
}

/** What the watch remembers of one reader while a folder is watched (a dropped and renewed grant included). */
export interface ReaderMemory {
	/** Taken, or refused by the API: by name, or by name and time for `rewritten`. */
	settled: Set<string>
	/** Read, and not the player's. */
	turnedDown: Set<string>
	/** Files that weren't whole, by name: their time and size then. Opened again only once those move. */
	unfinished: Map<string, string>
	basis: string | undefined
	round: string | undefined
	/** The file names on the first look that found the reader's folder; null until then. */
	before: ReadonlySet<string> | null
	/** The reader's own (`ReaderProps.kept`). */
	own: Kept
	/** One error notice until a save goes through. */
	failed: boolean
	/** After a failed save, or a change held back: no look before `retryAt`. `wait`: the next pause after a failure. */
	retryAt: number
	wait: number
}

export type WatchMemory = Map<ReaderKey, ReaderMemory>

/** A place for what a reader must remember exactly as long as the watch remembers its files. */
export interface Kept {
	current: unknown
}

/** One reader's memory, made the first time it is asked for. Deleting it starts that reader over. */
export function memoryOf(memory: WatchMemory, key: ReaderKey): ReaderMemory {
	let mine = memory.get(key)
	if (!mine) {
		mine = { settled: new Set(), turnedDown: new Set(), unfinished: new Map(), basis: undefined, round: undefined, before: null, own: { current: null }, failed: false, retryAt: 0, wait: RETRY_MS }
		memory.set(key, mine)
	}
	return mine
}

export interface ReaderProps {
	/** The account's handle. */
	owner: string
	/** The reader, or null while what it needs is loading. */
	onReader: (reader: UmadumpReader | null) => void
	/**
	 * The reader's own memory. It outlives the component: a dropped grant
	 * unmounts the reader, and the files read before it are not read again.
	 */
	kept: Kept
	/** What the player chose for this reader; a change renders it again. */
	options: ReaderOptions
	/** What the panel, the menu row and the pages' buttons say of this reader. */
	report: ReaderReport
	/** A read the API answered 401: the watch stops. */
	onUnauthorized: () => void
}
