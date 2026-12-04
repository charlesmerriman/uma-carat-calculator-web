/**
 * Delete, with its preview first: what the delete takes with it (the Django
 * admin's collector, players' planned rows counted), and the button only when
 * nothing refuses it. One component for the Admin panel's record page and the
 * editor card, so the two delete the same way. A delete cannot be undone.
 */

import { useState } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { Trash2 } from "lucide-react"
import { deleteRecord, fetchDeletePreview } from "../../../services/siteAdminQueries"
import { SiteAdminError } from "../../../services/siteAdminFetchCalls"
import type { DeletePreview } from "../../../types/siteAdmin"
import { AdminDialog } from "./AdminDialog"
import { ADMIN_BUTTON, ADMIN_DANGER } from "./adminStyles"

interface DeleteRecordProps {
	resource: string
	id: number
	label: string
	onDeleted: () => void
	/** One more line for the dialog (a skill the game files will bring back). */
	note?: string
	/** A row of a menu (the editor's More), in place of a button of its own. */
	row?: boolean
}

export const DeleteRecord = ({ resource, id, label, onDeleted, note, row = false }: DeleteRecordProps) => {
	const queryClient = useQueryClient()
	const [preview, setPreview] = useState<DeletePreview | null>(null)
	const [error, setError] = useState("")
	return (
		<>
			<button
				type="button"
				aria-label={row ? `Delete ${label}` : undefined}
				className={row ? "admin-menu__row admin-menu__row--danger" : ADMIN_DANGER}
				onClick={() => {
					setError("")
					void fetchDeletePreview(resource, id).then(setPreview)
				}}
			>
				<Trash2 className="h-4 w-4" aria-hidden="true" />
				Delete
			</button>
			{preview && (
				<AdminDialog
					title={`Delete ${label}?`}
					onClose={() => setPreview(null)}
					actions={
						<>
							<button type="button" className={ADMIN_BUTTON} onClick={() => setPreview(null)}>Cancel</button>
							{preview.blocked.length === 0 && preview.protected.length === 0 && (
								<button
									type="button"
									className={ADMIN_DANGER}
									onClick={() => {
										deleteRecord(queryClient, resource, id, preview.total)
											.then(() => {
												setPreview(null)
												onDeleted()
											})
											.catch((failure: unknown) => setError(failure instanceof SiteAdminError ? failure.message : "The delete failed."))
									}}
								>
									Delete
								</button>
							)}
						</>
					}
				>
					<ul className="flex flex-col gap-0.5">
						{preview.counts.map((count) => (
							<li key={count.label}>{count.count} {count.label}</li>
						))}
					</ul>
					{preview.players > 0 && <p className="mt-2">Planned by {preview.players} player{preview.players === 1 ? "" : "s"}.</p>}
					{preview.blocked.length > 0 && <p className="mt-2 text-(--admin-bad)">Your account can't delete {preview.blocked.join(", ")}.</p>}
					{preview.protected.length > 0 && <p className="mt-2 text-(--admin-bad)">Other records need it: {preview.protected.join(", ")}.</p>}
					{note && <p className="mt-2">{note}</p>}
					<p className="mt-2 text-(--admin-ink-3)">A delete can't be undone.</p>
					{error && <p role="alert" className="mt-2 text-(--admin-bad)">{error}</p>}
				</AdminDialog>
			)}
		</>
	)
}
