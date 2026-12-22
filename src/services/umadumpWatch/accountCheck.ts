/**
 * Whose files the watched folder holds, found out before any reader looks
 * (pollFolder.ts, `AccountGate`; notes/umadump-watch-plan.md, "A second game
 * account"). While they aren't the account the Collection holds, nothing is
 * read or saved, and it runs again by itself once they are.
 *
 * WHAT IT READS. The veteran file and the support card file name their account
 * in the first row, so 64 KB of each is read at most, and only when its time or
 * size has moved. The uma file names none (CollectionReader.tsx judges it).
 *
 *   both say one account, the known one   the watch runs
 *   both say one account, another         held, and the player is asked
 *   they say two, or one isn't whole      held, never asked: umadump writes the
 *   beside another account's              files minutes apart
 *   neither says any                      the watch runs: each match and replay
 *                                         is still compared with the known account
 *
 * THE KNOWN ACCOUNT (services/gameAccount.ts) is read once, and again when the
 * veterans change, here or in another tab. "Another" is said only of an answer
 * a minute old at most: another device may have overwritten meanwhile. With no
 * id to go by, in this order:
 *   - the API refused an import of theirs as another account's: another. It is
 *     the only sign while the account holds cards but no imported veteran.
 *   - veterans imported before the site kept their ids: theirs when the file
 *     has one of them (collectionDiff.ts, `sharesVeteran`).
 *   - nothing held: theirs, unless the player said otherwise before.
 * A read that fails settles nothing: the watch waits, and asks again.
 *
 * ANOTHER ACCOUNT FROM NOW ON (overwritten, here or anywhere) starts the readers
 * over: what they turned down as another's is now the player's, and the files
 * already there were "there before" for it.
 *
 * AN OVERWRITE the player confirmed (watchStore.ts, `Accounts.replacing`) is
 * carried out here (overwriteCollection.ts), in the tab that watches, and holds
 * the watch until all of it is saved: with only the veterans in, the umas and
 * cards are still the account's before.
 */

import type { QueryClient, QueryKey } from "@tanstack/react-query"
import { accountId, accountInHead, accountKey, HEAD_BYTES } from "../../utils/gameImport/gameAccount"
import { openCollectionWork } from "../collectionWorker"
import { readKnownAccount, type KnownAccount } from "../gameAccount"
import { loadPvpCatalogue } from "../pvpTeamFetchCalls"
import { gameIdsOf } from "../../utils/gameImport/gameIds"
import { HttpError } from "../queryClient"
import type { DirectoryHandle } from "../replayFolder"
import { trainedUmaKeys } from "../trainedUmaQueries"
import { overwriteCollection } from "./overwriteCollection"
import type { AccountGate } from "./pollFolder"
import { RETRY_MS, type WatchMemory } from "./reader"
import { onTabs } from "./tabs"
import { reportHeld, type Held } from "./watchStatus"
import { setAccounts, watchSnapshot } from "./watchStore"

/** The files that name their account. The first is the one compared by its veterans. */
const VETERANS = "trained_chara_data.json"
const NAMING = [VETERANS, "support_card_data.json"]

/** "Another account" is never said on an older answer than this. */
const FRESH_MS = 60_000

/** A file still not whole after this long is no longer being written: it says nothing. */
const WRITING_MS = 60_000

/** An overwrite that never began, this long after the press, is asked for again. */
const PRESS_LASTS_MS = 60 * 60_000

/** The longest wait between two tries of an overwrite. */
const RETRY_MAX_MS = 15 * 60_000

/** What a file's first rows say: its account, that it names none, or that it isn't whole. */
type Says = number | "none" | "unfinished"

async function headOf(file: File): Promise<Says> {
	const text = await file.slice(0, HEAD_BYTES).text()
	const id = accountInHead(text)
	if (id !== null) return id
	// More than its head, and no id in it: not a file umadump writes for this.
	if (file.size > HEAD_BYTES) return "none"
	try {
		JSON.parse(text)
		return "none"
	} catch {
		return "unfinished"
	}
}

/** The account each memory's readers last ran for: the memory outlives a dropped grant, this check doesn't. */
const ranFor = new WeakMap<WatchMemory, number>()

