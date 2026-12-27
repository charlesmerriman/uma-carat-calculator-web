/**
 * What umadump's three files change in the Collection: which veterans are new,
 * gone or changed, and which umas and cards are new, gone or changed
 * (notes/umadump-watch-plan.md, "Collection asks"). Pure, and run in the
 * worker (collectionWork.ts); the umadump watch says the result in one line.
 *
 * THE SERVER DECIDES what an import does (trained_umas.import_veterans,
 * roster.import_roster); this only foresees it, by the same rules:
 *   - A veteran is the same one when her number (`import_key`), outfit and
 *     training time agree, an unknown time counting as agreeing. The number
 *     alone is unique only inside one game account.
 *   - Only `source === "import"` veterans are looked at. One typed in, or from
 *     any other source, is neither gone nor changed.
 *   - One kept for a logged run (`missing_from_import`) isn't gone a second
 *     time; back in the file, she is new.
 *   - Umas and cards: the file is the whole list, hand edits included.
 *
 * LEFT UNTICKED. A veteran the player left out of the last review is still in
 * the file. She is no news, until the account holds her: then she was ticked
 * somewhere else since, and `tickedSince` names her.
 *
 * `contentKey` names what a list says, as a short hash of the compared fields,
 * so contents already told of or saved are known again on the next visit.
 */

import { APTITUDE_KEYS, STAT_KEYS, type ImportedVeteran } from "./umadumpVeterans"
import type { ExportKind, OwnedCardItem, OwnedUmaItem } from "./umadumpRoster"
import type { Roster } from "../../types/roster"
import type { TrainedUma } from "../../types/trainedUma"

export interface Changes {
	added: number
	gone: number
	/** An uma or card raised (stars, potential, hints, limit breaks, copies), a veteran's memo, mark or sparks. */
	changed: number
}

/** The kinds that differ; one that doesn't is left out. */
export type CollectionChanges = Partial<Record<ExportKind, Changes>>

const isWhole = (value: unknown): value is number => typeof value === "number" && Number.isInteger(value)
const inRange = (value: unknown, low: number, high: number) => (isWhole(value) && value >= low && value <= high ? value : null)

/** The API's TRAINED_UMA_MEMO_MAX_LENGTH, in characters as Python counts them. */
const MEMO_MAX = 100

/** What the server reads out of her game object (trained_umas._apply_import, _with_game_marks). */
function marksOf({ game_data: raw }: ImportedVeteran) {
	const icon = raw.is_locked === 1 ? inRange(raw.icon_type, 0, 14) : null
	return {
		rank_grade: inRange(raw.rank, 1, 999),
		memo: typeof raw.memo === "string" ? Array.from(raw.memo).slice(0, MEMO_MAX).join("") : "",
		is_locked: raw.is_locked === 1,
		favorite_icon: icon === null ? null : icon + 1,
		running_style: inRange(raw.running_style, 1, 4),
		spark_upgrades: Array.isArray(raw.factor_extend_array) ? raw.factor_extend_array.length : 0,
	}
}

const skillsText = (skills: ImportedVeteran["skills"]) =>
	skills.map(({ skill, level }) => `${skill}:${level}`).sort().join()

/** The skills a hint has raised, as GET /roster sends them (roster.hint_levels). */
function hintsOf({ game_data: raw }: OwnedUmaItem): Record<string, number> {
	const levels: Record<string, number> = {}
	for (const entry of Array.isArray(raw.skill_data_array) ? raw.skill_data_array.slice(0, 50) : []) {
		const { skill_id, level } = (entry ?? {}) as { skill_id?: unknown; level?: unknown }
		if (isWhole(skill_id) && skill_id > 0 && inRange(level, 1, 99) !== null) levels[skill_id] = level as number
	}
	return levels
}
const hintsText = (levels: Record<string, number>) => Object.entries(levels).map((entry) => entry.join(":")).sort().join()

function veteranDiffers(file: ImportedVeteran, held: TrainedUma): boolean {
	const marks = marksOf(file)
	return (
		STAT_KEYS.some((stat) => file[stat] !== held[stat]) ||
		APTITUDE_KEYS.some((key) => file.apt[key] !== held.apt[key]) ||
		file.rank_score !== held.rank_score ||
		marks.rank_grade !== held.rank_grade ||
		marks.memo !== held.memo ||
		file.borrowed !== held.is_borrowed ||
		// Held from before the site kept training times: an import fills hers in.
		(file.createdAt > 0 && held.trained_at === null) ||
		skillsText(file.skills) !== skillsText(held.skills) ||
		// Absent from an API older than the field.
		(held.is_locked !== undefined && marks.is_locked !== held.is_locked) ||
		(held.favorite_icon !== undefined && marks.favorite_icon !== held.favorite_icon) ||
		(held.running_style !== undefined && marks.running_style !== held.running_style) ||
		(held.spark_upgrades !== undefined && marks.spark_upgrades !== held.spark_upgrades)
	)
}

/** The held veteran this file's row is, or undefined: the rule of trained_umas._pick_held. */
function heldFor(file: ImportedVeteran, sameNumber: TrainedUma[]): TrainedUma | undefined {
	const timeOf = (veteran: TrainedUma) => (veteran.trained_at ? Date.parse(veteran.trained_at) : 0)
	const rank = (veteran: TrainedUma) => (file.createdAt > 0 && timeOf(veteran) === file.createdAt ? 2 : 0) + (veteran.missing_from_import ? 0 : 1)
	return sameNumber
		.filter((veteran) => veteran.uma === file.uma && (!file.createdAt || !timeOf(veteran) || timeOf(veteran) === file.createdAt))
		.sort((a, b) => rank(b) - rank(a) || b.id - a.id)[0]
}

