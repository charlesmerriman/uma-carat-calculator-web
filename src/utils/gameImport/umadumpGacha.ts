/**
 * Reads umadump's gacha history (`gacha_history.json`) in the browser, into the
 * draws POST /pull-records/import takes (notes/pull-history-plan.md, "The two
 * attachments"; umadump's own writer is its gacha_postprocess.py).
 *
 * THE FILE is two lists. `gacha_exec_history_array`: one row a DRAW, a press of
 * the button (when, on which banner, how many cards, what it cost).
 * `gacha_reward_history_array`: one row a CARD.
 *
 * WHICH CARDS CAME FROM WHICH DRAW. Both carry the game's id for the draw, but
 * umadump writes 0 until the player has opened the Gacha History window, and in
 * practice a third of the draws have it. So:
 *   - a real id: the cards with the same one.
 *   - id 0: the draws oldest first take the cards in the order they stand,
 *     which is how umadump writes them.
 * Every draw must then have all its cards, numbered 1 to n and of its own kind,
 * and no card may be left over. A file that doesn't line up was cut short or
 * edited, and is refused whole: half of it would give one pull's cards to another.
 *
 * WHAT IS KEPT AND SENT of a draw is its second, how many cards, how it was paid
 * for, its carats, and the ★3 umas and SSR cards (★2 and SR too on a guaranteed
 * ticket's banner). Not the draw's id. The player's game account id isn't in the
 * file at all: it is the name of the folder it lies in, which nothing here sees.
 *
 * RECOGNISED BY SHAPE, NEVER BY NAME. umadump's file per banner
 * (`history_000.json`) has the same shape and reads the same.
 */

import type { GameGacha, PullCounts, PulledCard } from "../../types/pullRecord"
import type { PvpCatalogue } from "../../types/pvpTeam"
import { TOP_RARITY, lowestKept } from "../pullHistory"

/** The API's ceilings (views/pull_record.py): a draw past them isn't one the game makes. */
const DRAW_COUNT_MAX = 100
const DRAW_CARATS_MAX = 100_000
const ID_MAX = 2_147_483_647
/** What one request takes. A longer history goes in parts. */
const IMPORT_DRAWS_MAX = 5_000
const IMPORT_BANNERS_MAX = 500
/** The tutorial's two banners: not on the site's list, and no news to the player. */
const TUTORIAL_MAX = 10_999

/** How a draw was paid for, by its number on the wire (the API's pull_draws.COUNTS). */
export const DRAW_COUNTS = ["full_price_pulls", "daily_pulls", "free_pulls", "ticket_pulls"] as const satisfies ReadonlyArray<keyof PullCounts>
const [FULL_PRICE, DAILY, FREE, TICKET] = [0, 1, 2, 3]

/** One draw, with every card it gave. */
export interface GachaDraw {
	gacha: number
	/** Seconds since 1970, UTC: with the count, what the API knows a draw again by. */
	time: number
	count: number
	/** An index into DRAW_COUNTS. */
	kind: number
	carats: number
	/** Game ids, in the order they came. */
	cards: number[]
}

/** A draw as the API takes it. */
export type SentDraw = [time: number, count: number, kind: number, carats: number, cards: number[]]

export type GachaFileResult =
	/** `leftOut`: whole draws of a kind this doesn't know, or without a date. */
	| { ok: true; draws: GachaDraw[]; leftOut: number }
	| { ok: false; error: string }

const BROKEN = "it was cut short or edited, so none of it was read."

type Row = Record<string, unknown>
const isRow = (value: unknown): value is Row => typeof value === "object" && value !== null && !Array.isArray(value)
const whole = (value: unknown, least: number, most: number): value is number => typeof value === "number" && Number.isInteger(value) && value >= least && value <= most

/** Whether this JSON is a gacha history, whole or not. */
export const isGachaHistory = (json: unknown): json is Row =>
	isRow(json) && Array.isArray(json.gacha_exec_history_array) && Array.isArray(json.gacha_reward_history_array)

