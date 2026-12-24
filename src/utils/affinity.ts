/**
 * Affinity: the game's △ ○ ◎ between a trainee and her six legacies (her two
 * parents and their four parents), added up from the game's own tables
 * (GET /team-trials/affinity). Every fact this rests on, and how sure each is,
 * is in notes/affinity-notes.md; this file follows it and nothing else.
 *
 * THE SUM, as the notes have it:
 *
 *   relations   a pair or trio of characters scores the points of every
 *               relation group holding all of them. The parts:
 *                 trainee + parent, for each parent;
 *                 trainee + parent + that parent's own parent, for each of
 *                 the four grandparents. A grandparent of the trainee's own
 *                 character scores 0 here (CONFIRMED, our game-data expert 2026-12-17;
 *                 her sparks still pass down);
 *                 parent + parent (CONFIRMED, the JP breakdown screen).
 *   shared G1s  3 points for each G1 both of two legacies won (CONFIRMED by
 *               the guide): G1 only, never a G2, G3 or title (CONFIRMED,
 *               our game-data expert); each race once however many times or venues
 *               (CONFIRMED: the saddle's `group`). The pairs:
 *                 parent + parent (CONFIRMED by the guide);
 *                 a parent + her own parent, four pairs (CONFIRMED, the
 *                 JP breakdown screen).
 *   the band    the total's place in the game's ranks: 0 to 50 △, 51 to 150
 *               ○, 151 and up ◎ (CONFIRMED, the game file).
 *
 * THE TWO SWITCHES were the parts only a JP breakdown screen could settle.
 * The guide's own screen (◎460, notes/affinity/jp-breakdown-460.png, read
 * 2026-12-17) adds exactly with both ON: relations 157 with a parent + parent
 * row of 22, and G1s 303 over the five pairs. They stay switches so a later
 * game change is one flag, not a rewrite.
 *
 * UNKNOWN IS NOT 0. A part is unknown when a character in it is one the
 * tables don't list (the client lists only the characters out on Global), or
 * a legacy's wins or parents aren't on record (a parent picked as a bare
 * outfit, or with typed sparks: the site has her outfit, not her lineage).
 * Every part is 0 or more, so the known parts add up to a FLOOR: the result
 * says whether it is complete, and its band is firm only when it is, or when
 * the floor already reaches the top band.
 *
 * Pure: no React, no fetch. Tested in src/__tests__/affinity.test.ts on the
 * notes' worked example.
 */

import type { AffinityTables } from "../types/teamTrials"
import type { Parent, VeteranGame } from "./veteranGameData"

// ── The switches ─────────────────────────────────────────────────────────────

export interface AffinitySwitches {
	/** A parent + parent relation sum is a part of the total. CONFIRMED (notes/affinity-notes.md, "The JP breakdown screen"). */
	parentPairRelation: boolean
	/** G1s a parent shares with her own parent count, 3 each. CONFIRMED (notes/affinity-notes.md, "The JP breakdown screen"). */
	parentOwnParentG1s: boolean
}

/** As the JP breakdown screen adds up (see the top). */
export const AFFINITY_SWITCHES: Readonly<AffinitySwitches> = { parentPairRelation: true, parentOwnParentG1s: true }

/** Points per G1 two legacies share (the guide, Chapter 1: "+3 points each"). */
export const G1_POINTS = 3

/** `single_mode_wins_saddle.win_saddle_type` of a single G1 race. A title (type 0) starts with a G1 too, so `grade` alone can't tell them apart. */
const G1_SADDLE_TYPE = 3

// ── The tables, indexed ──────────────────────────────────────────────────────

export interface AffinityBook {
	/** Each character's relation groups: their points and every member. */
	groupsOf: ReadonlyMap<number, readonly { point: number; members: ReadonlySet<number> }[]>
	/** A G1 saddle's id -> its race group (the same race at another venue shares one). */
	g1Group: ReadonlyMap<number, number>
	/** The bands, lowest first: 1 △, 2 ○, 3 ◎. */
	ranks: AffinityTables["ranks"]
}

/** GET /team-trials/affinity, read once into what the sum looks things up in. */
export function affinityBook(tables: AffinityTables): AffinityBook {
	const groupsOf = new Map<number, { point: number; members: ReadonlySet<number> }[]>()
	for (const relation of tables.relations) {
		const group = { point: relation.point, members: new Set(relation.members) }
		for (const member of relation.members) {
			const list = groupsOf.get(member) ?? []
			list.push(group)
			groupsOf.set(member, list)
		}
	}
	const g1Group = new Map(tables.saddles.filter((saddle) => saddle.type === G1_SADDLE_TYPE).map((saddle) => [saddle.id, saddle.group]))
	return { groupsOf, g1Group, ranks: [...tables.ranks].sort((a, b) => a.min - b.min) }
}