/** As much of a held veteran as tells her from another account's. */
export type KnownVeteran = Pick<TrainedUma, "import_key" | "uma" | "trained_at" | (typeof STAT_KEYS)[number]>

/**
 * Whether the file has one of these veterans: then it is the same game
 * account's, and with none it is another's. For veterans imported before the
 * site kept the game's own object, which has the account's id. Her number,
 * outfit and stats must all agree, and her training time where it is known: a
 * trained uma never changes, and those old imports have no time, so number and
 * outfit alone would let two large collections agree by chance.
 */
export const sharesVeteran = (file: ImportedVeteran[], account: KnownVeteran[]): boolean => {
	const byNumber = new Map(file.map((row) => [row.import_key, row]))
	return account.some((held) => {
		const row = held.import_key !== null ? byNumber.get(held.import_key) : undefined
		return (
			row !== undefined &&
			row.uma === held.uma &&
			STAT_KEYS.every((stat) => row[stat] === held[stat]) &&
			(!row.createdAt || !held.trained_at || Date.parse(held.trained_at) === row.createdAt)
		)
	})
}

export function compareVeterans(file: ImportedVeteran[], account: TrainedUma[], unticked: ReadonlySet<number>): Changes & { tickedSince: number[] } {
	const byNumber = new Map<number, TrainedUma[]>()
	const imported = account.filter((veteran) => veteran.source === "import" && veteran.import_key !== null)
	for (const veteran of imported) byNumber.set(veteran.import_key as number, [...(byNumber.get(veteran.import_key as number) ?? []), veteran])
	const matched = new Set<number>()
	const tickedSince: number[] = []
	let added = 0
	let changed = 0
	for (const row of file) {
		const held = heldFor(row, byNumber.get(row.import_key) ?? [])
		const current = held !== undefined && !held.missing_from_import
		if (unticked.has(row.import_key)) {
			if (!current) continue
			tickedSince.push(row.import_key)
		}
		if (!current) added += 1
		else {
			matched.add(held.id)
			if (veteranDiffers(row, held)) changed += 1
		}
	}
	const gone = imported.filter((veteran) => !veteran.missing_from_import && !matched.has(veteran.id)).length
	return { added, gone, changed, tickedSince }
}

function compareLists<Item, Row>(file: Item[], account: Row[], idOf: (item: Item) => number, rowId: (row: Row) => number, differs: (item: Item, row: Row) => boolean): Changes {
	const held = new Map(account.map((row) => [rowId(row), row]))
	const inFile = new Set(file.map(idOf))
	return {
		added: file.filter((item) => !held.has(idOf(item))).length,
		gone: account.filter((row) => !inFile.has(rowId(row))).length,
		changed: file.filter((item) => {
			const row = held.get(idOf(item))
			return row !== undefined && differs(item, row)
		}).length,
	}
}

export const compareUmas = (file: OwnedUmaItem[], account: Roster["umas"]): Changes =>
	compareLists(file, account, (item) => item.uma, (row) => row.uma, (item, row) =>
		item.stars !== row.stars ||
		item.talent_level !== row.talent_level ||
		(row.hint_levels !== undefined && hintsText(hintsOf(item)) !== hintsText(row.hint_levels))
	)

export const compareCards = (file: OwnedCardItem[], account: Roster["support_cards"]): Changes =>
	compareLists(file, account, (item) => item.support_card, (row) => row.support_card, (item, row) =>
		item.limit_break !== row.limit_break || item.spare_copies !== row.spare_copies
	)

export const isNews = ({ added, gone, changed }: Changes): boolean => added + gone + changed > 0

/** A 53-bit hash (cyrb53) as text: plenty to tell one evening's contents from the next. */
function hash(text: string): string {
	let a = 0xdeadbeef
	let b = 0x41c6ce57
	for (let at = 0; at < text.length; at++) {
		const code = text.charCodeAt(at)
		a = Math.imul(a ^ code, 2654435761)
		b = Math.imul(b ^ code, 1597334677)
	}
	a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909)
	b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909)
	return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36)
}
/** Sorted, so a file written in another order is the same contents. */
export const keyOf = (rows: unknown[][]) => hash(rows.map((row) => JSON.stringify(row)).sort().join("\n"))

export const veteransKey = (file: ImportedVeteran[]): string =>
	keyOf(file.map((row) => [
		row.import_key, row.uma, row.createdAt, row.rank_score, row.borrowed, skillsText(row.skills), Object.values(marksOf(row)),
		STAT_KEYS.map((stat) => row[stat]), APTITUDE_KEYS.map((key) => row.apt[key]),
	]))
export const umasKey = (file: OwnedUmaItem[]): string => keyOf(file.map((item) => [item.uma, item.stars, item.talent_level, hintsText(hintsOf(item))]))
export const cardsKey = (file: OwnedCardItem[]): string => keyOf(file.map((item) => [item.support_card, item.limit_break, item.spare_copies]))

const NOUNS: Array<[ExportKind, string]> = [["veterans", "veteran"], ["umas", "uma"], ["support_cards", "card"]]

/** "3 new veterans, 1 gone, 2 cards updated": each kind named once. */
export function describeChanges(changes: CollectionChanges): string {
	return NOUNS.flatMap(([kind, noun]) => {
		const { added = 0, gone = 0, changed = 0 } = changes[kind] ?? {}
		const nouns = (count: number) => (count === 1 ? noun : `${noun}s`)
		const parts = added ? [`${added} new ${nouns(added)}`] : []
		for (const [count, word] of [[gone, "gone"], [changed, "updated"]] as const) {
			if (count) parts.push(parts.length ? `${count} ${word}` : `${count} ${nouns(count)} ${word}`)
		}
		return parts
	}).join(", ")
}
