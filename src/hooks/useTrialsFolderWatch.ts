/**
 * Team Trials watching umadump's match folder (notes/team-trials-plan-2.md,
 * gated add-on "Watching the folder live", the owner's "very important").
 * umadump's daemon mode writes one `TT-<stamp>.json` per match while the game
 * runs; with the folder granted and the Team Trials page open, each new one
 * is read and stored on the account, and the board, its averages and the
 * Weekly log follow through the matches query.
 *
 * THE FOLDER IS THE PAGE'S OWN (services/replayFolder.ts, TRIALS_FOLDER_KEY).
 * Watching only ever starts from this page's button. A folder already granted
 * for CM Runs is reused by that press when it holds the matches (no second
 * picker), but CM Runs' grant alone never starts posting here, and each
 * page's Stop forgets only its own folder.
 *
 * THE POLL. There is no watch API, so the folder is listed every POLL_MS.
 * A hidden tab keeps polling, every HIDDEN_POLL_MS: players run the game in
 * front of the browser, so a covered tab is the normal case while matches
 * land. (Browsers throttle a background tab's timers to about once a minute
 * after a while, which is still prompt enough.) The tab coming back polls at
 * once. Names alone say which files are new (utils/teamTrialsWatch.ts); only
 * those are opened. Nothing on the save path waits for the tab to be visible
 * (useSaveTrialsMatches doesn't await its refetch for that reason), and
 * Sonner holds a hidden tab's notices until the player comes back.
 *   - A file that isn't whole JSON yet (umadump still writing it) is tried
 *     again next poll.
 *   - A file that reads but isn't one of the player's matches is settled
 *     (`done`) for this visit, so 400 KB isn't decoded every few seconds.
 *   - Read matches are stored in one request through useTrialsMatchFile
 *     (`storeWatched`), so the one counting path and its `counted` flag hold.
 *     They are settled once the server has them, and their moments count as
 *     stored until the list is read again (a copy of a file has the same
 *     stamp under another name).
 *   - A save the API refuses (a 4xx: the same reply would come every time)
 *     settles its files for this visit, so one bad file never blocks the
 *     matches after it. Any other failure (offline, a 5xx) is tried again
 *     after a pause that doubles, a minute to start, up to fifteen. One
 *     error notice until a save goes through.
 * One poll runs at a time (`busy`), so a slow save never overlaps the next.
 *
 * CATCH-UP. The first poll after the page opens (or after the watch starts)
 * stores every stamped file the account lacks, and says so in one notice.
 * Later polls name each new match. Catch-up counts each match into its week
 * like any read file, so a match typed in by hand (which leaves no match row)
 * and also in the folder counts twice in that week's tally; the "All new
 * matches" button has always done the same.
 *
 * Polls only once the stored list has loaded (`stored`): against a list not
 * read yet every file would look new.
 *
 * Chrome and Edge only; render-time code never touches `window` (`/app` is
 * prerendered), so support is read through useSyncExternalStore with a
 * server snapshot of false.
 */

import { useEffect, useRef, useState, useSyncExternalStore } from "react"
import { toast } from "sonner"
import { failureText } from "../services/galleryQueries"
import { HttpError } from "../services/queryClient"
import {
	TRIALS_FOLDER_KEY, canWatchFolder, folderPermission, forgetFolder, keepFolder, listJsonEntries, pickFolder, savedFolder,
	teamStadiumFolderOf, type DirectoryHandle,
} from "../services/replayFolder"
import { useTeamTrialsMatches } from "../services/teamTrialsQueries"
import type { TeamTrialsRules } from "../types/teamTrials"
import { matchFileTime, readTeamTrialsMatch, type TrialsMatch } from "../utils/gameImport/umadumpTeamTrials"
import { formatPoints } from "../utils/teamTrialsRating"
import { namesToOpen, storedMoments } from "../utils/teamTrialsWatch"
import { addedText } from "./useTrialsMatchFile"

/** A match takes minutes to play; ten seconds is prompt enough and costs one folder listing. */
export const POLL_MS = 10_000

