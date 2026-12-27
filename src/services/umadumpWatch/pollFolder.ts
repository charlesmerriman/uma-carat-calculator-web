/**
 * The umadump watch's timer and rules, for every reader at once (reader.ts is
 * what a reader brings). Plain code, no React: WatchRunner.tsx starts it in
 * the tab that holds the watch.
 *
 * THE TIMER. There is no watch API, so the folder is listed every POLL_MS. A
 * hidden tab keeps looking, every HIDDEN_POLL_MS: players run the game in
 * front of the browser, so a covered tab is the normal case while files land.
 * (Browsers throttle a background tab's timers to about once a minute after a
 * while, which is still prompt enough.) The tab coming back looks at once.
 * Nothing on a save's path waits for the tab to be visible (see
 * useSaveTrialsMatches), and Sonner holds a hidden tab's notices until the
 * player comes back.
 *
 * EACH LOOK, for each reader on its own, so one's slow save never holds up
 * another's:
 *   - The names the reader wants are opened, each once.
 *   - A file that isn't whole JSON yet (umadump still writing it) is tried
 *     again once its time or size has moved. No unchanged file is opened twice.
 *   - A file the reader turns down isn't opened again, so 400 KB isn't decoded
 *     every few seconds, until the reader's `basis` changes. A new `round`
 *     opens every file again.
 *   - What was read goes to `take` in one go, and is settled once that
 *     resolves.
 *   - A save the API refuses (a 4xx: the same reply would come every time)
 *     settles its files for this visit, so one bad file never blocks the ones
 *     after it. Any other failure (offline, a 5xx, a rate limit) is tried
 *     again after a pause that doubles, a minute to start, up to fifteen. One
 *     error notice until a save goes through.
 *   - A change the reader holds back (`HeldBack`) settles nothing either, and
 *     is no failure: the same files are opened anew after the wait it asked for.
 *   - What the panel says of it (watchStatus.ts): no folder of its files, and
 *     a save that is failing.
 *   - A 401 stops everything, settles nothing and says nothing: the sign-in
 *     ended, and the player's next visit catches up.
 *
 * NEVER ANOTHER GAME ACCOUNT'S FILES. Each look starts with whose they are
 * (accountCheck.ts, `gate`). While they aren't the known account's no reader
 * looks, so a file that lands stays not looked at, and `still()` is false for
 * one already at work. The timer goes on, which is how the watch resumes. An
 * import the API refuses as another account's closes the gate too: nothing is
 * settled, and it is no failure to report.
 *
 * NEVER THE WRONG ACCOUNT. Every request reads the token live, so the token
 * the timer started under is checked again right before `take`: once it is not
 * that one, nothing is taken, ever again. A reader switched off meanwhile takes
 * nothing either. One that waits for more before it saves asks `look.still()`.
 */

import { toast } from "sonner"
import { getAuthToken, tokenReplaced } from "../authToken"
import { failureText } from "../galleryQueries"
import { isDifferentAccount } from "../importRefusal"
import { HttpError } from "../queryClient"
import { folderPermission, listJsonEntries, type DirectoryHandle } from "../replayFolder"
import { RETRY_MS, memoryOf, type HeldBack, type ReaderKey, type UmadumpReader, type WatchMemory } from "./reader"
import type { ReaderStatus } from "./watchStatus"

/** A match takes minutes to play; ten seconds is prompt enough and costs one folder listing. */
export const POLL_MS = 10_000

/** While the tab is hidden: the player is in the game, and the browser slows timers there anyway. */
export const HIDDEN_POLL_MS = 30_000

/** The longest pause after a failed save (it doubles from RETRY_MS). */
const RETRY_MAX_MS = 15 * 60_000

/** A 4xx that is not about the file: the same request goes through later. */
const TRY_LATER = new Set([408, 429])

/** The API said no to what was sent: the same request would get the same answer. */
export function isRefusal(error: unknown): boolean {
	const status = error instanceof HttpError ? error.status : 0
	return status >= 400 && status < 500 && status !== 401 && !TRY_LATER.has(status)
}

/** An API answer's bytes, unread: a worker parses them. */
export async function answered(request: Promise<Response>): Promise<ArrayBuffer> {
	const response = await request
	if (!response.ok) throw new HttpError(response.status, "")
	return response.arrayBuffer()
}

export interface Poll {
	/** A reader, or null while it can't run. One that has just loaded, or starts a new round, is looked for at once. */
	setReader: (key: ReaderKey, reader: UmadumpReader | null) => void
	/** Look now. */
	look: () => void
	/** Start the timer; returns what stops it. */
	start: () => () => void
}

/** Whose files the folder holds (accountCheck.ts). */
export interface AccountGate {
	/** Find out, and say whether readers may look. `alive`: the watch still runs for this sign-in. */
	look: (alive: () => boolean) => Promise<boolean>
	/** As of the last look. */
	open: () => boolean
	account: () => number | null
	/** The API said an import is another account's. Resolves once that is worked out. */
	refused: (alive: () => boolean) => Promise<void>
}

