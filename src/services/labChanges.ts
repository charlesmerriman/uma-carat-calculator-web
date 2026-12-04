/**
 * The Lab's staged changes (notes/data-lab-plan.md, PR 9, Design 3 "Review is
 * the one door"): cells typed, pasted, filled or replaced in the Lab's Sheet,
 * held here until the Review screen checks them and publishes them.
 *
 * NOT the changes tray (adminTray.ts). A tray edit is one record's form (a
 * draft, pictures, previews) and is sent to `/site-admin/batch`. A Lab change
 * is one CELL, and the only route that saves it is `/site-admin/lab/publish`,
 * after `/site-admin/lab/dry-run` showed what it does. Two stores so neither
 * door can send the other's edits. One record can wait in only one of them:
 * `stageCells` refuses a record the tray holds, and Review refuses to publish
 * one the tray gained since.
 *
 * KEPT ON THE DEVICE, PER ACCOUNT (localStorage, keyed by the account's
 * handle), like the tray: a reload loses nothing, and nothing is sent until
 * Review publishes it. Signing out asks before dropping them (SiteMenu).
 * Only tier A content can be staged: the Sheet shows nothing else.
 *
 * In the main bundle (SiteMenu reads the count), so it imports no admin UI.
 */

import { useSyncExternalStore } from "react"
import { trayEditFor } from "./adminTray"
import { currentLabDay } from "./labDay"
import type { LabValue } from "./labSnapshot"

/** One cell, changed and not saved. */
export interface LabCellEdit {
	resource: string
	/** The record's id. Below zero: a row the set ADDS (PR 10's scripts), numbered by the Lab. */
	id: number
	/** The record's name when it was staged, for Review's list. */
	label: string
	field: string
	fieldLabel: string
	/** The new value, in the snapshot's own shape (what the API reads back). */
	value: LabValue
	/** The stored value the edit was made over. */
	was: LabValue
	/** The snapshot's `as_of` the edit was made on: Review sends the oldest. */
	asOf: number
	/** `value` is the id (below zero) of a record this set adds: sent as a link to that write. */
	ref?: boolean
}

/** One record's staged cells, as Review lists them and as one write. */
export interface LabRecordChange {
	resource: string
	id: number
	label: string
	cells: LabCellEdit[]
}

/** One write of a Lab change set (POST /site-admin/lab/dry-run and /lab/publish). */
export interface LabWrite {
	op: "create" | "update"
	resource: string
	id?: number
	body: { fields: Record<string, LabValue>; version?: string }
}

const KEY_PREFIX = "uma-planner-lab-changes:"
const EMPTY: readonly LabCellEdit[] = []

let account: string | null = null
let edits: readonly LabCellEdit[] = EMPTY
const listeners = new Set<() => void>()

const storageKey = () => (account ? `${KEY_PREFIX}${account}` : null)
const cellKey = (edit: Pick<LabCellEdit, "resource" | "id" | "field">) => `${edit.resource}:${edit.id}:${edit.field}`
export const labRecordKey = (item: { resource: string; id: number }) => `${item.resource}:${item.id}`

/** Two values in the snapshot's shape, compared as the API would read them. */
export function sameLabValue(a: LabValue, b: LabValue): boolean {
	return a === b || JSON.stringify(a ?? null) === JSON.stringify(b ?? null)
}

function write(next: readonly LabCellEdit[]): void {
	edits = next.length ? next : EMPTY
	const key = storageKey()
	try {
		if (key) {
			if (edits.length) localStorage.setItem(key, JSON.stringify(edits))
			else localStorage.removeItem(key)
		}
	} catch {
		// Kept for this page only.
	}
	listeners.forEach((listener) => listener())
}

/** Which account's staged changes this tab holds (its handle), read from the device. */
export function bindLabChanges(handle: string | null): void {
	if (handle === account) return
	account = handle
	let stored: unknown = []
	try {
		const key = storageKey()
		const raw = key ? localStorage.getItem(key) : null
		stored = raw ? JSON.parse(raw) : []
	} catch {
		stored = []
	}
	edits = Array.isArray(stored) && stored.length ? (stored as LabCellEdit[]) : EMPTY
	listeners.forEach((listener) => listener())
}

export interface StageResult {
	/** Cells now waiting because of this call. */
	staged: number
	/** Cells put back to what is stored, so no longer waiting. */
	restored: number
	/** Cells refused because the record already has an edit in the changes tray. */
	inTray: number
}

/**
 * Stage cells, each in place of any earlier edit of the same cell. A cell set
 * back to its stored value stops waiting. `was` is kept from the FIRST edit
 * of a cell: it is what is stored, not what was typed before.
 */
export function stageCells(cells: readonly LabCellEdit[]): StageResult {
	const result: StageResult = { staged: 0, restored: 0, inTray: 0 }
	// A past day is on screen (services/labDay.ts): what is shown is not what is stored now, so
	// nothing typed against it may wait to be saved. The one place every way of staging passes.
	if (currentLabDay() !== null) return result
	const next = new Map(edits.map((edit) => [cellKey(edit), edit]))
	for (const cell of cells) {
		if (trayEditFor(cell.resource, cell.id)) {
			result.inTray += 1
			continue
		}
		const key = cellKey(cell)
		const earlier = next.get(key)
		const was = earlier ? earlier.was : cell.was
		if (sameLabValue(cell.value, was)) {
			if (earlier) {
				next.delete(key)
				result.restored += 1
			}
			continue
		}
		next.set(key, { ...cell, was, asOf: earlier ? Math.min(earlier.asOf, cell.asOf) : cell.asOf })
		result.staged += 1
	}
	if (result.staged > 0 || result.restored > 0) write([...next.values()])
	return result
}

