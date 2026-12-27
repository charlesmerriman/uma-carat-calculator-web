/**
 * The Collection on the umadump watch (notes/umadump-watch-plan.md, "Collection
 * asks" and "Collection updates by itself"): umadump rewrites the veteran, uma
 * and support card files as they change, and what they say is compared with the
 * account on whatever /app page the player has open.
 *
 * ASK FIRST ON (the default): one line, "3 new veterans, 1 gone", in the panel
 * and in one notice, with Review: the Collection's own import preview, filled
 * from the folder. Nothing is written before its Save.
 * ASK FIRST OFF: saved without asking, whatever it removes (the owner's word).
 *
 * WHAT IS NEWS, a list at a time. A list whose contents were saved before (by
 * its key, collectionDiff.ts), or that says what the account holds, is not. So a
 * file only rewritten asks the API nothing, and an uma the player then sets by
 * hand stays until the game says something new. A list told of already keeps its
 * line and is not told of twice. These keys are kept on the device
 * (`CollectionMarks`), so a reload doesn't start over.
 *
 * WHAT IS NEVER SAVED: a file that is empty, half written, or holds nothing the
 * site knows. An import replaces the whole list, so any of these would remove
 * everything; the worker drops them (collectionWork.ts, `read` with `as`), and
 * a body with no rows is not sent either.
 *
 * WHOSE FILES. The watch looks only while the folder is the known account's
 * (accountCheck.ts); a file rewritten since that look, which names another, is
 * left for the next one. The API refuses another account's import too (409): the
 * watch then holds and asks, and it is no failure. The veterans go first, and
 * nothing after them when they are refused.
 *
 * THE UMA FILE NAMES NO ACCOUNT, and on a switch it may be written before the
 * file that does. So umas count only beside a file that could name one, once
 * nothing has been written for UMAS_WAIT_MS, and when they have every outfit
 * the veterans in the file were trained in. They travel with the support cards.
 *
 * ONE SAVE EVERY FIVE MINUTES. It counts from when one last went out, saved or
 * not, and holds the change back: the files are opened anew after the wait. A
 * Save by hand is the import panel's and never waits.
 *
 * WHAT IT COSTS. The files (3.5 MB) and the API's lists are parsed, compared
 * and packed in a worker, opened for one look and closed after it. After a save,
 * the pages that show the lists read them again once.
 */

import { useEffect, useState } from "react"
import { useQueryClient, type QueryClient, type QueryKey } from "@tanstack/react-query"
import { useNavigate } from "react-router-dom"
import { toast } from "sonner"
import { describeChanges, type Changes } from "../../utils/gameImport/collectionDiff"
import type { FileReport, PackedBody } from "../../utils/gameImport/collectionWork"
import { umasFit } from "../../utils/gameImport/gameAccount"
import type { GameIds } from "../../utils/gameImport/gameIds"
import type { ExportKind } from "../../utils/gameImport/umadumpRoster"
import { openCollectionWork, type CollectionWork } from "../collectionWorker"
import { importRefusal, isDifferentAccount } from "../importRefusal"
import { pvpCatalogueFetch } from "../pvpTeamFetchCalls"
import { HttpError } from "../queryClient"
import { COLLECTION_FILES, collectionFolderOf } from "../replayFolder"
import { rosterFetch, rosterImport } from "../rosterFetchCalls"
import { flushRoster, rosterKeys } from "../rosterQueries"
import { trainedUmaImport, trainedUmasFetch } from "../trainedUmaFetchCalls"
import { trainedUmaKeys } from "../trainedUmaQueries"
import { isRefusal } from "./pollFolder"
import type { HeldBack, Look, ReaderProps, UmadumpReader } from "./reader"
import { onTabs, tellTabs } from "./tabs"
import { reviewState, type ReaderReport } from "./watchStatus"
import { markCollection, watchSnapshot } from "./watchStore"

const UNSAVED = "Your Collection wasn't saved."

/** The least time between two saves by itself. */
export const SPACING_MS = 5 * 60_000

/** How long the folder must have been still before its uma file counts: long enough for umadump to have written the other two. */
export const UMAS_WAIT_MS = 3 * 60_000

/** After a read that failed (offline, the worker's script), when to look again. */
const LOAD_RETRY_MS = 60_000

/** The account changed under a waiting line: a burst of grid taps is one change. */
const SETTLE_MS = 1_500

