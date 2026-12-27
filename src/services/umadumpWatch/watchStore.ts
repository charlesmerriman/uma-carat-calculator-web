/**
 * The umadump folder the whole of /app watches: which folder, whether the
 * browser still grants it, which readers are on, and Start, Resume, Stop and
 * the switches. UmadumpWatchProvider.tsx (in AppShell) opens it for the account
 * signed in; the panel drives it with `useUmadumpWatch()`. The reading itself is
 * a chunk of its own (WatchRunner.tsx), loaded only while there is something to
 * watch. What each reader has been doing is watchStatus.ts.
 *
 * An external store, like rankingsPinStore.ts: /app is prerendered, so the
 * server snapshot is "off" and nothing here touches the browser until the
 * provider's effect.
 *
 * WHAT IS KEPT, on the device, in IndexedDB (a folder's handle isn't JSON):
 * one record with the folder, the readers that are on, and whose it is. Another
 * account signing in on this browser is never watched for: the record is left
 * as it is and the watch reads as off until that account starts its own, which
 * replaces it. A reader with no entry in `readers` is OFF: a player watching
 * for one feature never starts saving another's files because the site gained
 * a reader, or because one opened to their account. A new watch turns on what
 * the player left on in the panel, out of the readers open to them then.
 *
 * A READER'S OPTIONS (`setOption`) are kept beside the switches, by the same
 * rules but one: changing one starts nothing over.
 *
 * A SWITCH TURNED ON IS A START. That reader's memory goes, so files that came
 * while it was off were "there before" and CM Runs never saves them on its own.
 *
 * WHAT THE COLLECTION KEEPS (`CollectionMarks`) is in the record too: a reload
 * must not tell the same news twice, nor save again inside five minutes. So is
 * what the Pulls reader keeps (`PullMarks`).
 *
 * A SECOND GAME ACCOUNT (accountCheck.ts, AccountQuestion.tsx). The record keeps
 * what the player answered (`Accounts`), so no reload and no other tab asks it
 * again, and an overwrite until all of it is saved, so a tab closed halfway
 * finishes it on the next visit. An account is named by a hash, never by its id.
 *
 * THE TWO OLD FOLDERS (each page kept its own until 2026-12-22)
 *   uma-trials-match-folder   Team Trials'
 *   uma-runs-replay-folder    CM Runs'
 * Either one becomes the record above with only its own reader on, and goes.
 * Neither said whose it was, so an account the device's last match belongs to
 * somebody else than doesn't take them, and nor does one while another
 * account's record is here: they wait for that account.
 * WITH BOTH (or one beside a record), both readers are on, and the folder kept
 * is the one that holds both kinds of file: a player may have picked
 * `team_stadium` itself for one and umadump's own folder for the other. If
 * neither does, or the browser won't say without a click, the record's stays
 * (Team Trials' when there is no record).
 */

import { useSyncExternalStore } from "react"
import { get, set, update as change } from "idb-keyval"
import {
	RUNS_FOLDER_KEY, TRIALS_FOLDER_KEY, askForFolder, canWatchFolder, championsFolderOf, folderPermission, forgetFolder, savedFolder,
	teamStadiumFolderOf, type DirectoryHandle,
} from "../replayFolder"
import { matchKeptForAnother } from "../trialsMatchStore"
import { READER_KEYS, type ReaderKey, type ReaderOptions, type WatchMemory } from "./reader"
import { connectTabs, onTabs, tellTabs } from "./tabs"
import { followStatus, forgetStatus } from "./watchStatus"
import type { ExportKind } from "../../utils/gameImport/umadumpRoster"

export const WATCH_KEY = "uma-umadump-watch"

type ReaderSwitches = Partial<Record<ReaderKey, boolean>>
export type WatchOptions = Partial<Record<ReaderKey, ReaderOptions>>

/** What the Collection's reader remembers on the device, whichever tab watches. */
export interface CollectionMarks {
	/** The veterans (`import_key`) left unticked in an import: no news, and left out of a save by itself. */
	unticked: number[]
	/** By file, the contents last told of, and last saved (collectionDiff.ts, `contentKey`). */
	told: Partial<Record<ExportKind, string>>
	saved: Partial<Record<ExportKind, string>>
	/** When a save by itself last went out, whatever came of it. */
	sentAt: number
}

/** What the Pulls reader remembers on the device, whichever tab watches. */
export interface PullMarks {
	/** The contents last sent (collectionWork.ts, `pulls`). */
	saved: string | null
	/** When a save last went out, whatever came of it. */
	sentAt: number
	/** The Collection became another game account's: pulls saved before that aren't this one's. */
	replaced: boolean
}

