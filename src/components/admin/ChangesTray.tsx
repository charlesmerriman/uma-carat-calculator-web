/**
 * The changes tray in the admin window (notes/admin-mode-plan.md, PR 14):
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
import { clearTray, dropFromTray, markMoved, useTray } from "../../services/adminTray"
import { SiteAdminError } from "../../services/siteAdminFetchCalls"
import { refreshPageBehind, runBatch } from "../../services/siteAdminQueries"
import { openAdminEditor } from "./adminSelection"
import { SaveImpact } from "./form/SaveImpact"
import { ADMIN_PRIMARY } from "./form/adminStyles"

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
		<section aria-label="Changes" className="flex flex-col gap-1.5 rounded-md border border-gray-700 p-2">
			<h3 className="text-xs font-semibold text-gray-300">Changes ({edits.length})</h3>
			<ul className="flex max-h-64 flex-col gap-2 overflow-y-auto">
				{edits.map((edit) => (
					<li key={`${edit.resource}:${edit.id}`} className="flex flex-col gap-1 text-xs">
						<div className="flex items-center gap-1.5">
							<button type="button" className="min-w-0 flex-1 truncate text-left text-gray-100 hover:underline" onClick={() => openAdminEditor(edit.resource, String(edit.id))}>
								{edit.label || `${edit.resource} #${edit.id}`}
							</button>
							<button type="button" aria-label={`Drop the change to ${edit.label}`} onClick={() => dropFromTray(edit.resource, edit.id)} className="rounded p-0.5 text-gray-400 hover:bg-gray-700 hover:text-gray-100">
								<X className="h-3.5 w-3.5" aria-hidden="true" />
							</button>
						</div>
						<span className="text-gray-400">{(edit.fieldLabels ?? Object.keys(edit.body.fields ?? {})).join(", ") || "Rows"}</span>
						{edit.moved && <span role="alert" className="text-red-300">Changed since you opened it</span>}
						<SaveImpact resource={edit.resource} id={edit.id} body={edit.body} />
					</li>
				))}
			</ul>
			<button type="button" className={`${ADMIN_PRIMARY} justify-center`} disabled={busy} onClick={() => void publishAll()}>
				<Send className="h-4 w-4" aria-hidden="true" />
				{busy ? "Publishing" : "Publish all"}
			</button>
			{message && <p role="status" className="text-xs text-gray-300">{message}</p>}
		</section>
	)
}