export interface AccountCheck extends AccountGate {
	/** Follow the veterans' changes; `look` when one may settle something. Returns what stops. */
	start: (look: () => void) => () => void
}

export function makeAccountCheck({ client, folder, owner, memory, onStartOver, onUnauthorized }: {
	client: QueryClient
	folder: DirectoryHandle
	owner: string
	memory: WatchMemory
	/** The files are another account's from now on, and it is the player's: the readers begin again. */
	onStartOver: () => void
	onUnauthorized: () => void
}): AccountCheck {
	const heads = new Map<string, { stamp: string; says: Says; at: number }>()
	let known: (KnownAccount & { at: number }) | null = null
	/** Raised by every change to the veterans: an answer read before one is not kept. */
	let changes = 0
	/** After a read of the known account that failed. */
	let retryAt = 0
	/** Accounts the API refused as another's, and accounts the files' veterans were compared for. */
	const refusedIds = new Set<number>()
	const shares = new Map<number, boolean>()
	/** The account taken as the player's while the site knows none. */
	let taken: number | null = null
	let open = false
	let account: number | null = null
	let current: Promise<boolean> | null = null
	/** The overwrite at work, or its last failure: tried again after `at`, or at a new press (`press`). */
	let overwriting = false
	let failed: { press: number; at: number; wait: number; said: string; half: boolean } | null = null
	let lookAgain = () => {}
	let running = true

	const forget = () => {
		known = null
		retryAt = 0
		changes += 1
	}

	const says = async (name: string): Promise<Says> => {
		let file: File
		try {
			file = await (await folder.getFileHandle(name)).getFile()
		} catch (error) {
			heads.delete(name)
			// Not there (a player may have picked the replays' folder): it says nothing.
			return error instanceof DOMException && error.name === "NotFoundError" ? "none" : "unfinished"
		}
		const stamp = `${file.lastModified}:${file.size}`
		let head = heads.get(name)
		if (head?.stamp !== stamp) {
			head = { stamp, says: await headOf(file).catch(() => "unfinished" as const), at: file.lastModified }
			heads.set(name, head)
		}
		return head.says === "unfinished" && Date.now() - head.at > WRITING_MS ? "none" : head.says
	}

	const readKnown = async (fresh: boolean): Promise<KnownAccount> => {
		if (known && !fresh) return known
		for (;;) {
			const turn = changes
			const answer = { ...(await readKnownAccount(client, fresh)), at: Date.now() }
			// Changed while it was read: it may say the account from before.
			if (turn === changes) return (known = answer)
		}
	}

	/** Whether the veteran file has one of these veterans, all of them from before the site kept ids. */
	const hasOneOf = async (veterans: KnownAccount["veterans"], id: number): Promise<boolean> => {
		const compared = shares.get(id)
		if (compared !== undefined) return compared
		// Without their veterans there is nothing to compare: judged by what the API says.
		if (heads.get(VETERANS)?.says !== id) return true
		const work = openCollectionWork()
		try {
			await work.know(gameIdsOf(await loadPvpCatalogue()))
			const file = await (await folder.getFileHandle(VETERANS)).getFile()
			const report = await work.read(file, "veterans")
			if (report.kind !== "veterans") throw new Error("The veteran file isn't whole.")
			const same = await work.sharesVeteran(veterans.map(({ import_key, uma, trained_at, speed, stamina, power, guts, wit }) => ({ import_key, uma, trained_at, speed, stamina, power, guts, wit })))
			shares.set(id, same)
			return same
		} finally {
			work.close()
		}
	}

	const isMine = async (id: number, key: string, from: KnownAccount): Promise<boolean> => {
		if (from.id !== null) return from.id === id
		if (refusedIds.has(id)) return false
		if (from.veterans.length > 0) return hasOneOf(from.veterans, id)
		const { different, asked } = watchSnapshot().accounts
		return asked !== key && !different.includes(key) && (taken === null || taken === id)
	}

	/** Carry the confirmed overwrite on: one try at a time, a failed one again after a pause that doubles. */
	const overwrite = (id: number, press: number, from: KnownAccount, alive: () => boolean) => {
		if (overwriting || (failed?.press === press && Date.now() < failed.at)) return
		const wait = failed?.press === press ? Math.min(failed.wait * 2, RETRY_MAX_MS) : RETRY_MS
		overwriting = true
		void overwriteCollection({ client, folder, id, veteransSaved: from.id === id, still: () => running && alive() })
			.then((outcome) => {
				if (outcome === "done") {
					failed = null
					refusedIds.clear()
				} else if (outcome === "signed-out") onUnauthorized()
				else if (outcome) failed = { press, at: outcome.again ? Date.now() + wait : Infinity, wait, said: outcome.said, half: outcome.half }
			})
			.finally(() => {
				overwriting = false
				forget()
				lookAgain()
			})
	}

	const hold = (held: Held): false => {
		open = false
		reportHeld(held)
		return false
	}

	const decide = async (alive: () => boolean): Promise<boolean> => {
		const said = await Promise.all(NAMING.map(says))
		const ids = [...new Set(said)].filter((each) => typeof each === "number")
		if (ids.length > 1) return hold({ why: "mixed", key: "" })
		if (Date.now() < retryAt) return (open = false)
		let from: KnownAccount
		let key = ""
		let mine: boolean
		const [id] = ids
		try {
			from = await readKnown(false)
			if (id === undefined) mine = true
			else {
				key = await accountKey(owner, id)
				mine = await isMine(id, key, from)
				if (!mine && (known === null || Date.now() - known.at > FRESH_MS)) {
					from = await readKnown(true)
					mine = await isMine(id, key, from)
				}
			}
		} catch (error) {
			if (error instanceof HttpError && error.status === 401) {
				if (alive()) onUnauthorized()
				return (open = false)
			}
			retryAt = Date.now() + RETRY_MS
			return (open = false)
		}
		if (!alive()) return (open = false)

		const { replacing, different, asked } = watchSnapshot().accounts
		if (replacing && id !== undefined) {
			const begun = from.id === id
			if (replacing.key === key && (begun || Date.now() - replacing.at < PRESS_LASTS_MS)) {
				if (!said.includes("unfinished")) overwrite(id, replacing.at, from, alive)
				const stopped = !overwriting && failed?.press === replacing.at ? failed : null
				return hold({ why: "different", key, replace: stopped ? { said: stopped.said, half: stopped.half } : "busy" })
			}
			// The files went back before any of it was saved: a press isn't good for another day.
			if (mine || replacing.key === key) setAccounts((was) => ({ ...was, replacing: null }))
		}
		if (!mine) return said.includes("unfinished") ? hold({ why: "mixed", key: "" }) : hold({ why: "different", key })

		if (asked || (key && different.includes(key))) {
			setAccounts((was) => ({ ...was, asked: null, different: was.different.filter((each) => each !== key) }))
		}
		if (id !== undefined && from.id === null) taken = id
		account = from.id ?? taken
		const last = ranFor.get(memory)
		if (account !== null) ranFor.set(memory, account)
		reportHeld(null)
		open = true
		if (last !== undefined && account !== null && last !== account) onStartOver()
		return true
	}

	const look = (alive: () => boolean): Promise<boolean> =>
		(current ??= decide(alive).finally(() => {
			current = null
		}))

	const veteransIn = (key: QueryKey) => key.length === 1 && key[0] === trainedUmaKeys.all[0]
	return {
		look,
		open: () => open,
		account: () => account,
		refused: async (alive) => {
			await current
			const said = [...heads.values()].map((head) => accountId(head.says))
			for (const id of said) if (id !== null) refusedIds.add(id)
			open = false
			forget()
			await client.invalidateQueries({ queryKey: trainedUmaKeys.all, refetchType: "none" })
			await look(alive)
		},
		start: (again) => {
			running = true
			lookAgain = again
			const unsubscribe = client.getQueryCache().subscribe((event) => {
				if (event.type !== "updated" || !veteransIn(event.query.queryKey)) return
				if (event.action.type === "invalidate" || (event.action.type === "success" && event.action.manual)) forget()
			})
			const unhear = onTabs((message) => {
				if (message.kind !== "saved" || !message.keys.some(veteransIn)) return
				forget()
				again()
			})
			return () => {
				unsubscribe()
				unhear()
				running = false
				lookAgain = () => {}
			}
		},
	}
}
