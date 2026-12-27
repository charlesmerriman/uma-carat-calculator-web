/**
 * Reading umadump's folder (notes/cm-runs-plan-2.md, PR 6): Chrome
 * and Edge's File System Access API, which lets a page read a folder the
 * player picks. Firefox and Safari don't have it, so the button isn't drawn
 * there (canWatchFolder, read in an effect, never at render: /app is
 * prerendered).
 *
 * The folder's handle isn't JSON, so it can't go in localStorage; it is kept
 * in IndexedDB through idb-keyval, a tiny get/set over it, per device. On a
 * later visit, queryPermission says whether the browser kept the grant ("Allow
 * on every visit"); if not, one click re-grants (requestPermission needs the
 * click).
 *
 * Only reads, and only the folder picked: nothing is written to the player's
 * disk.
 *
 * One watch uses it, the app's (services/umadumpWatch/), which keeps the folder
 * in a record of its own. The two keys below are where Team Trials and CM Runs
 * each kept a folder before it; it moves them (watchStore.ts).
 */

import { del, get } from "idb-keyval"

/** A folder, as much of FileSystemDirectoryHandle as this uses (not in TypeScript's DOM lib). */
export interface DirectoryHandle {
	kind: "directory"
	name: string
	getDirectoryHandle(name: string): Promise<DirectoryHandle>
	getFileHandle(name: string): Promise<FileHandle>
	values(): AsyncIterable<DirectoryHandle | FileHandle>
	queryPermission?(options: { mode: "read" }): Promise<PermissionState>
	requestPermission?(options: { mode: "read" }): Promise<PermissionState>
}

export interface FileHandle {
	kind: "file"
	name: string
	getFile(): Promise<File>
}

export const RUNS_FOLDER_KEY = "uma-runs-replay-folder"
export const TRIALS_FOLDER_KEY = "uma-trials-match-folder"

/** Whether this browser can watch a folder (Chrome and Edge). Call it in an effect or a handler. */
export function canWatchFolder(): boolean {
	return typeof window !== "undefined" && "showDirectoryPicker" in window
}

/** The player picks the folder (umadump's, or the replay folder inside it). Null when they cancel. */
export async function askForFolder(): Promise<DirectoryHandle | null> {
	const picker = (window as unknown as { showDirectoryPicker(options: object): Promise<DirectoryHandle> }).showDirectoryPicker
	try {
		return await picker({ id: "umadump", mode: "read" })
	} catch {
		// The player closed the picker, or picked a system folder such as
		// C:\Windows. Chrome refuses that one in a window of its own that offers
		// another folder, and closing it reaches the page as the very same
		// AbortError (Chromium's DidVerifySensitiveDirectoryAccess), so the page
		// can't tell the two apart and says nothing.
		return null
	}
}

/** The folder picked on an earlier visit, or null. */
export async function savedFolder(key: string): Promise<DirectoryHandle | null> {
	try {
		return (await get<DirectoryHandle>(key)) ?? null
	} catch {
		return null
	}
}

export async function forgetFolder(key: string): Promise<void> {
	await del(key).catch(() => undefined)
}

/** Whether the page may read the folder; with `ask`, the browser asks the player (needs a click). */
export async function folderPermission(handle: DirectoryHandle, ask = false): Promise<PermissionState> {
	try {
		const check = ask ? handle.requestPermission : handle.queryPermission
		return check ? await check.call(handle, { mode: "read" }) : "granted"
	} catch {
		return "denied"
	}
}

/**
 * One of umadump's replay folders, whichever folder was picked: umadump's own
 * (it's in `race_replays`; owner's files, 2026-11-25), `race_replays` or an
 * older layout, or the replay folder itself. Null when the picked folder does
 * not hold it: someone who picked `champions_race` has nothing above it the
 * page may read, and umadump makes a folder only with its first file. Looked
 * up on every read for that reason.
 */