/** While the tab is hidden: the player is in the game, and the browser slows timers there anyway. */
export const HIDDEN_POLL_MS = 30_000

/** The first pause after a failed save, and the longest (it doubles between). */
const RETRY_MS = 60_000
const RETRY_MAX_MS = 15 * 60_000

/** More new matches than this in one poll get one notice, not one each. */
const NAMED_AT_MOST = 3

const noSubscription = () => () => {}

export type TrialsWatchState = "off" | "needs-grant" | "watching"

export interface TrialsFolderWatch {
	/** Chrome and Edge only; false on the server and in other browsers. */
	supported: boolean
	state: TrialsWatchState
	/** The folder the player picked, by its own name; null with none. */
	folderName: string | null
	start: () => void
	/** Ask the browser again (it needs the click). */
	regrant: () => void
	stop: () => void
}

export function useTrialsFolderWatch({ rules, importKeys, store, enabled = true }: {
	rules: TeamTrialsRules
	/** The game's ids for the player's veterans: a file with none of them isn't theirs. */
	importKeys: ReadonlySet<number>
	/** useTrialsMatchFile's `storeWatched`. */
	store: (matches: TrialsMatch[]) => Promise<TrialsMatch[]>
	/**
	 * False for a guest: a watched match is stored on the account. Off, it
	 * reads as a browser that can't watch, so a folder an account picked on
	 * this device is never picked up again while signed out.
	 */
	enabled?: boolean
}): TrialsFolderWatch {
	const canWatch = useSyncExternalStore(noSubscription, canWatchFolder, () => false)
	const supported = enabled && canWatch
	const [folder, setFolder] = useState<DirectoryHandle | null>(null)
	const [state, setState] = useState<TrialsWatchState>("off")
	// Read here too (one cache with the planner's): the poll needs it whatever the page shows.
	const storedQuery = useTeamTrialsMatches(state === "watching")
	const stored = storedQuery.data?.matches
	// The poll reads the latest of these without restarting.
	const live = useRef({ rules, importKeys, store, stored })
	useEffect(() => {
		live.current = { rules, importKeys, store, stored }
	}, [rules, importKeys, store, stored])
	// File names this visit has settled, and whether the next poll is a catch-up.
	const done = useRef(new Set<string>())
	const catchingUp = useRef(true)
	// One error notice until a save goes through.
	const failed = useRef(false)
	// Moments posted this visit: stored, whether or not the list has been read again.
	const posted = useRef(new Set<number>())
	// After a failed save: no save before `at`, and the next pause.
	const retry = useRef({ at: 0, wait: RETRY_MS })
	const ready = stored !== undefined

	// CM Runs' folder, when it is granted and holds the matches: Watch takes it with no second picker.
	const runsFolder = useRef<DirectoryHandle | null>(null)

	// A folder picked on an earlier visit, with the grant the browser kept.
	// Looked up now, not on the press: the picker must open while the click
	// still counts as one (browsers allow it only for a few seconds).
	useEffect(() => {
		if (!supported) return
		let cancelled = false
		void (async () => {
			const handle = await savedFolder(TRIALS_FOLDER_KEY)
			if (handle) {
				const permission = await folderPermission(handle)
				if (cancelled) return
				setFolder(handle)
				setState(permission === "granted" ? "watching" : "needs-grant")
				return
			}
			const runs = await savedFolder()
			if (runs && (await folderPermission(runs)) === "granted" && (await teamStadiumFolderOf(runs)) && !cancelled) runsFolder.current = runs
		})()
		return () => {
			cancelled = true
		}
	}, [supported])

	useEffect(() => {
		if (state !== "watching" || !folder || !ready) return
		let busy = false
		let stopped = false
		const poll = async () => {
			if (busy || Date.now() < retry.current.at) return
			busy = true
			try {
				// teamStadiumFolderOf reads a taken-back grant as "no folder yet", so ask first.
				if ((await folderPermission(folder)) !== "granted") {
					if (!stopped) setState("needs-grant")
					return
				}
				// Null until umadump writes its first match there: keep watching.
				const matchesFolder = await teamStadiumFolderOf(folder)
				if (!matchesFolder) return
				const entries = new Map((await listJsonEntries(matchesFolder)).map((entry) => [entry.name, entry]))
				const { rules: tables, importKeys: keys, store: save, stored: list } = live.current
				const { saved, floor } = storedMoments(list ?? [])
				for (const moment of posted.current) saved.add(moment)
				const read: Array<{ name: string; match: TrialsMatch }> = []
				for (const name of namesToOpen([...entries.keys()], saved, floor, done.current)) {
					let file: File
					let json: unknown
					try {
						file = await (entries.get(name) as NonNullable<ReturnType<typeof entries.get>>).getFile()
						json = JSON.parse(await file.text())
					} catch {
						// Not whole yet, or gone since the listing: next poll.
						continue
					}
					const result = await readTeamTrialsMatch(json, keys, matchFileTime(name, file.lastModified), tables)
					if (result.ok) read.push({ name, match: result.match })
					// Not a match, or none of the player's veterans: settled, never posted.
					else done.current.add(name)
				}
				if (stopped) return
				const wasCatchUp = catchingUp.current
				catchingUp.current = false
				if (read.length === 0) return
				let added: TrialsMatch[]
				try {
					added = await save(read.map((each) => each.match))
				} catch (error) {
					if (!failed.current) toast.error(failureText(error, "Your matches weren't saved."))
					failed.current = true
					if (error instanceof HttpError && error.status >= 400 && error.status < 500) {
						// Refused: the same files would be refused every time (the header comment).
						for (const each of read) done.current.add(each.name)
					} else {
						retry.current = { at: Date.now() + retry.current.wait, wait: Math.min(retry.current.wait * 2, RETRY_MAX_MS) }
					}
					return
				}
				failed.current = false
				retry.current = { at: 0, wait: RETRY_MS }
				for (const each of read) {
					done.current.add(each.name)
					posted.current.add(each.match.playedAt)
				}
				if (added.length === 0) return
				if (wasCatchUp || added.length > NAMED_AT_MOST) toast.success(addedText(added.length))
				else for (const match of added) toast.success(`New match saved: ${formatPoints(match.total)} points.`)
			} catch {
				// The folder went away or the grant was taken back mid-read: one click asks again.
				if (!stopped) setState("needs-grant")
			} finally {
				busy = false
			}
		}
		// One timer, set again after each poll: its wait depends on whether the tab is hidden then.
		let timer = 0
		const tick = () => {
			window.clearTimeout(timer)
			void poll()
			timer = window.setTimeout(tick, document.hidden ? HIDDEN_POLL_MS : POLL_MS)
		}
		tick()
		// Back in view: look now, not at the end of a hidden wait.
		const onVisible = () => {
			if (!document.hidden) tick()
		}
		document.addEventListener("visibilitychange", onVisible)
		return () => {
			stopped = true
			window.clearTimeout(timer)
			document.removeEventListener("visibilitychange", onVisible)
		}
	}, [state, folder, ready])

	const begin = (handle: DirectoryHandle) => {
		done.current = new Set()
		posted.current = new Set()
		catchingUp.current = true
		failed.current = false
		retry.current = { at: 0, wait: RETRY_MS }
		setFolder(handle)
		setState("watching")
	}

	return {
		supported,
		state,
		folderName: folder?.name ?? null,
		start: () => {
			const runs = runsFolder.current
			if (runs) {
				void keepFolder(runs, TRIALS_FOLDER_KEY)
				begin(runs)
				return
			}
			void pickFolder(TRIALS_FOLDER_KEY).then((picked) => {
				if (picked) begin(picked)
			})
		},
		regrant: () => {
			if (!folder) return
			void folderPermission(folder, true).then((permission) => {
				if (permission === "granted") setState("watching")
			})
		},
		stop: () => {
			void forgetFolder(TRIALS_FOLDER_KEY)
			// Watch again opens the picker: a player who stopped may want another folder.
			runsFolder.current = null
			setFolder(null)
			setState("off")
		},
	}
}
