/**
 * An admin form's unsaved values as previews for the page (PR 13,
 * services/adminPreviewStore.ts): the record's own edited fields, and each
 * edited inline row that is a record of its own (a window's banners), keyed
 * as the catalogue keys them. Only what the page draws straight from a value:
 * never a date, an offset, a link to another record or a JSON blob. A picture
 * is previewed by the address of the one picked.
 */

import type { RecordPreview } from "../../../services/adminPreviewStore"
import type { AdminRecord, FieldSchema, WireValue } from "../../../types/siteAdmin"
import type { Draft } from "./draft"

const PREVIEWABLE = new Set<FieldSchema["type"]>(["text", "textarea", "slug", "url", "integer", "number", "boolean", "choice", "image"])

function previewable(name: string, field: FieldSchema | undefined): boolean {
	return Boolean(field && !field.locked && PREVIEWABLE.has(field.type) && !/date|offset/.test(name))
}

function valuesOf(fields: Record<string, WireValue>, schema: (name: string) => FieldSchema | undefined, pictures: Record<string, string | null>) {
	const values: Record<string, unknown> = {}
	for (const [name, value] of Object.entries(fields)) {
		const field = schema(name)
		if (!previewable(name, field)) continue
		if (field?.type === "image") {
			// Cleared, or picked with its address known; otherwise left as saved.
			if (value === null) values[name] = null
			else if (pictures[name]) values[name] = pictures[name]
			continue
		}
		values[name] = value
	}
	return values
}

export function previewsOf(record: AdminRecord, draft: Draft, pictures: Record<string, string | null>): RecordPreview[] {
	if (record.id === null) return []
	const out: RecordPreview[] = []
	const own = valuesOf(draft.fields, (name) => record.fields[name], pictures)
	if (Object.keys(own).length) out.push({ resource: record.resource, id: record.id, values: own })
	for (const inline of record.inlines) {
		if (!inline.resource) continue
		const changes = draft.rows[inline.prefix]?.change ?? {}
		for (const [rowId, fields] of Object.entries(changes)) {
			const values = valuesOf(fields, (name) => inline.fields.find((field) => field.name === name), {})
			if (Object.keys(values).length) out.push({ resource: inline.resource, id: Number(rowId), values })
		}
	}
	return out
}
