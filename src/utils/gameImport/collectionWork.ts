/**
 * Everything about umadump's three Collection files that is too heavy for the
 * page: parsing them (the veteran file is 3.5 MB), comparing them with the
 * account, and packing what is sent. It runs in a Web Worker
 * (collection.worker.ts); services/collectionWorker.ts is the page's side, and
 * says who uses it: the umadump watch, and the Collection's import panel.
 *
 * WHAT CROSSES is small, or bytes nobody has parsed: a File going in (a handle,
 * not its text), the API's answers going in as bytes, counts and preview lines
 * coming out, and the gzipped body of a request. It makes no request itself:
 * the sign-in belongs to the page.
 *
 * It keeps the rows of the files it read until it is closed, one list a kind.
 */

import type { PvpCatalogue } from "../../types/pvpTeam"
import type { Roster } from "../../types/roster"
import type { TrainedUma } from "../../types/trainedUma"
import { gzipText } from "../../services/gzipBody"
import { cardsKey, compareCards, compareUmas, compareVeterans, isNews, umasKey, veteransKey, type CollectionChanges } from "./collectionDiff"
import { gameIdsOf, type GameIds } from "./gameIds"
import { detectExportFile, readOwnedCards, readOwnedUmas, type ExportKind, type OwnedCardItem, type OwnedUmaItem } from "./umadumpRoster"
import { readVeteranFile, toImportItem, type ImportedVeteran } from "./umadumpVeterans"

/** One veteran as the import preview lists her. */
export type PreviewVeteran = Pick<ImportedVeteran, "import_key" | "uma" | "speed" | "stamina" | "power" | "guts" | "wit" | "borrowed"> & { skillCount: number }

/** What a file turned out to be. `key` names its contents (collectionDiff.ts). */
export type FileReport =
	| { kind: "veterans"; key: string; veterans: PreviewVeteran[]; unknownUmas: number; unknownSkills: number }
	| { kind: "umas"; key: string; count: number; unknown: number }
	| { kind: "support_cards"; key: string; count: number; unknown: number; maxed: number }
	/** `whole` false: no JSON, so perhaps still being written. `error`: a veteran file, but not one this can read. */
	| { kind: null; whole: boolean; error?: string }

export interface Comparison {
	/** Of the kinds read and compared, those that differ from the account. */
	changes: CollectionChanges
	/** Veterans left unticked once that the account holds after all. */
	tickedSince: number[]
}

/** A request body. `gzipped` false where the browser can't compress. */
export interface PackedBody {
	body: ArrayBuffer | string
	gzipped: boolean
	/** How many rows it holds: what replaces a list, so none of them empties it. */
	rows: number
}

async function pack(payload: object, rows: number): Promise<PackedBody> {
	const text = JSON.stringify(payload)
	const packed = await gzipText(text)
	return { body: packed ?? text, gzipped: packed !== null, rows }
}
const parse = <T>(bytes: ArrayBuffer) => JSON.parse(new TextDecoder().decode(bytes)) as T

