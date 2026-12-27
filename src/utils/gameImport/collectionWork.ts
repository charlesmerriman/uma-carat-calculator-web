/**
 * Everything about umadump's three Collection files, and its gacha history,
 * that is too heavy for the page: parsing them (the veteran file is 3.5 MB),
 * comparing them with the account, and packing what is sent. It runs in a Web Worker
 * (collection.worker.ts); services/collectionWorker.ts is the page's side, and
 * says who uses it: the umadump watch, and the Collection's import panel.
 *
 * WHAT CROSSES is small, or bytes nobody has parsed: a File going in (a handle,
 * not its text), the API's answers going in as bytes, counts and preview lines
 * coming out, and the gzipped body of a request. It makes no request itself:
 * the sign-in belongs to the page.
 *
 * It keeps the rows of the files it read until it is closed, one list a kind.
 *
 * THE GACHA HISTORY (umadumpGacha.ts) goes its own way, since an import of it
 * adds and never replaces: `read` checks it and holds its draws, `knowPulls`
 * brings the site's cards and banners, `pulls` says what it comes to and
 * `packPulls` what to send.
 */

import type { PvpCatalogue } from "../../types/pvpTeam"
import type { GameGacha } from "../../types/pullRecord"
import type { Roster } from "../../types/roster"
import type { TrainedUma } from "../../types/trainedUma"
import { gzipText } from "../../services/gzipBody"
import { cardsKey, compareCards, compareUmas, compareVeterans, isNews, keyOf, sharesVeteran, umasKey, veteransKey, type CollectionChanges, type KnownVeteran } from "./collectionDiff"
import { accountsIn } from "./gameAccount"
import { gameIdsOf, type GameIds } from "./gameIds"
import { isGachaHistory, pullBodies, pullIdsOf, readGachaHistory, sortDraws, tallyDraws, type GachaDraw, type GachaSummary, type PullIds } from "./umadumpGacha"
import { detectExportFile, readOwnedCards, readOwnedUmas, type ExportKind, type OwnedCardItem, type OwnedUmaItem } from "./umadumpRoster"
import { readVeteranFile, toImportItem, type ImportedVeteran } from "./umadumpVeterans"

/** One veteran as the import preview lists her. */
export type PreviewVeteran = Pick<ImportedVeteran, "import_key" | "uma" | "speed" | "stamina" | "power" | "guts" | "wit" | "borrowed"> & { skillCount: number }

/**
 * What a file turned out to be. `key` names its contents (collectionDiff.ts).
 * `accounts`: the game accounts its rows name (gameAccount.ts), one, or none in
 * the uma file and in a file without ids. `outfits`: the ones the player trained
 * a veteran in, or owns (`umasFit`).
 */
export type FileReport =
	| { kind: "veterans"; key: string; accounts: number[]; outfits: number[]; veterans: PreviewVeteran[]; unknownUmas: number; unknownSkills: number }
	| { kind: "umas"; key: string; accounts: number[]; outfits: number[]; count: number; unknown: number }
	| { kind: "support_cards"; key: string; accounts: number[]; count: number; unknown: number; maxed: number }
	/** `leftOut`: draws of a kind the site can't read yet. */
	| { kind: "pulls"; leftOut: number }
	/** `whole` false: no JSON, so perhaps still being written. `error`: a file of ours, but not one this can read. */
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

/** What a gacha history comes to. `key` names what would be sent. */
export interface PullsReport extends GachaSummary {
	key: string
}

/** Past this a file isn't one umadump writes: years of pulls are 20 MB. */
const FILE_MAX_BYTES = 64 * 1024 * 1024

/** The player said yes to overwriting (the API's game_account.py). */
const REPLACE = { replace_account: true }

async function pack(payload: object, rows: number): Promise<PackedBody> {
	const text = JSON.stringify(payload)
	const packed = await gzipText(text)
	return { body: packed ?? text, gzipped: packed !== null, rows }
}
const parse = <T>(bytes: ArrayBuffer) => JSON.parse(new TextDecoder().decode(bytes)) as T