// ── A lineage ────────────────────────────────────────────────────────────────

/** One legacy: her character id (`card_id // 100`) and her win saddle ids, null when not on record. */
export interface AffinityLegacy {
	chara: number | null
	wins: readonly number[] | null
}

/** A parent, with her own two parents, or null when the site doesn't know them (a bare outfit). */
export interface AffinityParent extends AffinityLegacy {
	grandparents: readonly [AffinityLegacy, AffinityLegacy] | null
}

export interface AffinityLineage {
	/** The trainee's character id. */
	trainee: number | null
	parents: readonly [AffinityParent, AffinityParent]
}

/** The game's outfit id to its character: 104601 is Smart Falcon (1046), outfit 01. */
export const characterOfCard = (cardId: number | null): number | null => (cardId === null ? null : Math.floor(cardId / 100))

/**
 * A parent as the planner knows her: her character, and, for one of the
 * player's veterans, her own wins and her two parents from her game data
 * (readVeteranGame: her `parents` are the trainee's grandparents). With no
 * game data (a bare outfit, typed sparks, a hand entry) her wins and parents
 * are unknown.
 */
export function affinityParent(chara: number | null, game: Pick<VeteranGame, "saddles" | "parents"> | null): AffinityParent {
	if (!game) return { chara, wins: null, grandparents: null }
	return { chara, wins: game.saddles, grandparents: grandparentsOf(game.parents) }
}

/**
 * A veteran's own lineage, with HER as the trainee (the notes' worked example
 * reads one this way): her parents are positions 10 and 20, and their parents
 * 11/12 and 21/22. Null without both parents on record.
 */
export function lineageOfVeteran(trainee: number | null, game: Pick<VeteranGame, "parents">): AffinityLineage | null {
	const [first, second] = [10, 20].map((position) => game.parents.find((parent) => parent.position === position))
	if (!first || !second) return null
	const parent = (row: Parent): AffinityParent => ({
		chara: characterOfCard(row.cardId),
		wins: row.saddles,
		grandparents: grandparentsOf(row.grandparents),
	})
	return { trainee, parents: [parent(first), parent(second)] }
}

/** Two relatives as a pair of legacies, or null unless there are exactly two. */
function grandparentsOf(rows: readonly { cardId: number | null; saddles: number[] | null }[]): AffinityParent["grandparents"] {
	if (rows.length !== 2) return null
	const [a, b] = rows.map((row) => ({ chara: characterOfCard(row.cardId), wins: row.saddles }))
	return [a, b]
}

// ── The sum ──────────────────────────────────────────────────────────────────

/** Who a part is about: the trainee "t", a parent "p1"/"p2", a grandparent "p1.1" (parent 1's first). */
export type AffinityWho = "t" | "p1" | "p2" | "p1.1" | "p1.2" | "p2.1" | "p2.2"

export interface AffinityPart {
	kind: "relation" | "g1"
	who: readonly AffinityWho[]
	/** Null when unknown (see the top). */
	points: number | null
	/** How many G1s the two share, on a known G1 part. */
	shared?: number
}

export interface Affinity {
	/** The known parts, summed: the total when `complete`, a floor otherwise. */
	total: number
	complete: boolean
	/** The total's band: 1 △, 2 ○, 3 ◎. */
	band: number
	/** The band can't change: the sum is complete, or its floor is already in the top band. */
	firm: boolean
	/**
	 * Every part, each saying whom it is about, so a later per-legacy figure
	 * can be added up from them without changing this file's sum. Not drawn
	 * yet: which legacy a parent + parent part belongs to is still unread.
	 */
	parts: AffinityPart[]
}

/** The band symbols, by rank. */
export const AFFINITY_SYMBOLS: Readonly<Record<number, string>> = { 1: "△", 2: "○", 3: "◎" }

/**
 * A lineage's affinity, or null with no trainee character. Both parents must
 * be in the lineage; the planner asks only once both are picked.
 */
