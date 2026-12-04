/**
 * Edit many at once (notes/admin-mode-plan.md, PR 12, extra h): for the rows
 * ticked in a Library table or the tiles picked on a page, set ONE field on
 * all of them, or run one of the Django admin's list actions.
 *
 * A set-field is previewed first ("Changes 3 of 4"): the API counts the rows
 * whose value would change and writes nothing. Apply saves each one through
 * the engine in one batch, so History shows the lot as one entry with one
 * Undo, and Ctrl+Z undoes it as one. A list action can't be undone (it never
 * says which fields it changed), and is labelled as the Django admin labels it.
 */

import { useState } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { Play } from "lucide-react"
import { runAction, setField, useSiteAdminSchema } from "../../../services/siteAdminQueries"
import { SiteAdminError } from "../../../services/siteAdminFetchCalls"
import { ToggleSwitch } from "../../ToggleSwitch"
import { ADMIN_ACCENT, ADMIN_BUTTON, ADMIN_FIELD } from "./adminStyles"

interface BulkBarProps {
	resource: string
	ids: number[]
	/** After a write: the caller clears its ticks. */
	onDone: () => void
	/** Inside the admin bar: no box of its own, and one row (the bar is the box). */
	inBar?: boolean
}

export const BulkBar = ({ resource, ids, onDone, inBar = false }: BulkBarProps) => {
	const queryClient = useQueryClient()
	const schema = useSiteAdminSchema()
	const meta = schema.data?.resources.find((item) => item.name === resource)
	const fields = meta?.bulk ?? []
	const actions = meta?.can.change ? meta.actions : []
	const [fieldName, setFieldName] = useState("")
	const field = fields.find((item) => item.name === fieldName) ?? fields[0]
	const [value, setValue] = useState<string | boolean | null>(null)
	const [preview, setPreview] = useState<{ rows: number; changing: number } | null>(null)
	const [action, setAction] = useState("")
	const [message, setMessage] = useState("")
	const [busy, setBusy] = useState(false)
	if (!meta || (fields.length === 0 && actions.length === 0)) return null
	const current = value ?? (field?.type === "boolean" ? true : (field?.choices?.[0]?.[0] ?? ""))

	const fail = (failure: unknown) => setMessage(failure instanceof SiteAdminError ? failure.message : "That didn't work.")
	const run = async (work: () => Promise<void>) => {
		setBusy(true)
		setMessage("")
		try {
			await work()
		} catch (failure) {
			fail(failure)
		} finally {
			setBusy(false)
		}
	}

	return (
		<section aria-label="Edit many" className={inBar ? "flex items-center gap-2 px-1 text-sm" : "admin-well flex flex-col gap-2 px-3 py-2 text-sm"}>
			<div className={`flex items-center gap-2 ${inBar ? "" : "flex-wrap"}`}>
				<span className="admin-ink font-semibold">{ids.length} selected</span>
				{field && (
					<>
						<span className="admin-ink-3">Set</span>
						<select aria-label="Field" value={field.name} className={ADMIN_FIELD} onChange={(event) => {
							setFieldName(event.target.value)
							setValue(null)
							setPreview(null)
						}}>
							{fields.map((item) => <option key={item.name} value={item.name}>{item.label}</option>)}
						</select>
						<span className="admin-ink-3">to</span>
						{field.type === "boolean" ? (
							<ToggleSwitch checked={Boolean(current)} ariaLabel="Value" onChange={(checked) => {
								setValue(checked)
								setPreview(null)
							}} />
						) : (
							<select aria-label="Value" value={String(current)} className={ADMIN_FIELD} onChange={(event) => {
								setValue(event.target.value)
								setPreview(null)
							}}>
								{(field.choices ?? []).map(([choice, label]) => <option key={choice} value={choice}>{label}</option>)}
							</select>
						)}
						{preview === null ? (
							<button type="button" className={ADMIN_BUTTON} disabled={busy} onClick={() => void run(async () => {
								const answer = await setField(queryClient, resource, { ids, field: field.name, value: current, preview: true })
								setPreview({ rows: answer.rows ?? 0, changing: answer.changing ?? 0 })
							})}>
								Preview
							</button>
						) : (
							<>
								<span className="admin-ink-2">Changes {preview.changing} of {preview.rows}</span>
								<button type="button" className={ADMIN_ACCENT} disabled={busy || preview.changing === 0} onClick={() => void run(async () => {
									const answer = await setField(queryClient, resource, { ids, field: field.name, value: current })
									setPreview(null)
									setMessage(`Changed ${answer.changed ?? 0}`)
									onDone()
								})}>
									Apply
								</button>
							</>
						)}
					</>
				)}
				{actions.length > 0 && (
					<>
						<select aria-label="Action" value={action} className={`${ADMIN_FIELD} ml-auto`} onChange={(event) => setAction(event.target.value)}>
							<option value="">Run an action</option>
							{actions.map((item) => <option key={item.name} value={item.name}>{item.label}</option>)}
						</select>
						<button type="button" aria-label="Run" className={ADMIN_BUTTON} disabled={!action || busy} onClick={() => void run(async () => {
							const answer = await runAction(queryClient, resource, action, ids)
							setMessage((answer.messages ?? []).join(" ") || "Done")
							onDone()
						})}>
							<Play className="h-4 w-4" aria-hidden="true" />
						</button>
					</>
				)}
			</div>
			{message && <p role="status" className="admin-ink-2 text-xs">{message}</p>}
		</section>
	)
}
