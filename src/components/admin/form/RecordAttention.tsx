/**
 * What needs attention on ONE record (notes/admin-mode-plan.md, PR 10), above
 * its editor in the card and on the panel's record page: each check it is in,
 * by its one-line issue, with "Mark as fine" where this account may change
 * the record. Marking fine takes it out of that check for everyone; Today's
 * "Show dismissed" takes it back.
 */

import { useState } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { Check, TriangleAlert } from "lucide-react"
import { useLocation, useNavigate } from "react-router-dom"
import { useAdminView } from "../../../services/adminModeStore"
import { openAdminEditor } from "../adminSelection"
import { dismissAttention, useAttention } from "../../../services/siteAdminQueries"
import { SiteAdminError } from "../../../services/siteAdminFetchCalls"
import type { AttentionRecordsCheck } from "../../../types/siteAdmin"

export const RecordAttention = ({ resource, id }: { resource: string; id: number }) => {
	const attention = useAttention()
	const queryClient = useQueryClient()
	const [error, setError] = useState("")
	const view = useAdminView()
	const navigate = useNavigate()
	const { pathname } = useLocation()
	const open = (attention.data?.checks ?? []).filter(
		(check): check is AttentionRecordsCheck => check.kind === "records" && check.resource === resource && check.items.some((item) => item.id === id),
	)
	if (open.length === 0) return null
	return (
		<section aria-label="Needs attention" className="flex flex-col gap-1.5 admin-note px-3 py-2 text-sm">
			{open.map((check) => (
				<div key={check.key} className="flex items-center gap-2">
					<TriangleAlert className="h-4 w-4 shrink-0 text-(--admin-warn)" aria-hidden="true" />
					<span className="mr-auto text-(--admin-ink)">{check.issue}</span>
					{check.key === "window-global-dates-known" && (() => {
						const item = check.items.find((entry) => entry.id === id)
						if (!item?.global_start) return null
						// The file's dates as unsaved edits, to review; a staggered
						// release is two windows, so the uma banner's day is the editor's to check.
						const seed = {
							fields: { global_start_date: item.global_start, global_end_date: item.global_end ?? null },
							note: "From the support gacha in the game files. Check the uma banner starts the same day: a staggered release has two windows.",
						}
						return (
							<button
								type="button"
								onClick={() => (view && !pathname.startsWith("/app/admin") ? openAdminEditor(resource, String(id), undefined, seed) : navigate(pathname, { state: { seed } }))}
								className="rounded px-1.5 py-0.5 text-xs text-(--admin-ink-2) hover:bg-(--admin-face) hover:text-(--admin-ink)"
							>
								Fill the dates
							</button>
						)
					})()}
					{check.can_dismiss && (
						<button
							type="button"
							onClick={() => {
								setError("")
								dismissAttention(queryClient, check.key, id).catch((failure: unknown) =>
									setError(failure instanceof SiteAdminError ? failure.message : "That didn't save."),
								)
							}}
							className="flex items-center gap-1 rounded px-1.5 py-0.5 text-xs text-(--admin-ink-2) hover:bg-(--admin-face) hover:text-(--admin-ink)"
						>
							<Check className="h-3.5 w-3.5" aria-hidden="true" />
							Mark as fine
						</button>
					)}
				</div>
			))}
			{error && <p role="alert" className="text-xs text-(--admin-bad)">{error}</p>}
		</section>
	)
}