/** "2026-10-14 20:21:00", UTC, in seconds. Null for "0000-00-00 00:00:00", umadump's word for no time; undefined for anything else. */
function secondOf(text: unknown): number | null | undefined {
	const parts = typeof text === "string" ? /^(\d{4})-(\d\d)-(\d\d) (\d\d):(\d\d):(\d\d)$/.exec(text) : null
	if (!parts) return undefined
	const [year, month, day, hour, minute, second] = parts.slice(1).map(Number)
	if (year === 0) return null
	// By its numbers, never `new Date(text)`, which reads it in the player's own zone.
	const at = Date.UTC(year, month - 1, day, hour, minute, second)
	return new Date(at).toISOString().slice(0, 19).replace("T", " ") === text ? at / 1000 : undefined
}

/** How it was paid for, or null: a kind of draw nobody has seen in a file yet (a Select Step-Up's, say). */
function kindOf(row: Row): number | null {
	if (row.draw_type === 2 && row.cost_id === 0) return DAILY
	if (row.draw_type !== 1) return null
	if (row.cost_id !== 0) return TICKET
	return row.cost_count === 0 ? FREE : FULL_PRICE
}

/** A row of the first list, checked. */
interface Exec {
	id: number
	gacha: number
	cardType: number
	kind: number | null
	count: number
	carats: number
	time: number | null
	written: string
}

function execOf(row: unknown): Exec | null {
	if (!isRow(row)) return null
	const { exec_history_id: id, gacha_id: gacha, gacha_card_type: cardType, draw_type, draw_num: count, cost_id, cost_count: cost, create_time: written } = row
	const time = secondOf(written)
	if (
		time === undefined || typeof written !== "string" || !whole(id, 0, Number.MAX_SAFE_INTEGER) || !whole(gacha, 1, ID_MAX) || !whole(cardType, 1, 9) ||
		!whole(draw_type, 0, 99) || !whole(count, 1, DRAW_COUNT_MAX) || !whole(cost_id, 0, ID_MAX) || !whole(cost, 0, DRAW_CARATS_MAX)
	)
		return null
	return { id, gacha, cardType, kind: kindOf(row), count, carats: cost_id === 0 ? cost : 0, time, written }
}

export function readGachaHistory(json: unknown): GachaFileResult {
	const broken: GachaFileResult = { ok: false, error: BROKEN }
	if (!isGachaHistory(json)) return broken
	const execs: Exec[] = []
	for (const row of json.gacha_exec_history_array as unknown[]) {
		const exec = execOf(row)
		if (!exec) return broken
		execs.push(exec)
	}
	const byId = new Map<number, Row[]>()
	for (const row of json.gacha_reward_history_array as unknown[]) {
		if (!isRow(row) || !whole(row.exec_history_id, 0, Number.MAX_SAFE_INTEGER) || !whole(row.card_id, 1, ID_MAX)) return broken
		const same = byId.get(row.exec_history_id)
		if (same) same.push(row)
		else byId.set(row.exec_history_id, [row])
	}
	const live = byId.get(0) ?? []
	let taken = 0

	/** The cards of one draw, or null when they aren't all there. */
	const cardsOf = (exec: Exec): number[] | null => {
		let rows: Row[]
		if (exec.id === 0) {
			rows = live.slice(taken, taken + exec.count)
			taken += exec.count
		} else {
			rows = [...(byId.get(exec.id) ?? [])].sort((a, b) => Number(a.disp_order) - Number(b.disp_order))
			byId.delete(exec.id)
		}
		if (rows.length !== exec.count) return null
		return rows.every((row, at) => row.disp_order === at + 1 && row.card_type === exec.cardType) ? rows.map((row) => row.card_id as number) : null
	}

	// Oldest first, as the cards stand. The file has the draws newest first, umas apart from support cards.
	const waiting = execs.reverse().sort((a, b) => (a.written < b.written ? -1 : a.written > b.written ? 1 : 0))
	const draws: GachaDraw[] = []
	let leftOut = 0
	while (waiting.length > 0) {
		// An uma draw and a support draw in the same second: the next card says whose turn it is.
		const [next] = waiting
		const at = next.id === 0 ? waiting.findIndex((each) => each.written === next.written && each.id === 0 && each.cardType === live[taken]?.card_type) : 0
		if (at < 0) return broken
		const [exec] = waiting.splice(at, 1)
		const cards = cardsOf(exec)
		if (!cards) return broken
		const { gacha, time, count, kind, carats } = exec
		if (gacha <= TUTORIAL_MAX) continue
		if (time === null || kind === null) leftOut += 1
		else draws.push({ gacha, time, count, kind, carats, cards })
	}
	byId.delete(0)
	if (taken !== live.length || byId.size > 0) return broken
	return { ok: true, draws, leftOut }
}

