/**
 * One record's page in the Admin panel (`.../<resource>/<id>`, or `/new`):
 * its editor (RecordForm), Delete with its preview, a link to the same record
 * in the Django admin, and its last changes. The panel's own links ask before
 * leaving with unsaved edits.
 *
 * STEP THROUGH (PR 9). Opened from the Library, the page has Previous and Next
 * (K and J) through the rows that list showed: a snapshot of their ids handed
 * over in the link's state, not the list read again, so a record fixed out of
 * its filter does not vanish from under the step. A reload loses the state,
 * and the buttons with it.
 */

import { useEffect, useState } from "react"
import { Link, useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom"
import { ChevronDown, ChevronLeft, ChevronUp, ExternalLink } from "lucide-react"
import { useRecord, useSiteAdminSchema } from "../../../services/siteAdminQueries"
import { OguriSpinner } from "../../OguriSpinner"
import { DeleteRecord } from "../form/DeleteRecord"
import { RecordAttention } from "../form/RecordAttention"
import { RecordForm } from "../form/RecordForm"
import { ADMIN_BUTTON, capitalize } from "../form/adminStyles"
import { adminKey } from "../adminKeys"
import { djangoAdminUrl } from "../adminRoutes"
import { currentAdminSelection, type EditorSeed } from "../adminSelection"
import { ChangeList } from "./ChangeList"

export const RecordPage = ({ section }: { section: string }) => {
	const { resource = "", id } = useParams()
	const adding = id === undefined
	// An add can come prefilled (`?game_id=&name=` from Today's missing cards),
	// as the Django admin's add page takes `?field=value`.
	const [search] = useSearchParams()
	const record = useRecord(resource, adding ? null : id, adding ? Object.fromEntries(search) : undefined)
	const schema = useSiteAdminSchema()
	const meta = schema.data?.resources.find((item) => item.name === resource)
	const navigate = useNavigate()
	const [dirty, setDirty] = useState(false)
	const listPath = `/app/admin/${section}/${resource}`

	const leave = (event: React.MouseEvent) => {
		if (dirty && !window.confirm("Leave without saving your changes?")) event.preventDefault()
	}

	// The Library rows this page was opened from (LibraryTable's link state),
	// and values to start the draft with ("Fill the dates", PR 15).
	const routeState = useLocation().state as { step?: number[]; seed?: EditorSeed } | null
	const step = routeState?.step
	const seed = routeState?.seed
	const at = step && id !== undefined ? step.indexOf(Number(id)) : -1
	const previousId = step && at > 0 ? step[at - 1] : null
	const nextId = step && at >= 0 && at < step.length - 1 ? step[at + 1] : null
	useEffect(() => {
		const onKeyDown = (event: KeyboardEvent) => {
			const key = adminKey(event)
			// The editor card, when open over the panel, steps instead.
			if ((key !== "j" && key !== "k") || currentAdminSelection()) return
			const target = key === "j" ? nextId : previousId
			if (target === null) return
			event.preventDefault()
			if (dirty && !window.confirm("Leave without saving your changes?")) return
			navigate(`${listPath}/${target}`, { state: { step } })
		}
		document.addEventListener("keydown", onKeyDown)
		return () => document.removeEventListener("keydown", onKeyDown)
	}, [dirty, listPath, navigate, nextId, previousId, step])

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
				{step && at >= 0 && (
					<nav aria-label="Step through the list" className="flex items-center gap-1">
						{[
							{ to: previousId, label: "Previous", key: "K", Icon: ChevronUp },
							{ to: nextId, label: "Next", key: "J", Icon: ChevronDown },
						].map(({ to, label, key, Icon }) =>
							to === null ? (
								<span key={label} aria-disabled="true" aria-label={label} className="rounded p-1 text-gray-600">
									<Icon className="h-4 w-4" aria-hidden="true" />
								</span>
							) : (
								<Link key={label} to={`${listPath}/${to}`} state={{ step }} onClick={leave} aria-label={label} title={`${label} (${key})`} className="rounded p-1 text-gray-400 hover:bg-gray-700 hover:text-gray-100">
									<Icon className="h-4 w-4" aria-hidden="true" />
								</Link>
							),
						)}
					</nav>
				)}
				{!adding && (
					<a href={djangoAdminUrl(resource, data.id ?? undefined)} target="_blank" rel="noopener noreferrer" className={ADMIN_BUTTON}>
						<ExternalLink className="h-4 w-4" aria-hidden="true" />
						Open in the Django admin
					</a>
				)}
				{!adding && data.can.delete && data.id !== null && (
					<DeleteRecord resource={resource} id={data.id} label={data.label} onDeleted={() => navigate(listPath, { replace: true })} />
				)}
			</div>

			{!adding && data.id !== null && <RecordAttention resource={resource} id={data.id} />}
			<RecordForm
				key={`${resource}-${id ?? "new"}-${seed ? "seeded" : ""}`}
				seed={seed}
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

		</div>
	)
}
