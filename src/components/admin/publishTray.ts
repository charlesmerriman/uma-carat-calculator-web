/**
 * Publishing the changes tray, in one place: the tray's own "Publish all" and
 * the admin bar's Publish are the same send. Every edit set aside goes as ONE
 * batch (one transaction, one History entry, one Undo, and Ctrl+Z undoes it
 * as one). If any record changed since its edit was set aside the batch
 * writes nothing, and the tray marks that edit.
 */

import { useState } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { clearTray, markMoved, useTray } from "../../services/adminTray"
import { SiteAdminError } from "../../services/siteAdminFetchCalls"
import { refreshPageBehind, runBatch } from "../../services/siteAdminQueries"

export interface TrayPublishing {
	busy: boolean
	/** Why the last send wrote nothing, or empty. */
	message: string
	/** Sends the tray; answers whether it was published. */
	publishAll: () => Promise<boolean>
}

export function usePublishTray(): TrayPublishing {
	const edits = useTray()
	const queryClient = useQueryClient()
	const [busy, setBusy] = useState(false)
	const [message, setMessage] = useState("")

	const publishAll = async () => {
		if (edits.length === 0) return false
		setBusy(true)
		setMessage("")
		try {
			await runBatch(queryClient, edits.map((edit) => ({ op: "update" as const, resource: edit.resource, id: edit.id, body: edit.body })))
			clearTray()
			refreshPageBehind(queryClient)
			// A toast: the tray is empty now, so its own list has nowhere to say it.
			toast.success(edits.length === 1 ? "Published 1 change" : `Published ${edits.length} changes`)
			return true
		} catch (failure) {
			const index = failure instanceof SiteAdminError ? failure.body.index : undefined
			if (typeof index === "number" && failure instanceof SiteAdminError && failure.status === 409) {
				markMoved(index)
				setMessage("Nothing was published: one record changed since you set its edit aside.")
			} else {
				setMessage(failure instanceof SiteAdminError ? failure.message : "Publishing failed.")
			}
			return false
		} finally {
			setBusy(false)
		}
	}

	return { busy, message, publishAll }
}