export function makeCollectionWork() {
	const ids = { umas: new Map<number, number>(), cards: new Map<number, number>(), skills: new Map<number, number>() }
	const held: { veterans?: ImportedVeteran[]; umas?: OwnedUmaItem[]; support_cards?: OwnedCardItem[] } = {}

	const readAs = (kind: ExportKind, json: unknown): FileReport => {
		if (kind === "veterans") {
			const result = readVeteranFile(json, ids.umas, ids.skills)
			if (!result.ok) return { kind: null, whole: true, error: result.error }
			held.veterans = result.veterans
			const veterans = result.veterans.map(({ import_key, uma, speed, stamina, power, guts, wit, borrowed, skills }) => ({
				import_key, uma, speed, stamina, power, guts, wit, borrowed, skillCount: skills.length,
			}))
			return { kind, key: veteransKey(result.veterans), veterans, unknownUmas: result.unknownUmas, unknownSkills: result.unknownSkills }
		}
		const rows = json as Array<Record<string, unknown>>
		if (kind === "umas") {
			const { items, unknown } = readOwnedUmas(rows, ids.umas)
			held.umas = items
			return { kind, key: umasKey(items), count: items.length, unknown }
		}
		const { items, unknown } = readOwnedCards(rows, ids.cards)
		held.support_cards = items
		return { kind, key: cardsKey(items), count: items.length, unknown, maxed: items.filter((item) => item.limit_break >= 4).length }
	}

	return {
		/** The site's ids, from the catalogue's bytes or from an earlier worker. Before `read`. Hands them back. */
		know: async (from: GameIds | ArrayBuffer): Promise<GameIds> => {
			const known = "umas" in from ? from : gameIdsOf(parse<PvpCatalogue>(from))
			ids.umas = new Map(known.umas)
			ids.cards = new Map(known.cards)
			ids.skills = new Map(known.skills)
			return known
		},
		/**
		 * Read one file. With `as`, for a file nobody looks at before it is saved:
		 * it must be that kind and hold something the site knows. An import
		 * replaces the whole list, so an empty one would remove everything. What
		 * was read of that kind before goes too: only what the file says now counts.
		 */
		read: async (file: File, as?: ExportKind): Promise<FileReport> => {
			if (as) delete held[as]
			let json: unknown
			try {
				json = JSON.parse(await file.text())
			} catch {
				return { kind: null, whole: false }
			}
			const kind = detectExportFile(json)
			if (kind === null || (as && kind !== as)) return { kind: null, whole: true }
			const report = readAs(kind, json)
			if (as && !held[as]?.length) {
				delete held[as]
				return { kind: null, whole: true }
			}
			return report
		},
		/** Compare what was read with the account: the bytes GET /trained-umas and GET /roster answered. */
		compare: async ({ veterans, roster, unticked }: { veterans?: ArrayBuffer; roster?: ArrayBuffer; unticked: number[] }): Promise<Comparison> => {
			const changes: CollectionChanges = {}
			let tickedSince: number[] = []
			if (veterans && held.veterans) {
				const { tickedSince: ticked, ...found } = compareVeterans(held.veterans, parse<TrainedUma[]>(veterans), new Set(unticked))
				tickedSince = ticked
				if (isNews(found)) changes.veterans = found
			}
			const owned = roster && parse<Roster>(roster)
			if (owned && held.umas) {
				const found = compareUmas(held.umas, owned.umas)
				if (isNews(found)) changes.umas = found
			}
			if (owned && held.support_cards) {
				const found = compareCards(held.support_cards, owned.support_cards)
				if (isNews(found)) changes.support_cards = found
			}
			return { changes, tickedSince }
		},
		/** POST /trained-umas/import's body: every veteran read but those left `unticked`. */
		packVeterans: async (unticked: number[]): Promise<PackedBody | null> => {
			if (!held.veterans) return null
			const without = new Set(unticked)
			const items = held.veterans.filter((veteran) => !without.has(veteran.import_key)).map(toImportItem)
			return pack({ items }, items.length)
		},
		/** POST /roster/import's body: the lists read. One not read isn't in it, so it isn't replaced. */
		packRoster: async (): Promise<PackedBody | null> => {
			const { umas, support_cards } = held
			if (!umas && !support_cards) return null
			return pack({ ...(umas ? { umas } : {}), ...(support_cards ? { support_cards } : {}) }, (umas?.length ?? 0) + (support_cards?.length ?? 0))
		},
	}
}

type Work = ReturnType<typeof makeCollectionWork>
export type WorkMethod = keyof Work
/** One question to the worker, and its answer. */
export interface WorkQuestion {
	id: number
	method: WorkMethod
	args: unknown[]
}
export interface WorkAnswer {
	id: number
	value?: unknown
	failed?: string
}
export type { Work }