export function affinityOf(book: AffinityBook, lineage: AffinityLineage, switches: AffinitySwitches = AFFINITY_SWITCHES): Affinity | null {
	const { trainee, parents } = lineage
	if (trainee === null) return null
	const parts: AffinityPart[] = []
	const relation = (who: AffinityWho[], charas: (number | null)[], zero = false) =>
		parts.push({ kind: "relation", who, points: zero ? 0 : relationPoints(book, charas) })
	const g1 = (who: AffinityWho[], a: readonly number[] | null, b: readonly number[] | null) => {
		const shared = sharedG1s(book, a, b)
		parts.push({ kind: "g1", who, points: shared === null ? null : shared * G1_POINTS, ...(shared === null ? {} : { shared }) })
	}

	const [p1, p2] = parents
	relation(["t", "p1"], [trainee, p1.chara])
	relation(["t", "p2"], [trainee, p2.chara])
	if (switches.parentPairRelation) relation(["p1", "p2"], [p1.chara, p2.chara])
	g1(["p1", "p2"], p1.wins, p2.wins)

	parents.forEach((parent, index) => {
		const p = index === 0 ? "p1" : "p2"
		for (const slot of [0, 1] as const) {
			const gp = parent.grandparents?.[slot]
			const who = `${p}.${slot + 1}` as AffinityWho
			// The trainee's own character as a grandparent scores 0 in her trio, known or not.
			relation(["t", p, who], [trainee, parent.chara, gp?.chara ?? null], gp?.chara === trainee)
			if (switches.parentOwnParentG1s) g1([p, who], parent.wins, gp?.wins ?? null)
		}
	})

	const known = parts.flatMap((part) => (part.points === null ? [] : [part.points]))
	const total = known.reduce((sum, points) => sum + points, 0)
	const complete = known.length === parts.length
	const band = bandOf(book, total)
	const top = book.ranks.at(-1)?.rank ?? band
	return { total, complete, band, firm: complete || band === top, parts }
}

// ── One parent changed (the parent picker) ───────────────────────────────────

/**
 * A parent not picked yet: her character and lineage unknown, so every part
 * she is in stays unknown and the sum is the other parent's own parts, a
 * floor. The parent picker reads a candidate this way while the other place
 * is empty.
 */
export const UNKNOWN_PARENT: AffinityParent = { chara: null, wins: null, grandparents: null }

/**
 * The affinity with `candidate` as the parent at `position` and `other` in
 * the other place (UNKNOWN_PARENT when it is empty). The parent picker shows
 * it on each candidate (the team, 2026-12-18, plan-3 item 7).
 */
export function affinityWith(
	book: AffinityBook,
	trainee: number | null,
	position: 1 | 2,
	candidate: AffinityParent,
	other: AffinityParent
): Affinity | null {
	return affinityOf(book, { trainee, parents: position === 1 ? [candidate, other] : [other, candidate] })
}

/**
 * How far `next` moves the total from `now`, or null when that can't be told:
 * only when the two leave the very same parts unknown is the difference of
 * their known parts the real change (a bare outfit against a veteran, whose
 * wins are on record, is not). Same lineage shape, so the parts line up.
 */
export function affinityChange(now: Affinity, next: Affinity): number | null {
	if (now.parts.length !== next.parts.length) return null
	const same = now.parts.every((part, index) => (part.points === null) === (next.parts[index].points === null))
	return same ? next.total - now.total : null
}

/** The band a total falls in; past the last band's max, the last band. */
export function bandOf(book: Pick<AffinityBook, "ranks">, total: number): number {
	const rank = book.ranks.find((each) => total >= each.min && total <= each.max)
	return rank?.rank ?? book.ranks.at(-1)?.rank ?? 1
}

/** The points of every group holding all of them; null when any is a character the tables don't list. */
function relationPoints(book: AffinityBook, charas: (number | null)[]): number | null {
	if (charas.some((chara) => chara === null || !book.groupsOf.has(chara))) return null
	const [first, ...rest] = charas as number[]
	let points = 0
	for (const group of book.groupsOf.get(first) ?? []) {
		if (rest.every((chara) => group.members.has(chara))) points += group.point
	}
	return points
}

/** How many G1 races (by race group) both won; null when either's wins aren't on record. */
function sharedG1s(book: AffinityBook, a: readonly number[] | null, b: readonly number[] | null): number | null {
	if (a === null || b === null) return null
	const groups = (wins: readonly number[]) => new Set(wins.flatMap((id) => (book.g1Group.has(id) ? [book.g1Group.get(id)!] : [])))
	const theirs = groups(b)
	let shared = 0
	for (const group of groups(a)) if (theirs.has(group)) shared += 1
	return shared
}