export function makePoll({ folder, memory, gate, report, onGrantLost, onUnauthorized }: {
	folder: DirectoryHandle
	memory: WatchMemory
	/** Left out: every file is taken as the player's. */
	gate?: AccountGate
	report: (key: ReaderKey, change: Partial<ReaderStatus>) => void
	/** The browser took the grant back, or the folder went away. */
	onGrantLost: () => void
	onUnauthorized: () => void
}): Poll {
	const readers = new Map<ReaderKey, UmadumpReader>()
	const busy = new Set<ReaderKey>()
	let token: string | null = null
	let running = false
	let timer = 0
	const alive = () => running && getAuthToken() === token && !tokenReplaced()

	const lookFor = async (key: ReaderKey, reader: UmadumpReader) => {
		const mine = memoryOf(memory, key)
		const account = gate?.account() ?? null
		// Switched off, or off and on again (a memory of its own): what this look read is dropped.
		const still = () => alive() && (gate?.open() ?? true) && readers.has(key) && memory.get(key) === mine
		if (mine.round !== reader.round) {
			for (const each of [mine.settled, mine.turnedDown, mine.unfinished]) each.clear()
			mine.retryAt = 0
			mine.round = reader.round
		}
		if (Date.now() < mine.retryAt) return
		if (mine.basis !== reader.basis) {
			mine.turnedDown.clear()
			mine.basis = reader.basis
		}
		// Null until umadump writes its first file there: keep looking.
		const where = await reader.folderOf(folder, account)
		if (still()) report(key, { missing: !where })
		if (!where) return
		const entries = new Map((await listJsonEntries(where)).map((entry) => [entry.name, entry]))
		const done = (id: string) => mine.settled.has(id) || mine.turnedDown.has(id)
		const first = mine.before === null
		const before = mine.before ?? new Set(entries.keys())
		const read: Array<{ id: string; item: unknown }> = []
		for (const name of reader.wants([...entries.keys()], { has: done })) {
			let file: File
			let id = name
			let json: unknown
			let written = ""
			try {
				file = await (entries.get(name) as NonNullable<ReturnType<typeof entries.get>>).getFile()
				if (reader.rewritten) id = `${name}:${file.lastModified}`
				if (done(id)) continue
				written = `${file.lastModified}:${file.size}`
				if (mine.unfinished.get(name) === written) continue
				if (reader.opens && !reader.opens(file, before.has(name))) {
					mine.turnedDown.add(id)
					continue
				}
				json = reader.parse ? await reader.parse(file) : JSON.parse(await file.text())
			} catch {
				// Not whole yet, or gone since the listing.
				if (written) mine.unfinished.set(name, written)
				continue
			}
			mine.unfinished.delete(name)
			// A file whose insides surprise the reader is one it can't use, never a lost folder.
			const item = await reader.read(json, file, account).catch(() => null)
			if (item === null) mine.turnedDown.add(id)
			else read.push({ id, item })
		}
		if (!still()) return
		mine.before = before
		if (read.length === 0) return
		let held: HeldBack | void
		try {
			held = await reader.take(read.map((each) => each.item), { first, before, still, account })
		} catch (error) {
			const status = error instanceof HttpError ? error.status : 0
			if (status === 401) {
				// A reader switched off while its save waited throws one too (saveOnServerRuns): not a sign-out.
				if (still()) onUnauthorized()
				return
			}
			if (gate && isDifferentAccount(error)) {
				await gate.refused(alive)
				if (!still()) return
			}
			// The API's own sentence, never the browser's "Failed to fetch".
			const said = error instanceof HttpError ? failureText(error, reader.unsaved) : reader.unsaved
			if (!mine.failed && still()) toast.error(said)
			mine.failed = true
			if (still()) report(key, { failing: said })
			if (isRefusal(error)) {
				for (const each of read) mine.settled.add(each.id)
			} else {
				mine.retryAt = Date.now() + mine.wait
				mine.wait = Math.min(mine.wait * 2, RETRY_MAX_MS)
			}
			return
		}
		// A save that asked `still` and was told no (the grant dropped while it loaded) isn't done.
		if (!still()) return
		if (held) {
			mine.retryAt = Date.now() + held.again
			return
		}
		mine.failed = false
		report(key, { failing: null })
		mine.retryAt = 0
		mine.wait = RETRY_MS
		for (const each of read) mine.settled.add(each.id)
	}

	const lookAll = async () => {
		if (!alive()) return
		// Asked first: a taken-back grant would read as "no folder yet" below.
		if ((await folderPermission(folder)) !== "granted") {
			if (alive()) onGrantLost()
			return
		}
		if (gate && !(await gate.look(alive))) return
		await Promise.all(
			[...readers].map(async ([key, reader]) => {
				if (busy.has(key)) return
				busy.add(key)
				try {
					await lookFor(key, reader)
				} catch {
					// The folder went away or the grant was taken back mid-read.
					if (alive()) onGrantLost()
				} finally {
					busy.delete(key)
				}
			})
		)
	}

	// One timer, set again after each look: its wait depends on whether the tab is hidden then.
	const look = () => {
		if (!running) return
		window.clearTimeout(timer)
		void lookAll()
		timer = window.setTimeout(look, document.hidden ? HIDDEN_POLL_MS : POLL_MS)
	}
	// Back in view: look now, not at the end of a hidden wait.
	const onVisible = () => {
		if (!document.hidden) look()
	}

	return {
		setReader: (key, reader) => {
			const was = readers.get(key)
			if (!reader) readers.delete(key)
			else {
				readers.set(key, reader)
				if (!was || was.round !== reader.round) look()
			}
		},
		look,
		start: () => {
			running = true
			token = getAuthToken()
			document.addEventListener("visibilitychange", onVisible)
			look()
			return () => {
				running = false
				window.clearTimeout(timer)
				document.removeEventListener("visibilitychange", onVisible)
			}
		},
	}
}
