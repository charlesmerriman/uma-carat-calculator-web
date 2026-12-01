/**
 * Today's "Needs attention" (notes/admin-mode-plan.md, PR 10): each check
 * with rows, its count linking to the Library list of exactly those rows
 * (`?attention=<key>`); the game files' cards no row holds yet, each with an
 * Add prefilled with its game id and name; and "Show dismissed", the rows
 * marked fine, who marked them, and Undo.
 *
 * The "existing" row beside a missing card is a hint only: it matches by the
 * character's name, and one character has several outfits.
 */

import { useState } from "react"
import { Link } from "react-router-dom"
import { useQueryClient } from "@tanstack/react-query"
import { Plus } from "lucide-react"
import { undismissAttention, useAttention, useDismissed, useSiteAdminSchema } from "../../../services/siteAdminQueries"
import { formatDate } from "../../../utils/dateFormat"
import { OguriSpinner } from "../../OguriSpinner"
import { ADMIN_BUTTON } from "../form/adminStyles"

export const AttentionList = () => {
	const attention = useAttention()
	const schema = useSiteAdminSchema()
	const [showDismissed, setShowDismissed] = useState(false)
	const dismissed = useDismissed(showDismissed)
	const queryClient = useQueryClient()
	const sectionOf = (resource: string | null) => schema.data?.resources.find((item) => item.name === resource)?.section

	if (attention.isPending) return <OguriSpinner />
	if (attention.isError) return <p role="alert" className="text-sm text-red-300">{attention.error.message}</p>
	const open = attention.data.checks.filter((check) => check.count > 0)

	return (
		<section className="flex flex-col gap-2" aria-labelledby="needs-attention">
			<div className="flex items-center gap-2">
				<h2 id="needs-attention" className="mr-auto text-lg font-semibold text-gray-100">Needs attention</h2>
				<button type="button" className="text-xs text-gray-400 hover:text-gray-100" aria-pressed={showDismissed} onClick={() => setShowDismissed(!showDismissed)}>
					{showDismissed ? "Hide dismissed" : "Show dismissed"}
				</button>
			</div>
			{open.length === 0 && <p className="text-sm text-gray-500">Nothing needs attention</p>}
			<ul className="flex flex-col gap-1">
				{open.map((check) => {
					const section = sectionOf(check.resource)
					if (check.kind === "records") {
						return (
							<li key={check.key} className="flex items-center gap-2 text-sm">
								{section ? (
									<Link to={`/app/admin/${section}/${check.resource}?attention=${check.key}`} className="text-gray-100 hover:text-admin hover:underline">
										{check.title}
									</Link>
								) : (
									<span className="text-gray-100">{check.title}</span>
								)}
								<span className="rounded-full bg-gray-700 px-2 text-xs text-gray-200">{check.count}</span>
							</li>
						)
					}
					return (
						<li key={check.key} className="flex flex-col gap-1 text-sm">
							<span className="text-gray-100">
								{check.title} <span className="rounded-full bg-gray-700 px-2 text-xs text-gray-200">{check.count}</span>
							</span>
							<ul className="flex flex-col gap-1 pl-3">
								{check.items.map((item) => (
									<li key={item.game_id} className="flex flex-wrap items-center gap-2 text-xs">
										<span className="text-gray-200">{item.name}</span>
										<span className="text-gray-500">{item.game_id}</span>
										{section && (
											<Link
												to={`/app/admin/${section}/${check.resource}/new?${new URLSearchParams({ game_id: String(item.game_id), name: item.name })}`}
												className={ADMIN_BUTTON}
											>
												<Plus className="h-3.5 w-3.5" aria-hidden="true" />
												Add
											</Link>
										)}
										{section && item.existing && (
											<Link to={`/app/admin/${section}/${check.resource}/${item.existing.id}`} className="text-gray-400 hover:text-gray-100 hover:underline">
												or give {item.existing.label} this game id
											</Link>
										)}
									</li>
								))}
							</ul>
						</li>
					)
				})}
			</ul>
			{showDismissed && (
				<div className="flex flex-col gap-1">
					<h3 className="text-sm font-semibold text-gray-300">Marked fine</h3>
					{dismissed.isPending ? (
						<OguriSpinner />
					) : (dismissed.data?.dismissed ?? []).length === 0 ? (
						<p className="text-sm text-gray-500">Nothing marked fine</p>
					) : (
						<ul className="flex flex-col gap-1">
							{dismissed.data?.dismissed.map((row) => (
								<li key={`${row.check}-${row.object_id}`} className="flex flex-wrap items-center gap-2 text-sm">
									<span className="text-gray-100">{row.label || row.object_id}</span>
									<span className="text-gray-400">{row.title}</span>
									<span className="text-xs text-gray-500">{row.by ?? "Someone"}, {formatDate(row.at)}</span>
									<button
										type="button"
										className="ml-auto text-xs text-gray-300 hover:text-gray-100 hover:underline"
										onClick={() => {
											void undismissAttention(queryClient, row.check, row.object_id).then(() =>
												queryClient.invalidateQueries({ queryKey: ["site-admin", "attention", "dismissed"] }),
											)
										}}
									>
										Undo
									</button>
								</li>
							))}
						</ul>
					)}
				</div>
			)}
		</section>
	)
}
