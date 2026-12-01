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
import { dismissAttention, useAttention } from "../../../services/siteAdminQueries"
import { SiteAdminError } from "../../../services/siteAdminFetchCalls"

export const RecordAttention = ({ resource, id }: { resource: string; id: number }) => {
	const attention = useAttention()
	const queryClient = useQueryClient()
	const [error, setError] = useState("")
	const open = (attention.data?.checks ?? []).filter(
		(check) => check.kind === "records" && check.resource === resource && check.items.some((item) => item.id === id),
	)
	if (open.length === 0) return null
	return (
		<section aria-label="Needs attention" className="flex flex-col gap-1.5 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm">
			{open.map((check) => (
				<div key={check.key} className="flex items-center gap-2">
					<TriangleAlert className="h-4 w-4 shrink-0 text-amber-400" aria-hidden="true" />
					<span className="mr-auto text-gray-100">{check.issue}</span>
					{check.can_dismiss && (
						<button
							type="button"
							onClick={() => {
								setError("")
								dismissAttention(queryClient, check.key, id).catch((failure: unknown) =>
									setError(failure instanceof SiteAdminError ? failure.message : "That didn't save."),
								)
							}}
							className="flex items-center gap-1 rounded px-1.5 py-0.5 text-xs text-gray-300 hover:bg-gray-700 hover:text-gray-100"
						>
							<Check className="h-3.5 w-3.5" aria-hidden="true" />
							Mark as fine
						</button>
					)}
				</div>
			))}
			{error && <p role="alert" className="text-xs text-red-300">{error}</p>}
		</section>
	)
}
