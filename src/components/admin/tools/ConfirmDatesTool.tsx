/**
 * The Timeline's "Confirm dates" tool (notes/admin-mode-plan.md, PR 5): the
 * banner windows still on predicted global dates, oldest JP start first (the
 * next to be announced), with their global start and end to type in. Save
 * sends every filled row as ONE batch: one transaction, one rebuild of the
 * site's catalogue, one entry in History with one Undo per window.
 *
 * Each row's version is read just before the save, so a window someone else
 * changed meanwhile is refused (the batch writes nothing) rather than
 * overwritten.
 */

import { useState } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { Save } from "lucide-react"
import { OguriLoading } from "../../OguriLoading"
import { refreshCatalogueIfMounted } from "../../../services/catalogueRefresh"
import { SiteAdminError, siteAdminFetch } from "../../../services/siteAdminFetchCalls"
import { runBatch, useResourceList } from "../../../services/siteAdminQueries"
import type { AdminRecord, WireValue } from "../../../types/siteAdmin"
import { formatDate } from "../../../utils/dateFormat"
import { ADMIN_INPUT, ADMIN_PRIMARY } from "../form/adminStyles"

/** Predicted windows (the list's own "global dates" filter), by JP start, oldest first. */
const QUERY = "global_dates=predicted&o=3"
const SHOWN = 12

type Typed = Record<number, { start: string; end: string }>

const toWire = (text: string): WireValue => (text ? `${text.length === 16 ? `${text}:00` : text}Z` : null)

export const ConfirmDatesTool = () => {
	const queryClient = useQueryClient()
	const list = useResourceList("bannertimeline", QUERY)
	const [typed, setTyped] = useState<Typed>({})
	const [state, setState] = useState<"idle" | "saving">("idle")
	const [message, setMessage] = useState("")

	if (list.isPending) return <OguriLoading in="panel">Loading the banners</OguriLoading>
	if (list.isError) return <p role="alert" className="text-(--admin-bad)">{list.error.message}</p>
	const jpColumn = list.data.columns.findIndex((column) => column.name === "jp_start_date")
	const rows = list.data.rows.slice(0, SHOWN)
	const filled = Object.entries(typed).filter(([, dates]) => dates.start || dates.end)

	const save = async () => {
		setState("saving")
		setMessage("")
		try {
			const writes = await Promise.all(
				filled.map(async ([id, dates]) => {
					const record = await siteAdminFetch<AdminRecord>(`bannertimeline/${id}`)
					return {
						op: "update" as const,
						resource: "bannertimeline",
						id: Number(id),
						body: {
							version: record.version,
							fields: {
								...(dates.start ? { global_start_date: toWire(dates.start) } : {}),
								...(dates.end ? { global_end_date: toWire(dates.end) } : {}),
							},
						},
					}
				}),
			)
			await runBatch(queryClient, writes)
			void refreshCatalogueIfMounted()
			setTyped({})
			setMessage(`Confirmed ${writes.length} window${writes.length === 1 ? "" : "s"}.`)
		} catch (failure) {
			const index = failure instanceof SiteAdminError ? (failure.body.index as number | undefined) : undefined
			const name = index !== undefined ? rows.find((row) => row.id === Number(filled[index]?.[0]))?.label : undefined
			setMessage(`${name ? `${name}: ` : ""}${failure instanceof Error ? failure.message : "The save failed."} Nothing was saved.`)
		} finally {
			setState("idle")
		}
	}

	return (
		<div className="flex flex-col gap-3">
			{rows.length === 0 ? (
				<p className="text-(--admin-ink-3)">Every window has its global dates.</p>
			) : (
				<ul className="flex flex-col gap-3">
					{rows.map((row) => {
						const dates = typed[row.id] ?? { start: "", end: "" }
						const jp = jpColumn >= 0 ? row.cells[jpColumn] : null
						const set = (next: Partial<{ start: string; end: string }>) =>
							setTyped((prev) => ({ ...prev, [row.id]: { ...dates, ...next } }))
						return (
							<li key={row.id} className="flex flex-col gap-1.5 rounded-lg border border-(--admin-line) p-2.5">
								<div className="flex items-baseline justify-between gap-2">
									<span className="font-medium text-(--admin-ink)">{row.label}</span>
									{typeof jp === "string" && <span className="shrink-0 text-xs text-(--admin-ink-3)">JP {formatDate(jp)}</span>}
								</div>
								<div className="grid grid-cols-2 gap-2">
									<label className="flex flex-col gap-0.5 text-xs text-(--admin-ink-3)">
										Global start (UTC)
										<input type="datetime-local" step={1} value={dates.start} onChange={(event) => set({ start: event.target.value })} className={ADMIN_INPUT} />
									</label>
									<label className="flex flex-col gap-0.5 text-xs text-(--admin-ink-3)">
										Global end (UTC)
										<input type="datetime-local" step={1} value={dates.end} onChange={(event) => set({ end: event.target.value })} className={ADMIN_INPUT} />
									</label>
								</div>
							</li>
						)
					})}
				</ul>
			)}
			<div className="flex items-center justify-end gap-3">
				{message && <span role="status" className="mr-auto text-xs text-(--admin-ink-2)">{message}</span>}
				<button type="button" className={ADMIN_PRIMARY} disabled={state === "saving" || filled.length === 0} onClick={() => void save()}>
					<Save className="h-4 w-4" aria-hidden="true" />
					{state === "saving" ? "Saving" : `Save ${filled.length || ""}`.trim()}
				</button>
			</div>
		</div>
	)
}
