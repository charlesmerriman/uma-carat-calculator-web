/**
 * The umadump folder the whole of /app watches: which folder, whether the
 * browser still grants it, which readers are on, and Start, Resume and Stop.
 * UmadumpWatchProvider.tsx (in AppShell) opens it for the account signed in;
 * any page reads it with `useUmadumpWatch()`. The reading itself is a chunk of
 * its own (WatchRunner.tsx), loaded only while there is something to watch.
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
 * a reader. A new watch turns on every reader there is.
 *
 * THE TWO OLD FOLDERS (each page kept its own until 2026-12-22)
 *   uma-trials-match-folder   becomes the record above with only Team Trials
 *                             on, and goes. It never said whose it was, so an
 *                             account the device's last match belongs to
 *                             somebody else than doesn't take it.
 *   uma-runs-replay-folder    CM Runs' own watch still uses it
 *                             (hooks/useReplayWatch.ts): never written, never
 *                             removed here, and never turns Team Trials on by
 *                             itself. Pressing Team Trials' button takes that
 *                             folder without a second picker when it is granted
 *                             and holds the matches.
 * WITH BOTH, Team Trials' folder is the shared one and CM Runs' stays beside
 * it. What the CM Runs reader (PR 2) does with its key: with no record here,
 * its folder becomes the record with only CM Runs on. With one, it turns CM
 * Runs on in it, and which folder is kept is the one that holds both kinds of
 * file (a player may have picked `team_stadium` itself for one and umadump's
 * own folder for the other); if neither does, the record's folder stays.
 */

import { useSyncExternalStore } from "react"
import { get, set } from "idb-keyval"
import {
	TRIALS_FOLDER_KEY, askForFolder, canWatchFolder, folderPermission, forgetFolder, savedFolder, teamStadiumFolderOf, type DirectoryHandle,
} from "../replayFolder"
import { matchKeptForAnother } from "../trialsMatchStore"
import { READER_KEYS, type ReaderKey, type WatchMemory } from "./reader"
import { connectTabs, onTabs, tellTabs } from "./tabs"

export const WATCH_KEY = "uma-umadump-watch"

type ReaderSwitches = Partial<Record<ReaderKey, boolean>>

/** The record in IndexedDB. */
export interface KeptWatch {
	/** The account's handle. */
	owner: string
	folder: DirectoryHandle
	readers: ReaderSwitches
}

export type WatchState = "off" | "needs-grant" | "watching"

export interface WatchSnapshot {
	state: WatchState
	folder: DirectoryHandle | null
	readers: ReaderSwitches
	/** What each reader has settled, from this folder's start in this tab. */
	memory: WatchMemory
}

const OFF: WatchSnapshot = { state: "off", folder: null, readers: {}, memory: new Map() }

interface Session {
	owner: string
	runsFolder: DirectoryHandle | null
	/** Only the latest of these counts: two messages can land together, or a press while the record is read. */
	round: number
}

let snapshot = OFF
/** The account the store is open for, and CM Runs' folder when Start may take it. */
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
const getServerSnapshot = () => OFF

/** The account's record, moving Team Trials' old folder into one the first time. */
async function keptWatch(owner: string): Promise<KeptWatch | null> {
	const kept = await get<KeptWatch>(WATCH_KEY).catch(() => undefined)
	if (kept) return kept.owner === owner ? kept : null
	const folder = await savedFolder(TRIALS_FOLDER_KEY)
	if (!folder || matchKeptForAnother(owner)) return null
	const moved: KeptWatch = { owner, folder, readers: { teamTrials: true } }
	try {
		await set(WATCH_KEY, moved)
		await forgetFolder(TRIALS_FOLDER_KEY)
		// Another tab may have looked between the two.
		tellTabs({ kind: "changed" })
	} catch {
		// Storage full: the old key is still there for the next visit.
	}
	return moved
}

/** CM Runs' folder, when it is granted and holds the matches. */
async function runsFolderWithMatches(): Promise<DirectoryHandle | null> {
	const folder = await savedFolder()
	return folder && (await folderPermission(folder)) === "granted" && (await teamStadiumFolderOf(folder)) ? folder : null
}

/** Open the store for the account signed in; returns what closes it (sign-out, another account, leaving /app). */
export function openWatch(owner: string): () => void {
	const mine: Session = { owner, runsFolder: null, round: 0 }
	session = mine
	const load = async () => {
		const turn = ++mine.round
		const latest = () => session === mine && turn === mine.round
		const kept = await keptWatch(owner)
		const permission = kept ? await folderPermission(kept.folder) : null
		if (!latest()) return
		if (kept) {
			const { folder, readers } = kept
			update({ state: permission === "granted" ? "watching" : "needs-grant", folder, readers, memory: snapshot.folder ? snapshot.memory : new Map() })
			return
		}
		// Stopped in another tab.
		if (snapshot !== OFF) update(OFF)
		// Looked up now, not on the press: the picker must open while the click
		// still counts as one (browsers allow it only for a few seconds).
		const runs = await runsFolderWithMatches()
		if (latest()) mine.runsFolder = runs
	}
	const disconnect = connectTabs()
	const unhear = onTabs((message) => {
		if (message.kind === "changed") void load()
	})
	void load()
	return () => {
		unhear()
		disconnect()
		if (session !== mine) return
		session = null
		update(OFF)
	}
}

function begin(mine: Session, folder: DirectoryHandle): void {
	mine.round += 1
	const { owner } = mine
	const readers: ReaderSwitches = Object.fromEntries(READER_KEYS.map((key) => [key, true]))
	update({ state: "watching", folder, readers, memory: new Map() })
	const kept: KeptWatch = { owner, folder, readers }
	// Storage blocked: it works for this visit, in this tab only.
	void set(WATCH_KEY, kept).then(() => tellTabs({ kind: "changed" }), () => undefined)
}

/** From a click: the browser opens its picker only then. */
function start(): void {
	const mine = session
	if (!mine) return
	if (mine.runsFolder) {
		begin(mine, mine.runsFolder)
		return
	}
	void askForFolder().then((picked) => {
		// Signed out, or another account, while the picker was open.
		if (picked && session === mine) begin(mine, picked)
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
	// Watch again opens the picker: a player who stopped may want another folder.
	if (session) {
		session.runsFolder = null
		session.round += 1
	}
	update(OFF)
	void forgetFolder(WATCH_KEY).then(() => tellTabs({ kind: "changed" }))
}

/** The grant was taken back, or the folder went away: one click asks again. */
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
	/** The folder the player picked, by its own name; null with none. */
	folderName: string | null
	start: () => void
	/** Ask the browser again (it needs the click). */
	regrant: () => void
	stop: () => void
}

/** The shared watch, for a page's button. */
export function useUmadumpWatch(): UmadumpWatch {
	const supported = useSyncExternalStore(noSubscription, canWatchFolder, () => false)
	const { state, folder } = useWatchSnapshot()
	return { supported, state, folderName: folder?.name ?? null, start, regrant, stop }
}
