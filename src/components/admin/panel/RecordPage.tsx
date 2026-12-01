/**
 * One record's page in the Admin panel (`.../<resource>/<id>`, or `/new`):
 * its editor (RecordForm), Delete with its preview, a link to the same record
 * in the Django admin, and its last changes. The panel's own links ask before
 * leaving with unsaved edits.
 */

import { useState } from "react"
import { Link, useNavigate, useParams } from "react-router-dom"
import { useQueryClient } from "@tanstack/react-query"
import { ChevronLeft, ExternalLink, Trash2 } from "lucide-react"
import { deleteRecord, fetchDeletePreview, useRecord, useSiteAdminSchema } from "../../../services/siteAdminQueries"
import { SiteAdminError } from "../../../services/siteAdminFetchCalls"
import type { DeletePreview } from "../../../types/siteAdmin"
import { OguriSpinner } from "../../OguriSpinner"
import { AdminDialog } from "../form/AdminDialog"
import { RecordForm } from "../form/RecordForm"
import { ADMIN_BUTTON, ADMIN_DANGER, capitalize } from "../form/adminStyles"
import { djangoAdminUrl } from "../adminRoutes"
import { ChangeList } from "./ChangeList"

export const RecordPage = ({ section }: { section: string }) => {
	const { resource = "", id } = useParams()
	const adding = id === undefined
	const record = useRecord(resource, adding ? null : id)
	const schema = useSiteAdminSchema()
	const meta = schema.data?.resources.find((item) => item.name === resource)
	const navigate = useNavigate()
	const queryClient = useQueryClient()
	const [dirty, setDirty] = useState(false)
	const [preview, setPreview] = useState<DeletePreview | null>(null)
	const [deleteError, setDeleteError] = useState("")
	const listPath = `/app/admin/${section}/${resource}`

	const leave = (event: React.MouseEvent) => {
		if (dirty && !window.confirm("Leave without saving your changes?")) event.preventDefault()
	}

	if (record.isPending) return <OguriSpinner />
	if (record.isError) return <p role="alert" className="text-sm text-red-300">{record.error.message}</p>
	const data = record.data

	return (
		<div className="flex min-w-0 flex-col gap-4">
			<div className="flex flex-wrap items-center gap-2">
				<Link to={listPath} onClick={leave} className="flex items-center gap-1 text-sm text-gray-400 hover:text-gray-100">
					<ChevronLeft className="h-4 w-4" aria-hidden="true" />
					{capitalize(meta?.label_plural ?? resource)}
				</Link>
				<h2 className="mr-auto w-full text-lg font-semibold text-gray-100 sm:w-auto">
					{adding ? `New ${meta?.label ?? resource}` : data.label}
				</h2>
				{!adding && (
					<a href={djangoAdminUrl(resource, data.id ?? undefined)} target="_blank" rel="noopener noreferrer" className={ADMIN_BUTTON}>
						<ExternalLink className="h-4 w-4" aria-hidden="true" />
						Open in the Django admin
					</a>
				)}
				{!adding && data.can.delete && (
					<button
						type="button"
						className={ADMIN_DANGER}
						onClick={() => {
							setDeleteError("")
							void fetchDeletePreview(resource, data.id as number).then(setPreview)
						}}
					>
						<Trash2 className="h-4 w-4" aria-hidden="true" />
						Delete
					</button>
				)}
			</div>

			<RecordForm
				key={`${resource}-${id ?? "new"}`}
				record={data}
				onDirty={setDirty}
				onSaved={(saved) => {
					if (adding && saved.id !== null) navigate(`${listPath}/${saved.id}`, { replace: true })
				}}
			/>

			{!adding && data.changes && data.changes.length > 0 && (
				<section className="flex flex-col gap-2">
					<h3 className="text-sm font-semibold text-gray-300">Last changes</h3>
					<ChangeList changes={data.changes} />
				</section>
			)}

			{preview && (
				<AdminDialog
					title={`Delete ${data.label}?`}
					onClose={() => setPreview(null)}
					actions={
						<>
							<button type="button" className={ADMIN_BUTTON} onClick={() => setPreview(null)}>Cancel</button>
							{preview.blocked.length === 0 && preview.protected.length === 0 && (
								<button
									type="button"
									className={ADMIN_DANGER}
									onClick={() => {
										deleteRecord(queryClient, resource, data.id as number, preview.total)
											.then(() => navigate(listPath, { replace: true }))
											.catch((failure: unknown) => setDeleteError(failure instanceof SiteAdminError ? failure.message : "The delete failed."))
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
					{preview.blocked.length > 0 && <p className="mt-2 text-red-300">Your account can't delete {preview.blocked.join(", ")}.</p>}
					{preview.protected.length > 0 && <p className="mt-2 text-red-300">Other records need it: {preview.protected.join(", ")}.</p>}
					<p className="mt-2 text-gray-400">A delete can't be undone.</p>
					{deleteError && <p role="alert" className="mt-2 text-red-300">{deleteError}</p>}
				</AdminDialog>
			)}
		</div>
	)
}
