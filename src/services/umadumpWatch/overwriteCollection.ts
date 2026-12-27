/**
 * Overwrite the Collection's imports with the watched folder's files, of
 * another game account: what the player confirmed twice (AccountQuestion.tsx).
 * accountCheck.ts runs it, whether or not the Collection's reader is on, and
 * runs it again when it says so.
 *
 * WHAT GOES: the imported veterans, the umas and the support cards. Saved
 * matches, logged CM results and veterans typed in by hand stay: they are no
 * file's to replace (the owner's word). So do the pulls, and the new account's
 * are kept off them (PullsReader.tsx).
 *
 * ALL OR NOTHING, as far as two requests can be. Nothing is sent before all
 * three files are there, whole, this account's, and fit each other. The veterans
 * go first: from then on the API holds this account as the known one. Should the
 * umas and cards then fail, the old ones would stay beside the new veterans, so
 * the watch stays held and says so, and the next try sends only what is missing.
 */

import type { QueryClient, QueryKey } from "@tanstack/react-query"
import { toast } from "sonner"
import { openCollectionWork } from "../collectionWorker"
import { importRefusal } from "../importRefusal"
import { pvpCatalogueFetch } from "../pvpTeamFetchCalls"
import { HttpError } from "../queryClient"
import { COLLECTION_FILES, collectionFiles, type DirectoryHandle } from "../replayFolder"
import { rosterImport } from "../rosterFetchCalls"
import { flushRoster, rosterKeys } from "../rosterQueries"
import { trainedUmaImport } from "../trainedUmaFetchCalls"
import { trainedUmaKeys } from "../trainedUmaQueries"
import type { FileReport } from "../../utils/gameImport/collectionWork"
import { umasFit } from "../../utils/gameImport/gameAccount"
import type { ExportKind } from "../../utils/gameImport/umadumpRoster"
import { isRefusal } from "./pollFolder"
import { tellTabs } from "./tabs"
import { reportStatus } from "./watchStatus"
import { markCollection, markPulls, setAccounts } from "./watchStore"

const UNSAVED = "Your Collection wasn't overwritten."
/** The veteran file comes minutes after the other two, once the game lists them. */
const NOT_ALL = "This account's files aren't all there yet."

/** Why it stopped. `again`: worth another try by itself. `half`: the veterans are saved already. */
export interface OverwriteFailure {
	said: string
	half: boolean
	again: boolean
}

const count = (rows: number, noun: string) => `${rows} ${noun}${rows === 1 ? "" : "s"}`

/** "done", what stopped it, or null: the watch ended meanwhile. */
export async function overwriteCollection({ client, folder, id, veteransSaved, still }: {
	client: QueryClient
	folder: DirectoryHandle
	/** The account the player said yes to: files that say another are not sent. */
	id: number
	/** The account holds this one's veterans: an earlier try got that far. */
	veteransSaved: boolean
	still: () => boolean
}): Promise<"done" | "signed-out" | OverwriteFailure | null> {
	let half = veteransSaved
	const work = openCollectionWork()
	const saved = (queryKey: QueryKey) => {
		tellTabs({ kind: "saved", keys: [queryKey] })
		return client.invalidateQueries({ queryKey })
	}
	try {
		const catalogue = await pvpCatalogueFetch()
		if (!catalogue.ok) throw new HttpError(catalogue.status, "")
		await work.know(await catalogue.arrayBuffer())
		const read: { [Kind in ExportKind]?: Extract<FileReport, { kind: Kind }> } = {}
		for (const file of await collectionFiles(folder)) {
			const report = await work.read(file, COLLECTION_FILES[file.name as keyof typeof COLLECTION_FILES])
			if (report.kind === "veterans") read.veterans = report
			else if (report.kind === "umas") read.umas = report
			else if (report.kind === "support_cards") read.support_cards = report
		}
		const { veterans, umas, support_cards: cards } = read
		const theirs = (list: { accounts: number[] }) => list.accounts.length === 1 && list.accounts[0] === id
		if (!veterans || !umas || !cards || !theirs(veterans) || !theirs(cards) || !umasFit(veterans, umas)) return { said: NOT_ALL, half, again: true }

		if (!half) {
			const packed = await work.packVeterans([], true)
			if (!packed || !still()) return null
			const response = await trainedUmaImport(packed)
			if (!response.ok) throw await importRefusal(response, UNSAVED)
			void response.body?.cancel()
			half = true
			void saved(trainedUmaKeys.all)
		}
		// Taps of the grid still waiting are of the list about to go.
		await flushRoster(client)
		const packed = await work.packRoster({ replace: true })
		if (!packed || !still()) return null
		const response = await rosterImport(packed)
		if (!response.ok) throw await importRefusal(response, "")
		void response.body?.cancel()
		void saved(rosterKeys.all)

		// A new Collection: nobody left out of the old one, and these contents are no news.
		markCollection(() => ({ unticked: [], told: {}, saved: { veterans: veterans.key, umas: umas.key, support_cards: cards.key }, sentAt: Date.now() }))
		markPulls((marks) => ({ ...marks, replaced: true }))
		setAccounts((was) => ({ ...was, asked: null, replacing: null }))
		const text = [count(veterans.veterans.length, "veteran"), count(umas.count, "uma"), count(cards.count, "card")].join(", ")
		reportStatus("collection", { waiting: null, failing: null, last: { text, at: Date.now() } })
		toast.success("Collection overwritten.", { description: text })
		return "done"
	} catch (error) {
		const status = error instanceof HttpError ? error.status : 0
		if (status === 401) return "signed-out"
		// The API's own sentence where it gave one, never the browser's "Failed to fetch".
		const reason = error instanceof HttpError ? error.message : ""
		return { said: half ? `Only your veterans were overwritten. ${reason}`.trimEnd() : reason || UNSAVED, half, again: !isRefusal(error) }
	} finally {
		work.close()
	}
}