/** What reading a history needs of the site: which cards there are, and the banners. */
export interface PullIds {
	/** Every card by its game id, with its rarity (3 is ★3 or SSR). */
	cards: Array<[gameId: number, rarity: number]>
	/** Every banner by its id, with the lowest rarity kept there. */
	gachas: Array<[id: number, lowest: number]>
}

export function pullIdsOf(catalogue: Pick<PvpCatalogue, "umas" | "support_cards">, gachas: ReadonlyArray<Pick<GameGacha, "id" | "kind">>): PullIds {
	const cards = [...catalogue.umas, ...catalogue.support_cards.filter((card) => !card.placeholder)]
	return {
		cards: cards.flatMap(({ game_id, rarity }): PullIds["cards"] => (game_id ? [[game_id, rarity ?? TOP_RARITY]] : [])),
		gachas: gachas.map(({ id, kind }) => [id, lowestKept(kind)]),
	}
}

/** One banner of the file, as the preview lists it. */
export interface FileBanner extends PullCounts {
	gacha: number
	carats: number
	cards: PulledCard[]
}

export interface GachaSummary {
	banners: FileBanner[]
	/** Banners the site doesn't have yet: their pulls stay in the player's file until it does. */
	unknownBanners: number
	/** Cards the site doesn't have yet, copies counted. */
	unknownCards: number
}

/** The draws by banner, with only the cards a record keeps. */
export function sortDraws(draws: readonly GachaDraw[], known: PullIds): { byBanner: Map<number, SentDraw[]>; unknownBanners: number; unknownCards: number } {
	const rarities = new Map(known.cards)
	const lowest = new Map(known.gachas)
	const byBanner = new Map<number, SentDraw[]>()
	const unknown = new Set<number>()
	let unknownCards = 0
	for (const { gacha, time, count, kind, carats, cards } of draws) {
		const least = lowest.get(gacha)
		if (least === undefined) {
			unknown.add(gacha)
			continue
		}
		const kept = cards.filter((card) => {
			const rarity = rarities.get(card)
			if (rarity === undefined) unknownCards += 1
			return rarity !== undefined && rarity >= least
		})
		const sent: SentDraw = [time, count, kind, carats, kept]
		const same = byBanner.get(gacha)
		if (same) same.push(sent)
		else byBanner.set(gacha, [sent])
	}
	return { byBanner, unknownBanners: unknown.size, unknownCards }
}

/** What one banner's draws add up to: the API's own sums (pull_draws.tally). */
export function tallyDraws(gacha: number, draws: readonly SentDraw[]): FileBanner {
	const banner: FileBanner = { gacha, full_price_pulls: 0, daily_pulls: 0, free_pulls: 0, ticket_pulls: 0, carats: 0, cards: [] }
	const copies = new Map<number, number>()
	for (const [, count, kind, carats, cards] of draws) {
		banner[DRAW_COUNTS[kind]] += count
		banner.carats += carats
		for (const card of cards) copies.set(card, (copies.get(card) ?? 0) + 1)
	}
	banner.cards = [...copies].map(([card, pulled]) => ({ card, pulled, exchanged: 0 }))
	return banner
}

/** The bodies of POST /pull-records/import: one, or more when the history is past what one takes. */
export function pullBodies(byBanner: ReadonlyMap<number, SentDraw[]>, useFile: ReadonlySet<number>): string[] {
	const parts: Array<{ size: number; banners: Array<{ gacha: number; use_file: boolean; draws: SentDraw[] }> }> = []
	for (const [gacha, draws] of byBanner) {
		let part = parts.at(-1)
		if (!part || part.size + draws.length > IMPORT_DRAWS_MAX || part.banners.length === IMPORT_BANNERS_MAX) {
			part = { size: 0, banners: [] }
			parts.push(part)
		}
		part.size += draws.length
		part.banners.push({ gacha, use_file: useFile.has(gacha), draws })
	}
	return parts.map(({ banners }) => JSON.stringify({ banners }))
}