export function makeCollectionWork() {
	const ids = { umas: new Map<number, number>(), cards: new Map<number, number>(), skills: new Map<number, number>() }
	const held: { veterans?: ImportedVeteran[]; umas?: OwnedUmaItem[]; support_cards?: OwnedCardItem[]; draws?: GachaDraw[] } = {}
	let pullIds: PullIds = { cards: [], gachas: [] }

	const readAs = (kind: ExportKind, json: unknown): FileReport => {
		const accounts = accountsIn((json as Array<Record<string, unknown>>).map((row) => row.viewer_id))
		if (kind === "veterans") {
			const result = readVeteranFile(json, ids.umas, ids.skills)
			if (!result.ok) return { kind: null, whole: true, error: result.error }
			held.veterans = result.veterans
			const veterans = result.veterans.map(({ import_key, uma, speed, stamina, power, guts, wit, borrowed, skills }) => ({
				import_key, uma, speed, stamina, power, guts, wit, borrowed, skillCount: skills.length,
			}))
			const outfits = [...new Set(result.veterans.flatMap((veteran) => (veteran.borrowed ? [] : [veteran.uma])))]
			return { kind, key: veteransKey(result.veterans), accounts, outfits, veterans, unknownUmas: result.unknownUmas, unknownSkills: result.unknownSkills }
		}
		const rows = json as Array<Record<string, unknown>>
		if (kind === "umas") {
			const { items, unknown } = readOwnedUmas(rows, ids.umas)
			held.umas = items
			return { kind, key: umasKey(items), accounts, outfits: items.map((item) => item.uma), count: items.length, unknown }
		}
		const { items, unknown } = readOwnedCards(rows, ids.cards)
		held.support_cards = items
		return { kind, key: cardsKey(items), accounts, count: items.length, unknown, maxed: items.filter((item) => item.limit_break >= 4).length }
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
			if (file.size > FILE_MAX_BYTES) return { kind: null, whole: true, error: "it's too large." }
			let json: unknown
			try {
				json = JSON.parse(await file.text())
			} catch {
				return { kind: null, whole: false }
			}
			if (!as && isGachaHistory(json)) {
				const history = readGachaHistory(json)
				if (!history.ok) return { kind: null, whole: true, error: history.error }
				held.draws = history.draws
				return { kind: "pulls", leftOut: history.leftOut }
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
		/** The site's cards and banners, from the API's bytes or from an earlier worker. Before `pulls`. Hands them back. */
		knowPulls: async (from: PullIds | { catalogue: ArrayBuffer; gachas: ArrayBuffer }): Promise<PullIds> =>
			(pullIds = "catalogue" in from ? pullIdsOf(parse<PvpCatalogue>(from.catalogue), parse<{ gachas: GameGacha[] }>(from.gachas).gachas) : from),
		/** What the gacha history read comes to, banner by banner. */
		pulls: async (): Promise<PullsReport> => {
			const { byBanner, unknownBanners, unknownCards } = sortDraws(held.draws ?? [], pullIds)
			return { banners: [...byBanner].map(([gacha, draws]) => tallyDraws(gacha, draws)), unknownBanners, unknownCards, key: keyOf([...byBanner]) }
		},
		/** POST /pull-records/import's bodies. `useFile`: banners whose typed record the player gives up for the file's. `without`: ones they keep, which aren't sent. */
		packPulls: async ({ useFile = [], without = [] }: { useFile?: number[]; without?: number[] } = {}): Promise<string[]> => {
			const { byBanner } = sortDraws(held.draws ?? [], pullIds)
			for (const gacha of without) byBanner.delete(gacha)
			return pullBodies(byBanner, new Set(useFile))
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
		/** Whether the veterans read share one with these, the account's (sharesVeteran). */
		sharesVeteran: async (account: KnownVeteran[]): Promise<boolean> => sharesVeteran(held.veterans ?? [], account),
		/** POST /trained-umas/import's body: every veteran read but those left `unticked`. `replace`: another game account's take the place of the ones held. */
		packVeterans: async (unticked: number[], replace = false): Promise<PackedBody | null> => {
			if (!held.veterans) return null
			const without = new Set(unticked)
			const items = held.veterans.filter((veteran) => !without.has(veteran.import_key)).map(toImportItem)
			return pack({ items, ...(replace ? REPLACE : {}) }, items.length)
		},
		/** POST /roster/import's body: the lists read, or `only` these of them. One not read isn't in it, so it isn't replaced. */
		packRoster: async ({ replace = false, only }: { replace?: boolean; only?: ExportKind[] } = {}): Promise<PackedBody | null> => {
			const listOf = <Kind extends "umas" | "support_cards">(kind: Kind) => (!only || only.includes(kind) ? held[kind] : undefined)
			const umas = listOf("umas")
			const support_cards = listOf("support_cards")
			if (!umas && !support_cards) return null
			return pack({ ...(umas ? { umas } : {}), ...(support_cards ? { support_cards } : {}), ...(replace ? REPLACE : {}) }, (umas?.length ?? 0) + (support_cards?.length ?? 0))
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
