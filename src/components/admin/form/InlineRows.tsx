/**
 * One inline of a record (a banner window's banners, an uma's skills): its
 * rows, each value editable in place, rows added and removed, as the page's
 * own permissions allow. Edits go into the record's draft.
 *
 * TWO LAYOUTS. On the panel's record page the rows are a table. In the editor
 * window (`cards`) each row is a card with its fields under their labels: the
 * window is 468px wide, and a table of four columns ran off its right edge
 * with the row's Open and Remove buttons on it (seen, 2026-12-02).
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
import { ADMIN_BUTTON, ADMIN_ICON, ADMIN_QUIET, ADMIN_SMALL, adminChip } from "./adminStyles"

interface InlineRowsProps {
	record: AdminRecord
	inline: InlineSchema
	draft: Draft
	onDraft: (draft: Draft) => void
	errors: Map<string, string[]>
	/** Open a row's own record (a banner of a window): the editor's next step. */
	onOpenRow?: (resource: string, id: number) => void
	/** Each row as a card (the editor window), not a table row. */
	cards?: boolean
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

export const InlineRows = ({ record, inline, draft, onDraft, errors, onOpenRow, cards = false }: InlineRowsProps) => {
	const openable = Boolean(onOpenRow && inline.resource)
	const rows = record.rows[inline.prefix] ?? []
	const pending = draft.rows[inline.prefix] ?? { change: {}, add: [], remove: [] }
	const editable = inline.fields.filter((field) => !field.locked && field.type !== "display")
	const shown = inline.fields
	const formErrors = errors.get(inline.prefix) ?? []

	return (
		<section className="flex flex-col gap-2">
			<div className="flex items-center justify-between gap-2">
				{/* In the window the tab already names the inline. */}
				<h3 className={cards ? "sr-only" : "text-sm font-semibold text-(--admin-ink)"}>{inline.label}</h3>
				{inline.can_add && (
					<button type="button" className={ADMIN_BUTTON} onClick={() => onDraft(addRow(draft, inline.prefix))}>
						<Plus className="h-4 w-4" aria-hidden="true" />
						Add a row
					</button>
				)}
			</div>
			{ROW_NOTES[inline.model] && inline.can_delete && <p className="text-xs text-(--admin-ink-3)">{ROW_NOTES[inline.model]}</p>}
			{formErrors.map((message) => (
				<span key={message} role="alert" className="text-xs text-(--admin-bad)">{message}</span>
			))}
			{cards && (
				<ul className="flex flex-col gap-2">
					{rows.map((row) => {
						const removing = pending.remove.includes(row.id)
						return (
							<li key={row.id} className="admin-well flex flex-col gap-1 px-2.5 py-2">
								<div className="flex items-center gap-1.5">
									<span className={`min-w-0 flex-1 truncate font-semibold ${removing ? "line-through decoration-(--admin-bad)" : ""}`}>{row.label}</span>
									{removing && <span className={adminChip("bad")}>Will be removed</span>}
									{openable && !removing && (
										<button type="button" aria-label={`Open ${row.label}`} title="Open this row's own page" onClick={() => onOpenRow?.(inline.resource as string, row.id)} className={`${ADMIN_BUTTON} ${ADMIN_SMALL}`}>
											Open
											<ArrowUpRight aria-hidden="true" />
										</button>
									)}
									{inline.can_delete && (
										<button
											type="button"
											aria-label={removing ? `Keep ${row.label}` : `Remove ${row.label}`}
											title={removing ? "Keep this row" : "Remove this row"}
											onClick={() => onDraft(toggleRemove(draft, inline.prefix, row.id))}
											className={`${ADMIN_QUIET} ${ADMIN_SMALL} ${ADMIN_ICON}`}
										>
											{removing ? <Undo2 aria-hidden="true" /> : <Trash2 aria-hidden="true" />}
										</button>
									)}
								</div>
								{!removing && (
									<div className="grid grid-cols-[minmax(0,1fr)] gap-x-3 sm:grid-cols-2">
										{shown.map((field) => (
											<FieldInput
												key={field.name}
												field={{ ...field, locked: field.locked || !inline.can_change }}
												value={rowValue(record, draft, inline.prefix, row.id, field.name)}
												display={row.display[field.name] ?? (row.values[field.name] as string | number | boolean | null)}
												refs={record.refs}
												errors={errors.get(`${inline.prefix}.${row.id}.${field.name}`)}
												edited={field.name in (pending.change[String(row.id)] ?? {})}
												onChange={(value) => onDraft(setRowField(record, draft, inline.prefix, row.id, field.name, value))}
											/>
										))}
									</div>
								)}
							</li>
						)
					})}
					{pending.add.map((row) => (
						<li key={row.key} className="admin-tintbox flex flex-col gap-1 px-2.5 py-2">
							<div className="flex items-center gap-1.5">
								<span className="min-w-0 flex-1 font-semibold">New row</span>
								{inline.can_delete && (
									<button type="button" aria-label="Drop this new row" title="Drop this new row" onClick={() => onDraft(dropNewRow(draft, inline.prefix, row.key))} className={`${ADMIN_QUIET} ${ADMIN_SMALL} ${ADMIN_ICON}`}>
										<Trash2 aria-hidden="true" />
									</button>
								)}
							</div>
							<div className="grid grid-cols-[minmax(0,1fr)] gap-x-3 sm:grid-cols-2">
								{editable.map((field) => (
									<FieldInput
										key={field.name}
										field={field}
										value={row.fields[field.name] ?? null}
										refs={record.refs}
										errors={errors.get(`${inline.prefix}.${row.key}.${field.name}`)}
										onChange={(value) => onDraft(setNewRowField(draft, inline.prefix, row.key, field.name, value))}
									/>
								))}
							</div>
						</li>
					))}
					{rows.length === 0 && pending.add.length === 0 && <li className="admin-help">None</li>}
				</ul>
			)}
			{!cards && <div className="overflow-x-auto rounded-lg border border-(--admin-line)">
				<table className="w-full min-w-max text-sm">
					<thead className="bg-(--admin-well) text-left text-xs text-(--admin-ink-3)">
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
								<tr key={row.id} className={`border-t border-(--admin-line) ${removing ? "line-through decoration-(--admin-bad)" : ""}`}>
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
												className="rounded p-1 text-(--admin-ink-3) hover:bg-(--admin-face) hover:text-(--admin-ink)"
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
												className="rounded p-1 text-(--admin-ink-3) hover:bg-(--admin-face) hover:text-(--admin-ink)"
											>
												{removing ? <Undo2 className="h-4 w-4" /> : <Trash2 className="h-4 w-4" />}
											</button>
										</td>
									)}
								</tr>
							)
						})}
						{pending.add.map((row) => (
							<tr key={row.key} className="border-t border-(--admin-line) bg-(--admin-tint)">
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
											className="rounded p-1 text-(--admin-ink-3) hover:bg-(--admin-face) hover:text-(--admin-ink)"
										>
											<Trash2 className="h-4 w-4" />
										</button>
									</td>
								)}
							</tr>
						))}
						{rows.length === 0 && pending.add.length === 0 && (
							<tr>
								<td colSpan={shown.length + 1} className="px-2 py-2 text-xs text-(--admin-ink-3)">None</td>
							</tr>
						)}
					</tbody>
				</table>
			</div>}
		</section>
	)
}