/** What the player answered about other game accounts, each by its hash (utils/gameImport/gameAccount.ts, `accountKey`). */
export interface Accounts {
	/** Answered "a different account": the watch pauses for these without asking. */
	different: string[]
	/** Asked about and backed out of: not asked again until the watch has run in between. */
	asked: string | null
	/** To be overwritten with. `at`: when they last pressed, so a press after a failure is a new one. */
	replacing: { key: string; at: number } | null
}

/** The record in IndexedDB. */
export interface KeptWatch {
	/** The account's handle. */
	owner: string
	folder: DirectoryHandle
	readers: ReaderSwitches
	/** Missing while no reader has one stored. */
	options?: WatchOptions
	collection?: CollectionMarks
	pulls?: PullMarks
	accounts?: Accounts
	/** When it was started: tells one start's memory from the next. Missing in a record moved from an old folder. */
	started?: number
}

export type WatchState = "off" | "needs-grant" | "watching"

export interface WatchSnapshot {
	state: WatchState
	/** The record has been read: until then "off" only means "not known yet". */
	known: boolean
	folder: DirectoryHandle | null
	readers: ReaderSwitches
	options: WatchOptions
	collection: CollectionMarks
	pulls: PullMarks
	accounts: Accounts
	started: number
	/** What each reader has settled, from this folder's start in this tab. */
	memory: WatchMemory
}

const NO_MARKS: CollectionMarks = { unticked: [], told: {}, saved: {}, sentAt: 0 }
const NO_PULL_MARKS: PullMarks = { saved: null, sentAt: 0, replaced: false }
const NO_ACCOUNTS: Accounts = { different: [], asked: null, replacing: null }
const UNKNOWN: WatchSnapshot = { state: "off", known: false, folder: null, readers: {}, options: {}, collection: NO_MARKS, pulls: NO_PULL_MARKS, accounts: NO_ACCOUNTS, started: 0, memory: new Map() }
const OFF: WatchSnapshot = { ...UNKNOWN, known: true }

interface Session {
	owner: string
	/** Only the latest of these counts: two messages can land together, or a press while the record is read. */
	round: number
	/** How often this tab changed the Collection's or the pulls' marks: a record read meanwhile has the older ones. */
	marks: number
}

let snapshot = UNKNOWN
/** The account the store is open for. */
let session: Session | null = null
const listeners = new Set<() => void>()

function update(next: WatchSnapshot): void {
	snapshot = next
	listeners.forEach((listener) => listener())
}

const subscribe = (listener: () => void) => {
	listeners.add(listener)
	return () => {
		listeners.delete(listener)
	}
}
const getSnapshot = () => snapshot
const getServerSnapshot = () => UNKNOWN

/** Whether a folder the browser grants holds both kinds of file. */
async function holdsBoth(folder: DirectoryHandle): Promise<boolean> {
	return (await folderPermission(folder)) === "granted" && (await teamStadiumFolderOf(folder)) !== null && (await championsFolderOf(folder)) !== null
}

/** The account's record, moving the two old folders into it the first time. */
async function keptWatch(owner: string): Promise<KeptWatch | null> {
	const kept = await get<KeptWatch>(WATCH_KEY).catch(() => undefined)
	if (kept && kept.owner !== owner) return null
	const runs = await savedFolder(RUNS_FOLDER_KEY)
	const trials = kept ? null : await savedFolder(TRIALS_FOLDER_KEY)
	if (!runs && !trials) return kept ?? null
	if (!kept && matchKeptForAnother(owner)) return null
	const had: KeptWatch | null = kept ?? (trials ? { owner, folder: trials, readers: { teamTrials: true } } : null)
	let moved = had
	if (runs) {
		const folder = had && ((await holdsBoth(had.folder)) || !(await holdsBoth(runs))) ? had.folder : runs
		moved = { ...had, owner, folder, readers: { ...had?.readers, cmRuns: true } }
	}
	try {
		await set(WATCH_KEY, moved)
		await forgetFolder(TRIALS_FOLDER_KEY)
		await forgetFolder(RUNS_FOLDER_KEY)
		// Another tab may have looked between the two.
		tellTabs({ kind: "changed" })
	} catch {
		// Storage full: the old keys are still there for the next visit.
	}
	return moved
}

/** Those switched on or off start over: their memory, and what was said of them. */
function startOver(memory: WatchMemory, keys: ReaderKey[]): void {
	for (const key of keys) memory.delete(key)
	forgetStatus(keys)
}

