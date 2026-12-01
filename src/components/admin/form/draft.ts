/**
 * An editor's unsaved changes to one record, and the save body they become.
 * Pure functions on plain values (no React), so every rule here is tested
 * directly (adminForm.test.tsx).
 *
 * A draft holds only what differs from the record as read: setting a field
 * back to what the record holds removes it from the draft. So a draft's being
 * empty is exactly "nothing to save", and the save sends only what the editor
 * changed, which is what the engine expects (every field it does not send is
 * kept exactly as stored).
 */

import type { AdminRecord, SaveBody, WireValue } from "../../../types/siteAdmin"

export interface NewRow {
	/** The draft's own key for a row not yet saved (it has no id). */
	key: string
	fields: Record<string, WireValue>
}

export interface RowDraft {
	change: Record<string, Record<string, WireValue>>
	add: NewRow[]
	remove: number[]
}

export interface Draft {
	fields: Record<string, WireValue>
	rows: Record<string, RowDraft>
}

export const EMPTY_DRAFT: Draft = { fields: {}, rows: {} }

/** Two wire values equal, a many-to-many's ids in any order. */
export function sameValue(a: WireValue | undefined, b: WireValue | undefined): boolean {
	const norm = (value: WireValue | undefined) =>
		Array.isArray(value) && value.every((item) => typeof item !== "object") ? [...value].sort() : value
	return JSON.stringify(norm(a) ?? null) === JSON.stringify(norm(b) ?? null)
}

function rowDraft(draft: Draft, prefix: string): RowDraft {
	return draft.rows[prefix] ?? { change: {}, add: [], remove: [] }
}

function withRows(draft: Draft, prefix: string, next: RowDraft): Draft {
	return { ...draft, rows: { ...draft.rows, [prefix]: next } }
}

/** The value the form shows: the draft's, else the record's. */
export function fieldValue(record: AdminRecord, draft: Draft, name: string): WireValue {
	return name in draft.fields ? draft.fields[name] : (record.values[name] ?? null)
}

export function setField(record: AdminRecord, draft: Draft, name: string, value: WireValue): Draft {
	const fields = { ...draft.fields }
	if (sameValue(value, record.values[name])) delete fields[name]
	else fields[name] = value
	return { ...draft, fields }
}

export function rowValue(record: AdminRecord, draft: Draft, prefix: string, id: number, name: string): WireValue {
	const changed = rowDraft(draft, prefix).change[String(id)]
	if (changed && name in changed) return changed[name]
	return record.rows[prefix]?.find((row) => row.id === id)?.values[name] ?? null
}

export function setRowField(record: AdminRecord, draft: Draft, prefix: string, id: number, name: string, value: WireValue): Draft {
	const rows = rowDraft(draft, prefix)
	const original = record.rows[prefix]?.find((row) => row.id === id)?.values[name]
	const fields = { ...(rows.change[String(id)] ?? {}) }
	if (sameValue(value, original)) delete fields[name]
	else fields[name] = value
	const change = { ...rows.change }
	if (Object.keys(fields).length) change[String(id)] = fields
	else delete change[String(id)]
	return withRows(draft, prefix, { ...rows, change })
}

let newRowCounter = 0

export function addRow(draft: Draft, prefix: string, fields: Record<string, WireValue> = {}): Draft {
	const rows = rowDraft(draft, prefix)
	newRowCounter += 1
	return withRows(draft, prefix, { ...rows, add: [...rows.add, { key: `new-${newRowCounter}`, fields }] })
}

export function setNewRowField(draft: Draft, prefix: string, key: string, name: string, value: WireValue): Draft {
	const rows = rowDraft(draft, prefix)
	return withRows(draft, prefix, {
		...rows,
		add: rows.add.map((row) => (row.key === key ? { ...row, fields: { ...row.fields, [name]: value } } : row)),
	})
}

export function dropNewRow(draft: Draft, prefix: string, key: string): Draft {
	const rows = rowDraft(draft, prefix)
	return withRows(draft, prefix, { ...rows, add: rows.add.filter((row) => row.key !== key) })
}