export function dropLabCell(resource: string, id: number, field: string): void {
	const key = cellKey({ resource, id, field })
	if (edits.some((edit) => cellKey(edit) === key)) write(edits.filter((edit) => cellKey(edit) !== key))
}

/** Drop every staged cell of these records (Review's Drop, and a publish). */
export function dropLabRecords(records: ReadonlyArray<{ resource: string; id: number }>): void {
	const gone = new Set(records.map(labRecordKey))
	if (edits.some((edit) => gone.has(labRecordKey(edit)))) write(edits.filter((edit) => !gone.has(labRecordKey(edit))))
}

export function clearLabChanges(): void {
	if (edits.length) write(EMPTY)
}

export function currentLabChanges(): readonly LabCellEdit[] {
	return edits
}

/**
 * The staged cells by record, in the order each record was first touched,
 * with the records the set ADDS first: a write may only point at one that
 * ran before it.
 */
export function recordsOf(cells: readonly LabCellEdit[]): LabRecordChange[] {
	const records = new Map<string, LabRecordChange>()
	for (const cell of cells) {
		const key = labRecordKey(cell)
		const record = records.get(key)
		if (record) record.cells.push(cell)
		else records.set(key, { resource: cell.resource, id: cell.id, label: cell.label, cells: [cell] })
	}
	const all = [...records.values()]
	return [...all.filter((record) => record.id < 0), ...all.filter((record) => record.id >= 0)]
}

/** The id for the next record the Lab adds: below zero, and below every one already waiting. */
export function nextNewId(cells: readonly LabCellEdit[] = edits): number {
	return Math.min(0, ...cells.map((cell) => cell.id)) - 1
}

/** How many records the staged cells touch. */
export function countLabRecords(cells: readonly LabCellEdit[]): number {
	return new Set(cells.map(labRecordKey)).size
}

/**
 * The records as writes, in order: an id below zero is a record to add, and a
 * cell that links to one is sent as `{"$ref": that write's place}` (the
 * engine swaps in the id the create made, inside the one transaction).
 */
export function writesOf(records: readonly LabRecordChange[]): LabWrite[] {
	const place = new Map(records.map((record, index) => [record.id, index] as const).filter(([id]) => id < 0))
	return records.map((record) => {
		const fields = Object.fromEntries(record.cells.map((cell): [string, LabValue] => {
			const made = cell.ref && typeof cell.value === "number" ? place.get(cell.value) : undefined
			return [cell.field, made === undefined ? cell.value : { $ref: made }]
		}))
		return record.id < 0
			? { op: "create" as const, resource: record.resource, body: { fields } }
			: { op: "update" as const, resource: record.resource, id: record.id, body: { fields } }
	})
}

/** The oldest snapshot any of these was made on. */
export function oldestAsOf(cells: readonly LabCellEdit[]): number | undefined {
	return cells.length ? Math.min(...cells.map((cell) => cell.asOf)) : undefined
}

function subscribe(listener: () => void): () => void {
	listeners.add(listener)
	return () => listeners.delete(listener)
}

const now = () => edits
const none = () => EMPTY

export function useLabChanges(): readonly LabCellEdit[] {
	return useSyncExternalStore(subscribe, now, none)
}

/** Tests only. */
export function resetLabChangesForTests(): void {
	account = null
	edits = EMPTY
}

/* ── What the dry run answers (site_admin/lab_changes.py) ─────────────────── */

export interface LabCheckedWrite {
	index: number
	op: "create" | "update"
	resource: string
	id: number | null
	label: string
	ok: boolean
	/** Points at a record the same set adds: checked at Publish. */
	deferred: boolean
	version: string | null
	/** Someone changed the record after the snapshot the edit was made on. */
	stale: boolean
	errors: Array<{ path?: string; message: string }>
	changes: Array<{ field: string; before: LabValue; after: LabValue }>
	/** The edited columns the next deploy's game-file import sets again. */
	import_owned: string[]
}

export interface LabWhen {
	start: string | null
	end: string | null
	predicted: boolean
}

export interface LabMove {
	resource: string
	id: number
	label: string
	/** Null for a row the set adds. */
	before: LabWhen | null
	after: LabWhen
}

export interface LabBotMove {
	key: string
	kind: string
	milestone: string
	name: string
	before: string | null
	after: string | null
	claimed: boolean
}

export interface LabDryRun {
	as_of: number
	cap: number
	ok: boolean
	writes: LabCheckedWrite[]
	dates: { moved: LabMove[]; rows: import("./labSnapshot").LabDateRow[] | null }
	bot: LabBotMove[]
	warnings: Array<{ kind: "stale" | "import" | "peak"; index: number | null; message: string; fields?: string[] }>
}