/** Open the store for the account signed in; returns what closes it (sign-out, another account, leaving /app). */
export function openWatch(owner: string): () => void {
	const mine: Session = { owner, round: 0, marks: 0 }
	session = mine
	const load = async () => {
		const turn = ++mine.round
		const { marks } = mine
		const latest = () => session === mine && turn === mine.round
		const kept = await keptWatch(owner)
		const permission = kept ? await folderPermission(kept.folder) : null
		if (!latest()) return
		if (kept) {
			const { folder, readers, options = {}, collection = NO_MARKS, pulls = NO_PULL_MARKS, accounts = NO_ACCOUNTS, started = 0 } = kept
			const same = snapshot.folder !== null && snapshot.started === started
			const newest = same && mine.marks !== marks ? { collection: snapshot.collection, pulls: snapshot.pulls } : { collection, pulls }
			// Switched in another tab: this one may be the tab that watches.
			if (same) startOver(snapshot.memory, READER_KEYS.filter((key) => Boolean(readers[key]) !== Boolean(snapshot.readers[key])))
			else if (snapshot.folder) forgetStatus()
			update({ state: permission === "granted" ? "watching" : "needs-grant", known: true, folder, readers, options, ...newest, accounts, started, memory: same ? snapshot.memory : new Map() })
			return
		}
		// Nothing kept, or stopped in another tab.
		if (snapshot !== OFF) {
			forgetStatus()
			update(OFF)
		}
	}
	const disconnect = connectTabs()
	const unhear = onTabs((message) => {
		if (message.kind === "changed") void load()
	})
	const unfollow = followStatus(owner)
	void load()
	return () => {
		unfollow()
		unhear()
		disconnect()
		if (session !== mine) return
		session = null
		update(UNKNOWN)
	}
}

function begin(mine: Session, folder: DirectoryHandle, on: readonly ReaderKey[], options: WatchOptions): void {
	mine.round += 1
	const { owner } = mine
	const readers: ReaderSwitches = Object.fromEntries(on.map((key) => [key, true]))
	const started = Date.now()
	forgetStatus()
	update({ ...OFF, state: "watching", folder, readers, options, started, memory: new Map() })
	const kept: KeptWatch = { owner, folder, readers, options, started }
	// Storage blocked: it works for this visit, in this tab only.
	void set(WATCH_KEY, kept).then(() => tellTabs({ kind: "changed" }), () => undefined)
}

/** From a click, with the readers to turn on and their options: the browser opens its picker only then. */
function start(on: readonly ReaderKey[], options: WatchOptions = {}): void {
	const mine = session
	if (!mine) return
	void askForFolder().then((picked) => {
		// Signed out, or another account, while the picker was open.
		if (picked && session === mine) begin(mine, picked, on, options)
	})
}

/** From a click: ask the browser for the kept folder again. */
function regrant(): void {
	const { folder } = snapshot
	if (!folder) return
	void folderPermission(folder, true).then((permission) => {
		if (permission !== "granted" || snapshot.folder !== folder) return
		update({ ...snapshot, state: "watching" })
		tellTabs({ kind: "changed" })
	})
}

/** Forget the folder, on this device and in every tab. */
function stop(): void {
	if (session) session.round += 1
	forgetStatus()
	update(OFF)
	// The old keys too, should they still be here: one left behind would start the watch again.
	void Promise.all([WATCH_KEY, TRIALS_FOLDER_KEY, RUNS_FOLDER_KEY].map(forgetFolder)).then(() => tellTabs({ kind: "changed" }))
}

/** Turn one reader on or off, on this device and in every tab. */
function switchReader(key: ReaderKey, on: boolean): void {
	const mine = session
	if (!mine || !snapshot.folder || Boolean(snapshot.readers[key]) === on) return
	mine.round += 1
	startOver(snapshot.memory, [key])
	update({ ...snapshot, readers: { ...snapshot.readers, [key]: on } })
	rewrite(mine, (kept) => ({ ...kept, readers: { ...kept.readers, [key]: on } }))
	// A start: what the files say counts as news again. The spacing between saves doesn't start over.
	if (key === "collection" && on) markCollection((marks) => ({ ...marks, told: {}, saved: {} }))
	if (key === "pulls" && on) markPulls((marks) => ({ ...marks, saved: null }))
}

/** Change what the Collection's reader remembers, on this device and in every tab. */
export function markCollection(next: (marks: CollectionMarks) => CollectionMarks): void {
	const mine = session
	if (!mine || !snapshot.folder) return
	mine.marks += 1
	update({ ...snapshot, collection: next(snapshot.collection) })
	rewrite(mine, (kept) => ({ ...kept, collection: next(kept.collection ?? NO_MARKS) }))
}