async function replayFolder(picked: DirectoryHandle, name: string): Promise<DirectoryHandle | null> {
	if (picked.name === name) return picked
	for (const path of [["race_replays", name], [name]]) {
		try {
			let folder = picked
			for (const step of path) folder = await folder.getDirectoryHandle(step)
			return folder
		} catch {
			// Not this layout: try the next.
		}
	}
	return null
}

/** Where the Champions Meeting replays are, or null. */
export const championsFolderOf = (picked: DirectoryHandle) => replayFolder(picked, "champions_race")

/** Where the Team Trials matches are, or null (beside `champions_race`; owner's files, 2026-12-11). */
export const teamStadiumFolderOf = (picked: DirectoryHandle) => replayFolder(picked, "team_stadium")

/** What umadump keeps the veterans, the umas and the support cards in, beside its replay folders. */
export const COLLECTION_FILES = { "trained_chara_data.json": "veterans", "card_data.json": "umas", "support_card_data.json": "support_cards" } as const

/**
 * The picked folder with only the Collection's files in it, or null when it has
 * none. Asked for by name and never listed: umadump run as administrator writes
 * beside thousands of files in C:\Windows\System32, and the watch looks every
 * ten seconds.
 */
export const collectionFolderOf = (picked: DirectoryHandle) => onlyFiles(picked, Object.keys(COLLECTION_FILES))

async function onlyFiles(picked: DirectoryHandle, wanted: string[]): Promise<DirectoryHandle | null> {
	const files = (await Promise.all(wanted.map((name) => picked.getFileHandle(name).catch(() => null)))).filter((file) => file !== null)
	if (files.length === 0) return null
	return {
		kind: "directory",
		name: picked.name,
		getDirectoryHandle: (name) => picked.getDirectoryHandle(name),
		getFileHandle: (name) => picked.getFileHandle(name),
		values: async function* () {
			yield* files
		},
	}
}

const GACHA_FOLDER = "gacha_history"
const GACHA_FILE = "gacha_history.json"

/**
 * The folder of the player's gacha history with only that file in it, or null.
 * umadump keeps one for each game account, `gacha_history/<account id>/`, and
 * the folder's name is the only thing that says whose pulls they are. So: the
 * known account's; with none known the only one there is; two, and it can't say.
 * `gacha_history` itself may be what the player picked.
 */
export async function gachaFolderOf(picked: DirectoryHandle, account: number | null): Promise<DirectoryHandle | null> {
	const all = picked.name === GACHA_FOLDER ? picked : await picked.getDirectoryHandle(GACHA_FOLDER).catch(() => null)
	if (!all) return null
	let mine: DirectoryHandle | null = null
	if (account !== null) mine = await all.getDirectoryHandle(String(account)).catch(() => null)
	else {
		const folders: DirectoryHandle[] = []
		for await (const entry of all.values()) if (entry.kind === "directory") folders.push(entry)
		if (folders.length === 1) mine = folders[0]
	}
	return mine && onlyFiles(mine, [GACHA_FILE])
}

/** Those files as they are now, for the import panel. Empty when the page may not read the folder. */
export async function collectionFiles(picked: DirectoryHandle): Promise<File[]> {
	const folder = await collectionFolderOf(picked)
	return folder ? listReplayFiles(folder).catch(() => []) : []
}

/**
 * The folder's .json entries, unopened. A caller that can tell a new file by
 * its name alone (Team Trials' stamped names) opens only those: a folder of
 * a few hundred matches costs one listing a poll, not a few hundred opens.
 */
export async function listJsonEntries(folder: DirectoryHandle): Promise<FileHandle[]> {
	const entries: FileHandle[] = []
	for await (const entry of folder.values()) {
		if (entry.kind === "file" && entry.name.toLowerCase().endsWith(".json")) entries.push(entry)
	}
	return entries
}

/** The folder's .json files, with their modified times. Opening a File's text is the caller's (only new ones need it). */
export async function listReplayFiles(folder: DirectoryHandle): Promise<File[]> {
	return Promise.all((await listJsonEntries(folder)).map((entry) => entry.getFile()))
}
