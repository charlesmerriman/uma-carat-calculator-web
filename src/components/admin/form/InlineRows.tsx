/**
 * One inline of a record (a banner window's banners, an uma's skills): its
 * rows as a table, each value editable in place, rows added and removed, as
 * the page's own permissions allow. Edits go into the record's draft.
 */

import { ArrowUpRight, Plus, Trash2, Undo2 } from "lucide-react"
import type { AdminRecord, InlineSchema } from "../../../types/siteAdmin"
import { FieldInput } from "./FieldInput"
import {
	addRow,
	dropNewRow,
	rowValue,
	setNewRowField,
	setRowField,
	toggleRemove,
	type Draft,
} from "./draft"
import { ADMIN_BUTTON } from "./adminStyles"

interface InlineRowsProps {
	record: AdminRecord
	inline: InlineSchema
	draft: Draft
	onDraft: (draft: Draft) => void
	errors: Map<string, string[]>
	/** Open a row's own record (a banner of a window): the editor card's next step. */
	onOpenRow?: (resource: string, id: number) => void
}

/**
 * What an editor must know before removing a row of these tables: the game
 * files' import adds an uma's and a card's skill rows and never deletes one,
 * so a row the game lists comes back at the next deploy (a row added by hand
 * stays gone).
 */
const ROW_NOTES: Record<string, string> = {
	"calculatorapi.umaskill": "A skill the game files list comes back at the next deploy if removed.",
	"calculatorapi.supportcardskill": "A skill the game files list comes back at the next deploy if removed.",
}

export const InlineRows = ({ record, inline, draft, onDraft, errors, onOpenRow }: InlineRowsProps) => {
	const openable = Boolean(onOpenRow && inline.resource)
	const rows = record.rows[inline.prefix] ?? []
	const pending = draft.rows[inline.prefix] ?? { change: {}, add: [], remove: [] }
	const editable = inline.fields.filter((field) => !field.locked && field.type !== "display")
	const shown = inline.fields
	const formErrors = errors.get(inline.prefix) ?? []

	return (
		<section className="flex flex-col gap-2">
			<div className="flex items-center justify-between gap-2">
				<h3 className="text-sm font-semibold text-gray-200">{inline.label}</h3>
				{inline.can_add && (
					<button type="button" className={ADMIN_BUTTON} onClick={() => onDraft(addRow(draft, inline.prefix))}>
						<Plus className="h-4 w-4" aria-hidden="true" />
						Add a row
					</button>
				)}
			</div>
			{ROW_NOTES[inline.model] && inline.can_delete && <p className="text-xs text-gray-400">{ROW_NOTES[inline.model]}</p>}
			{formErrors.map((message) => (
				<span key={message} role="alert" className="text-xs text-red-300">{message}</span>
			))}
			<div className="overflow-x-auto rounded-lg border border-gray-700">
				<table className="w-full min-w-max text-sm">
					<thead className="bg-gray-900 text-left text-xs text-gray-400">
						<tr>
							{shown.map((field) => (
								<th key={field.name} scope="col" className="px-2 py-1.5 font-medium">{field.label}</th>
							))}
							{openable && <th scope="col" className="w-10 px-2 py-1.5"><span className="sr-only">Open</span></th>}
							{inline.can_delete && <th scope="col" className="w-10 px-2 py-1.5"><span className="sr-only">Remove</span></th>}
						</tr>
					</thead>
					<tbody>
						{rows.map((row) => {
							const removing = pending.remove.includes(row.id)
							return (
								<tr key={row.id} className={`border-t border-gray-700 ${removing ? "line-through decoration-red-400" : ""}`}>
									{shown.map((field) => (
										<td key={field.name} className="px-2 py-1 align-top">
											<FieldInput
												compact
												field={{ ...field, locked: field.locked || !inline.can_change || removing }}
												value={rowValue(record, draft, inline.prefix, row.id, field.name)}
												display={row.display[field.name] ?? (row.values[field.name] as string | number | boolean | null)}
												refs={record.refs}
												errors={errors.get(`${inline.prefix}.${row.id}.${field.name}`)}
												onChange={(value) => onDraft(setRowField(record, draft, inline.prefix, row.id, field.name, value))}
											/>
										</td>
									))}
									{openable && (
										<td className="px-2 py-1 align-top">
											<button
												type="button"
												aria-label={`Open ${row.label}`}
												title="Open this row's own page"
												onClick={() => onOpenRow?.(inline.resource as string, row.id)}
												className="rounded p-1 text-gray-400 hover:bg-gray-700 hover:text-gray-100"
											>
												<ArrowUpRight className="h-4 w-4" />
											</button>
										</td>
									)}
									{inline.can_delete && (
										<td className="px-2 py-1 align-top">
											<button
												type="button"
												aria-label={removing ? `Keep ${row.label}` : `Remove ${row.label}`}
												title={removing ? "Keep this row" : "Remove this row"}
												onClick={() => onDraft(toggleRemove(draft, inline.prefix, row.id))}
												className="rounded p-1 text-gray-400 hover:bg-gray-700 hover:text-gray-100"
											>
												{removing ? <Undo2 className="h-4 w-4" /> : <Trash2 className="h-4 w-4" />}
											</button>
										</td>
									)}
								</tr>
							)
						})}
						{pending.add.map((row) => (
							<tr key={row.key} className="border-t border-gray-700 bg-admin/5">
								{shown.map((field) => (
									<td key={field.name} className="px-2 py-1 align-top">
										{editable.includes(field) ? (
											<FieldInput
												compact
												field={field}
												value={row.fields[field.name] ?? null}
												refs={record.refs}
												errors={errors.get(`${inline.prefix}.${row.key}.${field.name}`)}
												onChange={(value) => onDraft(setNewRowField(draft, inline.prefix, row.key, field.name, value))}
											/>
										) : null}
									</td>
								))}
								{/* No page of its own until it is saved. */}
								{openable && <td />}
								{inline.can_delete && (
									<td className="px-2 py-1 align-top">
										<button
											type="button"
											aria-label="Drop this new row"
											onClick={() => onDraft(dropNewRow(draft, inline.prefix, row.key))}
											className="rounded p-1 text-gray-400 hover:bg-gray-700 hover:text-gray-100"
										>
											<Trash2 className="h-4 w-4" />
										</button>
									</td>
								)}
							</tr>
						))}
						{rows.length === 0 && pending.add.length === 0 && (
							<tr>
								<td colSpan={shown.length + 1} className="px-2 py-2 text-xs text-gray-500">None</td>
							</tr>
						)}
					</tbody>
				</table>
			</div>
		</section>
	)
}