/** The same for the Pulls reader. */
export function markPulls(next: (marks: PullMarks) => PullMarks): void {
	const mine = session
	if (!mine || !snapshot.folder) return
	mine.marks += 1
	update({ ...snapshot, pulls: next(snapshot.pulls) })
	rewrite(mine, (kept) => ({ ...kept, pulls: next(kept.pulls ?? NO_PULL_MARKS) }))
}

/**
 * The import panel saved. Whoever was left unticked stays left out until ticked
 * again; one the files didn't hold keeps the answer she had (a hand import may
 * be of an older file). `saved` is what the watch's own review held.
 * `replaced`: it is another game account's now, so nobody left out before counts.
 */
export function noteImport({ ticked, unticked = [], saved, replaced = false }: {
	ticked?: ReadonlySet<number>
	unticked?: number[]
	saved?: CollectionMarks["saved"]
	replaced?: boolean
}): void {
	markCollection((marks) => ({
		...marks,
		unticked: [...new Set([...(replaced ? [] : marks.unticked).filter((key) => !ticked?.has(key)), ...unticked])],
		saved: { ...marks.saved, ...saved },
	}))
	if (replaced) markPulls((marks) => ({ ...marks, replaced: true }))
}

/** Set one of a reader's options, on this device and in every tab. Its memory stays: only what it does next changes. */
function setOption(key: ReaderKey, name: string, on: boolean): void {
	const mine = session
	if (!mine || !snapshot.folder) return
	mine.round += 1
	const withIt = (options: WatchOptions = {}): WatchOptions => ({ ...options, [key]: { ...options[key], [name]: on } })
	update({ ...snapshot, options: withIt(snapshot.options) })
	rewrite(mine, (kept) => ({ ...kept, options: withIt(kept.options) }))
}

/** Change what the player answered about other game accounts, on this device and in every tab. */
export function setAccounts(next: (was: Accounts) => Accounts): void {
	const mine = session
	if (!mine || !snapshot.folder) return
	mine.round += 1
	update({ ...snapshot, accounts: next(snapshot.accounts) })
	rewrite(mine, (kept) => ({ ...kept, accounts: next(kept.accounts ?? NO_ACCOUNTS) }))
}

/** Change the account's record, read and written in one step, so two tabs changing two things keep both. */
function rewrite(mine: Session, next: (kept: KeptWatch) => KeptWatch): void {
	void change<KeptWatch>(WATCH_KEY, (kept) => (kept?.owner === mine.owner ? next(kept) : kept) as KeptWatch).then(
		() => tellTabs({ kind: "changed" }),
		() => undefined
	)
}

/**
 * The grant was taken back, or the folder went away: one click asks again. The
 * other tabs aren't told: the lock this one lets go of passes to the next, which
 * finds out for itself. (Told, they would ask the browser, hear "granted" for a
 * folder that is gone, and hand it back and forth.)
 */
export function loseGrant(): void {
	if (snapshot.state === "watching") update({ ...snapshot, state: "needs-grant" })
}

/** The API no longer knows this sign-in: nothing more is read here. The folder stays kept for the account. */
export function haltWatch(): void {
	update(OFF)
}

/** The watch as it stands, for the provider and for code outside a component. */
export const watchSnapshot = getSnapshot
export const useWatchSnapshot = (): WatchSnapshot => useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot)

const noSubscription = () => () => {}

export interface UmadumpWatch {
	/** Chrome and Edge only; false on the server and in other browsers. */
	supported: boolean
	state: WatchState
	/** The kept folder has been looked up. */
	known: boolean
	/** The folder the player picked, by its own name; null with none. */
	folderName: string | null
	readers: ReaderSwitches
	options: WatchOptions
	/** Pick a folder and watch it with these readers on, and their options (it needs the click). */
	start: (on: readonly ReaderKey[], options?: WatchOptions) => void
	/** Ask the browser again (it needs the click). */
	regrant: () => void
	stop: () => void
	switchReader: (key: ReaderKey, on: boolean) => void
	setOption: (key: ReaderKey, name: string, on: boolean) => void
}

/** The shared watch, for the panel and the buttons that open it. */
export function useUmadumpWatch(): UmadumpWatch {
	const supported = useSyncExternalStore(noSubscription, canWatchFolder, () => false)
	const { state, known, folder, readers, options } = useWatchSnapshot()
	return { supported, state, known, folderName: folder?.name ?? null, readers, options, start, regrant, stop, switchReader, setOption }
}