/** One notice, kept to the newest. */
export const NOTICE = "umadump-collection"
const PAGE = "/app/collection"

/** A list read whole: its contents' name, and the file to open again should it be needed. */
interface ReadList {
	kind: ExportKind
	key: string
	/** The game accounts its rows name. */
	accounts: number[]
	/** The outfits it has (`umasFit`); none for the cards. */
	outfits: number[]
	file: File
}
/** Not the file's fault: nothing is settled, and the look is tried again. */
const LATER = "later"

/** What the page knows, as of its last render. */
interface Live {
	ask: boolean
	report: ReaderReport
	review: () => void
}

const kindOf = (name: string): ExportKind => COLLECTION_FILES[name as keyof typeof COLLECTION_FILES]

async function answered(request: Promise<Response>): Promise<ArrayBuffer> {
	const response = await request
	if (!response.ok) throw new HttpError(response.status, "")
	return response.arrayBuffer()
}

/** The reader and what it remembers, outside React: every step waits on the worker or the network. */
function watchCollection(client: QueryClient) {
	let live: Live = { ask: true, report: () => {}, review: () => {} }
	let ids: GameIds | null = null
	let work: CollectionWork | null = null
	let ended = false
	/** The lists the open worker holds. */
	const inWork = new Set<ExportKind>()
	/** Every list as last read whole, and the files the folder has. */
	const lists = new Map<ExportKind, ReadList>()
	let inFolder = new Set<ExportKind>()
	/** When each file was last written, whole or not. */
	const written = new Map<ExportKind, number>()
	/** The umas were passed over: looked at again with the next list. */
	let umasOwed = false
	/** The lists that differ from the account and wait: for the player, or for a save. */
	const waiting = new Map<ExportKind, { key: string; changes: Changes }>()
	/** What the API said no to, by route. */
	const refused = new Map<"veterans" | "roster", { key: string; error: unknown }>()

	const close = () => {
		work?.close()
		work = null
		inWork.clear()
	}
	const open = async (): Promise<CollectionWork> => {
		if (ended) throw new Error("The reader has gone.")
		if (work) return work
		const opened = openCollectionWork()
		work = opened
		ids = await opened.know(ids ?? (await answered(pvpCatalogueFetch())))
		return opened
	}
	const readList = async (file: File, kind: ExportKind): Promise<FileReport> => {
		const report = await (await open()).read(file, kind)
		if (report.kind && report.kind !== "pulls") {
			inWork.add(kind)
			lists.set(kind, { kind, key: report.key, accounts: report.accounts, outfits: "outfits" in report ? report.outfits : [], file })
		} else {
			inWork.delete(kind)
			lists.delete(kind)
		}
		return report
	}

	const text = (kinds: Iterable<ExportKind> = waiting.keys()) =>
		describeChanges(Object.fromEntries([...kinds].flatMap((kind) => (waiting.has(kind) ? [[kind, waiting.get(kind)?.changes]] : []))))

	/** The one waiting line; with `told`, a notice too when a list in it is new to the player. */
	const tell = (told: boolean) => {
		if (waiting.size === 0) {
			live.report({ waiting: null })
			toast.dismiss(NOTICE)
			return
		}
		const keys = Object.fromEntries([...waiting].map(([kind, { key }]) => [kind, key]))
		live.report({ waiting: { key: Object.values(keys).join(), text: text(), action: "Review", to: PAGE } })
		const before = watchSnapshot().collection.told
		if (!told || Object.entries(keys).every(([kind, key]) => before[kind as ExportKind] === key)) return
		markCollection((marks) => ({ ...marks, told: { ...marks.told, ...keys } }))
		toast(`Collection changed: ${text()}`, { id: NOTICE, duration: 10_000, action: { label: "Review", onClick: () => live.review() } })
	}

	/** These lists as the worker's, read again should they have gone with the last one. False: one was rewritten meanwhile. */
	const atWork = async (kinds: ExportKind[]): Promise<boolean> => {
		for (const kind of kinds) {
			const list = lists.get(kind)
			if (!inWork.has(kind) && !(list && (await readList(list.file, kind).catch(() => null))?.kind)) return false
		}
		return true
	}

	/** Which of these lists count now, and how long the umas must still wait to. */
	const counted = (items: ReadList[]): { items: ReadList[]; again?: number } => {
		const umas = items.find(({ kind }) => kind === "umas") ?? (umasOwed ? lists.get("umas") : undefined)
		if (!umas) return { items }
		const without = items.filter((item) => item !== umas)
		umasOwed = true
		// What waited was another file's umas.
		waiting.delete("umas")
		if (!inFolder.has("veterans") && !inFolder.has("support_cards")) return { items: without }
		const wait = Math.max(...written.values()) + UMAS_WAIT_MS - Date.now()
		// Never longer than the one wait, should a file's time be ahead of the clock.
		if (wait > 0) return { items: without, again: Math.min(wait, UMAS_WAIT_MS) }
		if (!umasFit(lists.get("veterans"), umas)) return { items: without }
		umasOwed = false
		return { items: [...without, umas] }
	}

	/** Compare these lists with the account; what differs waits. False: signed out or switched off meanwhile. */
	const compare = async (items: ReadList[], still: Look["still"]): Promise<boolean> => {
		const { saved, unticked } = watchSnapshot().collection
		const news = items.filter(({ kind, key }) => saved[kind] !== key)
		const asked = new Set(news.map(({ kind }) => kind))
		const roster = asked.has("umas") || asked.has("support_cards")
		// Umas passed over in an earlier look went with that look's worker.
		if (!(await atWork([...asked]))) throw new Error("Rewritten since it was read.")
		if (roster) await flushRoster(client)
		const [veteranBytes, rosterBytes] = await Promise.all([
			asked.has("veterans") ? answered(trainedUmasFetch()) : undefined,
			roster ? answered(rosterFetch()) : undefined,
		])
		const { changes, tickedSince } = news.length
			? await (await open()).compare({ veterans: veteranBytes, roster: rosterBytes, unticked })
			: { changes: {}, tickedSince: [] }
		if (!still()) return false
		for (const { kind, key } of items) {
			const found = asked.has(kind) ? changes[kind] : undefined
			if (found) waiting.set(kind, { key, changes: found })
			else waiting.delete(kind)
		}
		const same = news.filter(({ kind }) => !changes[kind])
		if (same.length > 0 || tickedSince.length > 0) {
			markCollection((marks) => ({
				...marks,
				unticked: marks.unticked.filter((key) => !tickedSince.includes(key)),
				saved: { ...marks.saved, ...Object.fromEntries(same.map(({ kind, key }) => [kind, key])) },
			}))
		}
		return true
	}

	/** Send one body, unless the API refused these contents before: then it says so again, unasked. */
	const send = async (route: "veterans" | "roster", kinds: ExportKind[], packed: PackedBody, post: (packed: PackedBody) => Promise<Response>) => {
		const key = kinds.map((kind) => lists.get(kind)?.key).join()
		const no = refused.get(route)
		if (no?.key === key) throw no.error
		// Counted from here: a save whose answer never came may have been written.
		markCollection((marks) => ({ ...marks, sentAt: Date.now() }))
		const response = await post(packed)
		if (!response.ok) {
			const error = await importRefusal(response, UNSAVED)
			if (isRefusal(error) && !isDifferentAccount(error)) refused.set(route, { key, error })
			throw error
		}
		// The whole list comes back, hundreds of KB: the pages that show it read it themselves.
		void response.body?.cancel()
		refused.delete(route)
	}

	/** Save what waits, veterans first; one notice, and one refresh, for all of it. */
	const save = async (still: Look["still"]): Promise<void | HeldBack> => {
		live.report({ waiting: null })
		if (waiting.size === 0) return
		const wait = watchSnapshot().collection.sentAt + SPACING_MS - Date.now()
		// Never longer than one spacing, should the device's clock have been set back.
		if (wait > 0) return { again: Math.min(wait, SPACING_MS) }
		const done: ExportKind[] = []
		try {
			for (const route of ["veterans", "roster"] as const) {
				const kinds = [...waiting.keys()].filter((kind) => (kind === "veterans") === (route === "veterans"))
				if (kinds.length === 0) continue
				// The cards say whose umas these are.
				if (kinds.includes("umas") && !kinds.includes("support_cards") && inFolder.has("support_cards")) kinds.push("support_cards")
				// Read in an earlier look, or since rewritten: then the next look has it anew.
				if (!(await atWork(kinds))) return { again: LOAD_RETRY_MS }
				const at = await open()
				const packed = await (route === "veterans" ? at.packVeterans(watchSnapshot().collection.unticked) : at.packRoster({ only: kinds }))
				if (!packed?.rows) continue
				if (route === "roster") await flushRoster(client)
				if (!still()) return
				await send(route, kinds, packed, route === "veterans" ? trainedUmaImport : rosterImport)
				done.push(...kinds)
				const keys = Object.fromEntries(kinds.map((kind) => [kind, lists.get(kind)?.key]))
				markCollection((marks) => ({ ...marks, saved: { ...marks.saved, ...keys } }))
			}
		} finally {
			if (done.length > 0) {
				const said = text(done)
				for (const kind of done) waiting.delete(kind)
				live.report({ last: { text: said, at: Date.now() } })
				toast.success(`Collection saved: ${said}.`, { id: NOTICE })
				const keys: QueryKey[] = [...(done.includes("veterans") ? [trainedUmaKeys.all] : []), ...(done.some((kind) => kind !== "veterans") ? [rosterKeys.all] : [])]
				for (const queryKey of keys) void client.invalidateQueries({ queryKey })
				tellTabs({ kind: "saved", keys })
			}
		}
	}

	const reader = (round: string): UmadumpReader<ReadList | typeof LATER> => ({
		unsaved: UNSAVED,
		round,
		rewritten: true,
		folderOf: collectionFolderOf,
		wants: (names) => {
			inFolder = new Set(names.map(kindOf))
			return names
		},
		parse: async (file) => {
			let report: FileReport
			written.set(kindOf(file.name), file.lastModified)
			try {
				report = await readList(file, kindOf(file.name))
			} catch {
				close()
				return LATER
			}
			if (report.kind === null && !report.whole) throw new Error("not whole yet")
			return report
		},
		read: async (json, file, account) => {
			if (json === LATER) return LATER
			const kind = kindOf(file.name)
			const list = lists.get(kind)
			if (list) return account !== null && list.accounts.some((each) => each !== account) ? LATER : list
			// Empty, or not that file: what it said before no longer waits.
			if (waiting.delete(kind)) tell(false)
			return null
		},
		take: async (items, { still }) => {
			try {
				if (items.includes(LATER)) return { again: LOAD_RETRY_MS }
				const now = counted(items as ReadList[])
				const umas = now.again ? { again: now.again } : undefined
				try {
					if (!(await compare(now.items, still))) return
				} catch (error) {
					if (error instanceof HttpError && error.status === 401) throw error
					return { again: LOAD_RETRY_MS }
				}
				if (!live.ask) return (await save(still)) ?? umas
				tell(true)
				return umas
			} finally {
				close()
			}
		},
	})

	return {
		reader: (round: string) => reader(round) as UmadumpReader,
		know: (next: Live) => {
			live = next
		},
		/** Calls `again` when the account's lists changed under a waiting line; returns what stops. */
		start: (again: () => void) => {
			ended = false
			let timer = 0
			const changed = () => {
				if (!live.ask || waiting.size === 0) return
				window.clearTimeout(timer)
				timer = window.setTimeout(again, SETTLE_MS)
			}
			const ours = ([area, ...rest]: QueryKey) => rest.length === 0 && (area === trainedUmaKeys.all[0] || area === rosterKeys.all[0])
			const unsubscribe = client.getQueryCache().subscribe((event) => {
				if (event.type !== "updated" || !ours(event.query.queryKey)) return
				// Written here or known to be old; not a page's ordinary read of them.
				if (event.action.type === "invalidate" || (event.action.type === "success" && event.action.manual)) changed()
			})
			const unhear = onTabs((message) => {
				if (message.kind === "saved" && message.keys.some(ours)) changed()
			})
			return () => {
				unsubscribe()
				unhear()
				window.clearTimeout(timer)
				ended = true
				close()
			}
		},
	}
}

let mounts = 0

export function CollectionReader({ options, onReader, report }: ReaderProps) {
	const client = useQueryClient()
	const navigate = useNavigate()
	const ask = options.askFirst !== false
	const [watch] = useState(() => watchCollection(client))
	// Its own memory goes with it, so the next one opens every file again.
	const [mount] = useState(() => ++mounts)
	const [round, setRound] = useState(0)
	useEffect(() => watch.know({ ask, report, review: () => navigate(PAGE, { state: reviewState("collection") }) }))
	useEffect(() => watch.start(() => setRound((count) => count + 1)), [watch])
	useEffect(() => onReader(watch.reader(`${mount}:${ask}:${round}`)))
	return null
}
