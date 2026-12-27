/**
 * Pulls on the umadump watch (notes/pull-history-plan.md, PR 7): umadump writes
 * the player's gacha history as they pull, and what is new in it is added to
 * their pull records on whatever /app page they have open.
 *
 * NOTHING TO ASK. The API only ever adds a draw the account lacks and never
 * touches a record the player typed, so the same file twice, or two devices at
 * once, changes nothing. A typed record that should give way to the file does so
 * in the import panel, never here.
 *
 * WHEN IT SAVES. Only contents that were not sent before (`PullMarks.saved`), and
 * once every five minutes at most: a player pulling writes the file every minute.
 * A change that waits is read anew after the wait.
 *
 * WHOSE PULLS. The file names no account: its folder's name does
 * (replayFolder.ts, `gachaFolderOf`), and is only compared. After the Collection
 * became another game account's (`PullMarks.replaced`), records from the account
 * before would take this one's draws in, so nothing is saved until they are gone.
 * An overwrite on this device sets the mark; one made on another isn't noticed.
 *
 * Read, sorted and packed in the worker (services/collectionWorker.ts).
 */

import { useEffect, useState } from "react"
import { useQueryClient, type QueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import type { FileReport, PullsReport } from "../../utils/gameImport/collectionWork"
import type { PullIds } from "../../utils/gameImport/umadumpGacha"
import { openCollectionWork, type CollectionWork } from "../collectionWorker"
import { gameGachasFetch, importPulls, pullRecordKeys, pullRecordsQuery } from "../pullRecordQueries"
import { pvpCatalogueFetch } from "../pvpTeamFetchCalls"
import { gachaFolderOf } from "../replayFolder"
import { answered } from "./pollFolder"
import { LOAD_RETRY_MS, SPACING_MS, type ReaderProps, type UmadumpReader } from "./reader"
import { tellTabs } from "./tabs"
import type { ReaderReport } from "./watchStatus"
import { markPulls, watchSnapshot } from "./watchStore"

const OTHER_PULLS = "The pulls here are your other account's. Start over on the Pulls tab to save this one's."

/** Not the file's fault: nothing is settled, and the look is tried again. */
const LATER = "later"

/** The reader and what it remembers, outside React: every step waits on the worker or the network. */
function watchPulls(client: QueryClient) {
	let report: ReaderReport = () => {}
	let ids: PullIds | null = null
	let work: CollectionWork | null = null
	let ended = false

	const close = () => {
		work?.close()
		work = null
	}
	const open = (): CollectionWork => {
		if (ended) throw new Error("The reader has gone.")
		return (work ??= openCollectionWork())
	}
	const known = async (): Promise<PullIds | { catalogue: ArrayBuffer; gachas: ArrayBuffer }> => {
		if (ids) return ids
		const [catalogue, gachas] = await Promise.all([answered(pvpCatalogueFetch()), answered(gameGachasFetch())])
		return { catalogue, gachas }
	}

	const reader: UmadumpReader<PullsReport | typeof LATER> = {
		unsaved: "Your pulls weren't saved.",
		rewritten: true,
		folderOf: gachaFolderOf,
		wants: (names) => names,
		parse: async (file) => {
			let read: FileReport
			try {
				read = await open().read(file)
				if (read.kind === "pulls") {
					ids = await open().knowPulls(await known())
					return await open().pulls()
				}
			} catch {
				close()
				return LATER
			}
			close()
			if (read.kind === null && !read.whole) throw new Error("not whole yet")
			// Cut short, edited, or another file: not opened again until umadump writes it anew.
			return null
		},
		read: async (json) => json as PullsReport | typeof LATER | null,
		take: async ([pulls], { still }) => {
			try {
				if (pulls === LATER) return { again: LOAD_RETRY_MS }
				const { saved, sentAt, replaced } = watchSnapshot().pulls
				if (pulls.banners.length === 0 || pulls.key === saved) return
				const wait = sentAt + SPACING_MS - Date.now()
				// Never longer than one spacing, should the device's clock have been set back.
				if (wait > 0) return { again: Math.min(wait, SPACING_MS) }
				if (replaced) {
					const records = await client.fetchQuery({ ...pullRecordsQuery, staleTime: 0 })
					if (!still()) return
					if (records.some((record) => record.source === "file")) {
						report({ failing: OTHER_PULLS })
						return { again: SPACING_MS }
					}
					markPulls((marks) => ({ ...marks, replaced: false }))
				}
				const bodies = await open().packPulls()
				if (!still()) return
				// Counted from here: a save whose answer never came may have been written.
				markPulls((marks) => ({ ...marks, sentAt: Date.now() }))
				const { banners } = await importPulls(bodies)
				markPulls((marks) => ({ ...marks, saved: pulls.key }))
				const updated = banners.filter((banner) => banner.new > 0).length
				if (updated === 0) return
				const text = `${updated} banner${updated === 1 ? "" : "s"}`
				report({ last: { text, at: Date.now() } })
				toast.success(`Pulls saved: ${text}.`)
				void client.invalidateQueries({ queryKey: pullRecordKeys.all })
				tellTabs({ kind: "saved", keys: [pullRecordKeys.all] })
			} finally {
				close()
			}
		},
	}

	return {
		reader: reader as UmadumpReader,
		know: (next: ReaderReport) => {
			report = next
		},
		/** Returns what stops it. */
		start: () => {
			ended = false
			return () => {
				ended = true
				close()
			}
		},
	}
}

export function PullsReader({ onReader, report }: ReaderProps) {
	const client = useQueryClient()
	const [watch] = useState(() => watchPulls(client))
	useEffect(() => watch.know(report))
	useEffect(() => watch.start(), [watch])
	useEffect(() => onReader(watch.reader))
	return null
}