/** Mark a saved row for removal, or take the mark off. Its edits go with it. */
export function toggleRemove(draft: Draft, prefix: string, id: number): Draft {
	const rows = rowDraft(draft, prefix)
	const removing = rows.remove.includes(id)
	const change = { ...rows.change }
	delete change[String(id)]
	return withRows(draft, prefix, {
		...rows,
		change,
		remove: removing ? rows.remove.filter((item) => item !== id) : [...rows.remove, id],
	})
}

export function isDirty(draft: Draft): boolean {
	if (Object.keys(draft.fields).length) return true
	return Object.values(draft.rows).some(
		(rows) => Object.keys(rows.change).length > 0 || rows.add.length > 0 || rows.remove.length > 0,
	)
}

/**
 * The save body: only what changed, with the version the record was read at.
 * A NEW record sends every value its form shows too, since the save is a
 * fresh request: a value prefilled on the add form (the next CM number) that
 * the editor left alone is still what they are saving.
 */
export function toSaveBody(record: AdminRecord, draft: Draft, confirmRemovals?: number): SaveBody {
	const shown = record.id === null
		? Object.fromEntries(Object.entries(record.values).filter(([, value]) => value !== null && value !== "" && !(Array.isArray(value) && value.length === 0)))
		: {}
	const body: SaveBody = { fields: { ...shown, ...draft.fields } }
	if (record.version) body.version = record.version
	const inlines: NonNullable<SaveBody["inlines"]> = {}
	for (const [prefix, rows] of Object.entries(draft.rows)) {
		const change = Object.entries(rows.change).map(([id, fields]) => ({ id: Number(id), fields }))
		const add = rows.add.map((row) => ({ fields: row.fields }))
		if (change.length || add.length || rows.remove.length) {
			inlines[prefix] = {
				...(change.length ? { change } : {}),
				...(add.length ? { add } : {}),
				...(rows.remove.length ? { delete: rows.remove } : {}),
			}
		}
	}
	if (Object.keys(inlines).length) body.inlines = inlines
	if (confirmRemovals !== undefined) body.confirm_removals = confirmRemovals
	return body
}

/** A draft carried onto a newer copy of the record ("Keep mine" after a 409). */
export function rebase(draft: Draft, current: AdminRecord): Draft {
	let next: Draft = { fields: {}, rows: {} }
	for (const [name, value] of Object.entries(draft.fields)) next = setField(current, next, name, value)
	for (const [prefix, rows] of Object.entries(draft.rows)) {
		const live = new Set((current.rows[prefix] ?? []).map((row) => row.id))
		for (const [id, fields] of Object.entries(rows.change)) {
			if (!live.has(Number(id))) continue
			for (const [name, value] of Object.entries(fields)) next = setRowField(current, next, prefix, Number(id), name, value)
		}
		const kept = rowDraft(next, prefix)
		next = withRows(next, prefix, {
			...kept,
			add: rows.add,
			remove: rows.remove.filter((id) => live.has(id)),
		})
	}
	return next
}

/**
 * The API's refusal paths, keyed for the form: "fields.name" -> "name",
 * "inlines.prefix.12.name" -> "prefix.12.name", a new row's "new.0" ->
 * its draft key. "" and "fields" are the form's own.
 */
export function errorsByKey(errors: Array<{ path: string; message: string }>, draft: Draft): Map<string, string[]> {
	const out = new Map<string, string[]>()
	const push = (key: string, message: string) => out.set(key, [...(out.get(key) ?? []), message])
	for (const { path, message } of errors) {
		if (path === "" || path === "fields") push("", message)
		else if (path.startsWith("fields.")) push(path.slice("fields.".length), message)
		else if (path.startsWith("inlines.")) {
			const [prefix, ref, index, ...rest] = path.slice("inlines.".length).split(".")
			if (ref === "new") {
				const key = rowDraft(draft, prefix).add[Number(index)]?.key ?? `new-${index}`
				push([prefix, key, ...rest].join("."), message)
			} else {
				push([prefix, ref, index, ...rest].filter((part) => part !== undefined).join("."), message)
			}
		} else push("", message)
	}
	return out
}
