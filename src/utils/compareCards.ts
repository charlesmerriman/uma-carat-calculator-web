/**
 * Comparing support cards (/app/compare; notes/card-compare-plan.md): the
 * comparison as a list of columns, how it is written in the address, and the
 * table's rows. Pure, so the numbers have plain tests.
 *
 * A comparison is kept as text, "30028:4,30028:2,30086:4:off": each card's
 * GAME id (it never changes, so an old link keeps working), its limit break,
 * and "off" when the unique effect is switched off. The same card may be there
 * several times, once per limit break being compared.
 *
 * Every number is `effectReading`'s (utils/encyclopedia.ts), the reader behind
 * the card list's "By effect" sort, so the two pages can't disagree and the
 * rule for how a unique effect combines lives in one place.
 */

import type { CardEffectsData, CardEffectsRow } from "../types/encyclopedia"
import { effectReading, effectValue } from "./encyclopedia"
import type { AddressFilter } from "./listAddress"
import { FACILITY_LEVELS, MOODS, TRAININGS } from "./trainingGains"

/** One card at every limit break, and as many columns as a phone has room for. */
export const MAX_COMPARED = 5

/** By limit break, 0 to 4. */
export const COMPARE_LIMIT_BREAKS = ["0LB", "1LB", "2LB", "3LB", "MLB"] as const
const MLB = 4

/** Where the tab keeps the comparison (hooks/useRememberedFilter.ts). */
export const COMPARE_KEY = "compare:cards"

/** And the Training table's choices. */
export const COMPARE_TRAINING_KEYS = {
	training: "compare:training", scenario: "compare:scenario", level: "compare:level", mood: "compare:mood",
} as const

/**
 * The comparison in the address (hooks/useListAddress.ts),
 * "?cards=30028:4,30028:2&training=wit&scenario=1&level=3&mood=good". A choice
 * at its default isn't written. A scenario is the game's id; the page reads one
 * it doesn't know as the one running.
 */
export const COMPARE_ADDRESS: readonly AddressFilter[] = [
	{ param: "cards", key: COMPARE_KEY, allow: /^[1-9]\d{0,8}:[0-4](:off)?$/, many: true, repeats: true, most: MAX_COMPARED },
	{ param: "training", key: COMPARE_TRAINING_KEYS.training, fallback: "speed", allow: TRAININGS },
	{ param: "scenario", key: COMPARE_TRAINING_KEYS.scenario, allow: /^[1-9]\d{0,3}$/ },
	{ param: "level", key: COMPARE_TRAINING_KEYS.level, fallback: "1", allow: FACILITY_LEVELS },
	{ param: "mood", key: COMPARE_TRAINING_KEYS.mood, fallback: "great", allow: MOODS },
]

export interface ComparedCard {
	/** The card's game id, as in its page's address. */
	gameId: number
	/** 0 to 4. */
	limitBreak: number
	/** Whether the unique effect counts. */
	unique: boolean
}

/** The comparison a stored text or a link holds. A piece that makes no sense is dropped, and so is a sixth card. */
export function readCompared(text: string): ComparedCard[] {
	return text
		.split(",")
		.map((piece) => /^([1-9]\d{0,8}):([0-4])(:off)?$/.exec(piece))
		.filter((match) => match !== null)
		.map(([, gameId, limitBreak, off]) => ({ gameId: Number(gameId), limitBreak: Number(limitBreak), unique: off === undefined }))
		.slice(0, MAX_COMPARED)
}

export function writeCompared(cards: readonly ComparedCard[]): string {
	return cards.map((card) => `${card.gameId}:${card.limitBreak}${card.unique ? "" : ":off"}`).join(",")
}

/** `cards` with one more at the end, at max limit break unless told otherwise. Unchanged when it is full. */
export function addCompared(cards: readonly ComparedCard[], gameId: number, limitBreak: number = MLB): ComparedCard[] {
	if (cards.length >= MAX_COMPARED) return [...cards]
	return [...cards, { gameId, limitBreak, unique: true }]
}

/**
 * `cards` with the card at `index` once more, at the next limit break down it
 * isn't compared at yet (from the bottom, round to the top). It goes after the
 * last of that card's own run, so pressing copy on MLB four times reads MLB,
 * 3LB, 2LB, 1LB, 0LB. Unchanged when it is full.
 */
export function copyCompared(cards: readonly ComparedCard[], index: number): ComparedCard[] {
	const card = cards[index]
	if (!card || cards.length >= MAX_COMPARED) return [...cards]
	const taken = new Set(cards.filter((other) => other.gameId === card.gameId).map((other) => other.limitBreak))
	// At most four are taken here, so one of the five is always free.
	let limitBreak = card.limitBreak
	do limitBreak = limitBreak === 0 ? MLB : limitBreak - 1
	while (taken.has(limitBreak))
	let end = index + 1
	while (cards[end]?.gameId === card.gameId) end += 1
	return [...cards.slice(0, end), { ...card, limitBreak }, ...cards.slice(end)]
}

/** Whether the unique effect gives this card a number of its own at `limitBreak`: only then is there anything to switch off. */
export function uniqueCounts(row: CardEffectsRow | undefined, limitBreak: number): boolean {
	const unique = row?.unique
	if (!row || !unique) return false
	return unique.level <= (row.caps[limitBreak] ?? 0) && Object.keys(unique.values).length > 0
}

export interface CompareCell {
	/** The value as the game writes it: "15%". */
	text: string
	/** The unique's part depends on something, so the value is the most it gives. */
	upTo: boolean
	/** The unique has a part nobody has decoded, so the card may give more. */
	unsure: boolean
	/** The unique may not be unlocked yet at this limit break, so the card may give less. */
	estimated: boolean
}

export interface CompareRow {
	key: string
	label: string
	/** One per column; null where the card doesn't have it (yet). */
	cells: (CompareCell | null)[]
}

/**
 * A row for every effect any of these cards has at ANY limit break, its unique
 * included, in the game's own order. Which rows there are never depends on a
 * column's limit break or switch, so changing one moves nothing.
 */
export function compareRows(cards: readonly { row: CardEffectsRow | undefined; limitBreak: number; unique: boolean }[], data: CardEffectsData): CompareRow[] {
	const given = new Set(cards.flatMap(({ row }) => (row ? [...Object.keys(row.effects), ...Object.keys(row.unique?.values ?? {})] : [])))
	return data.types
		.filter((type) => given.has(String(type.type)))
		.map((type) => ({
			key: String(type.type),
			label: type.name,
			cells: cards.map(({ row, limitBreak, unique }) => {
				const reading = row ? effectReading(unique ? row : { ...row, unique: null }, type.type, limitBreak) : null
				return reading && { text: effectValue(reading.value, type.format), upTo: reading.varies, unsure: reading.unsure, estimated: reading.estimated }
			}),
		}))
}
