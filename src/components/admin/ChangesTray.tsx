/**
 * The changes tray, opened from the admin bar (notes/admin-mode-plan.md, PR 14):
 * every edit set aside with "Add to changes", by record, each with what it
 * would change (the impact route, PR 9) and a way to drop it, and "Publish
 * all", which sends them as ONE batch: one transaction, one History entry,
 * one Undo (and Ctrl+Z undoes it as one).
 *
 * If any record changed since its edit was set aside, the batch writes
 * nothing; the tray marks that edit, and reopening the record shows the
 * conflict the usual way.
 */

import { useState } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { Send, X } from "lucide-react"
import { clearTray, dropFromTray, markMoved, useTray, type TrayEdit } from "../../services/adminTray"
import { SiteAdminError } from "../../services/siteAdminFetchCalls"
import { refreshPageBehind, runBatch } from "../../services/siteAdminQueries"
import { openAdminEditor } from "./adminSelection"
import { SaveImpact } from "./form/SaveImpact"
import { ADMIN_ACCENT, ADMIN_ICON, ADMIN_QUIET, ADMIN_SMALL } from "./form/adminStyles"

/**
 * What an edit would set, for its row: each field's own name and, for a plain
 * value, the value. A picture, a list or a row edit says its name alone (its
 * value is not a line of text), and an edit to rows only says "Rows".
 */
function editedFields(edit: TrayEdit): Array<[string, string | null]> {
	const fields = Object.entries(edit.body.fields ?? {})
	if (fields.length === 0) return [["Rows", null]]
	return fields.map(([name, value], index) => {
		const label = edit.fieldLabels?.[index] ?? name
		if (typeof value === "boolean") return [label, value ? "On" : "Off"]
		if (typeof value === "string" || typeof value === "number") return [label, value === "" ? "Empty" : String(value)]
		return [label, null]
	})
}

export const ChangesTray = () => {
	const edits = useTray()
	const queryClient = useQueryClient()
	const [busy, setBusy] = useState(false)
	const [message, setMessage] = useState("")
	if (edits.length === 0) return null

	const publishAll = async () => {
		setBusy(true)
		setMessage("")
		try {
			await runBatch(queryClient, edits.map((edit) => ({ op: "update" as const, resource: edit.resource, id: edit.id, body: edit.body })))
			clearTray()
			refreshPageBehind(queryClient)
			setMessage("Published")
		} catch (failure) {
			const index = failure instanceof SiteAdminError ? failure.body.index : undefined
			if (typeof index === "number" && failure instanceof SiteAdminError && failure.status === 409) {
				markMoved(index)
				setMessage("Nothing was published: one record changed since you set its edit aside.")
			} else {
				setMessage(failure instanceof SiteAdminError ? failure.message : "Publishing failed.")
			}
		} finally {
			setBusy(false)
		}
	}

	return (
		<section aria-label="Changes" className="flex flex-col gap-2 p-1">
			<ul className="flex flex-col gap-2">
				{edits.map((edit) => (
					<li key={`${edit.resource}:${edit.id}`} className="admin-well flex flex-col gap-1 px-2.5 py-2 text-xs">
						<div className="flex items-center gap-1.5">
							<button type="button" className="admin-ink min-w-0 flex-1 truncate text-left text-sm font-semibold hover:underline" onClick={() => openAdminEditor(edit.resource, String(edit.id))}>
								{edit.label || `${edit.resource} #${edit.id}`}
							</button>
							<button type="button" aria-label={`Drop the change to ${edit.label}`} title="Drop this change" onClick={() => dropFromTray(edit.resource, edit.id)} className={`${ADMIN_QUIET} ${ADMIN_SMALL} ${ADMIN_ICON}`}>
								<X className="h-3.5 w-3.5" aria-hidden="true" />
							</button>
						</div>
						{/* Plain rows, not a list: each edit is the list item, and a list in a list reads as more edits. */}
						<div className="admin-ink-2 flex flex-col gap-0.5">
							{editedFields(edit).map(([label, value]) => (
								<div key={label} className="flex min-w-0 items-baseline gap-1.5">
									<span className="shrink-0">{label}</span>
									{value !== null && <span className="admin-ink min-w-0 truncate" title={value}>{value}</span>}
								</div>
							))}
						</div>
						{edit.moved && <span role="alert" style={{ color: "var(--admin-bad)" }}>Changed since you opened it</span>}
						<SaveImpact resource={edit.resource} id={edit.id} body={edit.body} />
					</li>
				))}
			</ul>
			<button type="button" className={ADMIN_ACCENT} disabled={busy} onClick={() => void publishAll()}>
				<Send className="h-4 w-4" aria-hidden="true" />
				{busy ? "Publishing" : "Publish all"}
			</button>
			{message && <p role="status" className="admin-ink-2 text-xs">{message}</p>}
		</section>
	)
}
