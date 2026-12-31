/**
 * Today's "Needs attention" (notes/admin-mode-plan.md, PR 10): each check
 * with rows, linking to the Library list of exactly those rows
 * (`?attention=<key>`); the game files' cards no row holds yet, each with an
 * Add prefilled with its game id and name; and "Show dismissed", the rows
 * marked fine, who marked them, and Undo.
 *
 * TWO GROUPS (notes/admin-overhaul-plan.md): what is about something soon
 * (a banner running or starting within two weeks, an upcoming event) and the
 * backlog, so 563 cards with no borderless picture stop sitting beside the
 * one banner running on predicted dates. Which group a check is in is the
 * check's own word (`urgency`, site_admin/attention.py). From an API older
 * than the overhaul's, which sends none, the list is one group as before.
 *
 * Each row is its count, the check, the first few records it names, and Open.
 * The counts end on one edge and the buttons on another.
 *
 * The "existing" row beside a missing card is a hint only: it matches by the
 * character's name, and one character has several outfits.
 */

import { useState } from "react"
import { Link } from "react-router-dom"
import { useQueryClient } from "@tanstack/react-query"
import { ChevronRight, Plus } from "lucide-react"
import { OguriLoading } from "../../OguriLoading"
import { undismissAttention, useAttention, useDismissed, useSiteAdminSchema } from "../../../services/siteAdminQueries"
import type { AttentionCheck } from "../../../types/siteAdmin"
import { formatDate } from "../../../utils/dateFormat"
import { ADMIN_BUTTON, ADMIN_CARD, ADMIN_QUIET, ADMIN_SMALL } from "../form/adminStyles"

/** How many of a check's records are named under its title. */
const NAMED = 3

/** The first few records a check names, by name: "Jungle Pocket, Katsuragi Ace and 8 more". */
function namesOf(check: AttentionCheck): string {
	const names = check.kind === "records" ? check.items.map((item) => item.label) : check.items.map((item) => item.name)
	const shown = [...new Set(names)].slice(0, NAMED).join(", ")
	return check.count > NAMED ? `${shown} and ${check.count - NAMED} more` : shown
}

export const AttentionList = () => {
	const attention = useAttention()
	const schema = useSiteAdminSchema()
	const [showDismissed, setShowDismissed] = useState(false)
	const dismissed = useDismissed(showDismissed)
	const queryClient = useQueryClient()
	const sectionOf = (resource: string | null) => schema.data?.resources.find((item) => item.name === resource)?.section

	if (attention.isPending) return <OguriLoading in="panel">Loading what needs attention</OguriLoading>
	if (attention.isError) return <p role="alert" className="admin-error text-sm">{attention.error.message}</p>
	const open = attention.data.checks.filter((check) => check.count > 0)
	const grouped = open.some((check) => check.urgency !== undefined)
	const groups: Array<{ title: string | null; checks: AttentionCheck[] }> = grouped
		? [
			{ title: "Before the Next Banner", checks: open.filter((check) => check.urgency === "soon") },
			{ title: "Backlog", checks: open.filter((check) => check.urgency !== "soon") },
		].filter((group) => group.checks.length > 0)
		: [{ title: null, checks: open }]

	const row = (check: AttentionCheck) => {
		const section = sectionOf(check.resource)
		if (check.kind === "records") {
			const to = section ? `/app/admin/${section}/${check.resource}?attention=${check.key}` : null
			return (
				<li key={check.key} className="admin-attn">
					<span className="admin-attn__count">{check.count}</span>
					<div className="flex min-w-0 flex-col">
						{to ? (
							<Link to={to} className="font-semibold hover:text-(--color-admin) hover:underline">{check.title}</Link>
						) : (
							<span className="font-semibold">{check.title}</span>
						)}
						<span className="truncate text-xs text-(--admin-ink-2)">{namesOf(check)}</span>
					</div>
					{to && (
						// The title is the link by name; this is the same way in, for a pointer.
						<Link to={to} aria-hidden="true" tabIndex={-1} className={`${ADMIN_BUTTON} ${ADMIN_SMALL}`}>
							Open
							<ChevronRight aria-hidden="true" />
						</Link>
					)}
				</li>
			)
		}
		return (
			<li key={check.key} className="admin-attn items-start!">
				<span className="admin-attn__count">{check.count}</span>
				<div className="col-span-2 flex min-w-0 flex-col gap-1">
					<span className="font-semibold">{check.title}</span>
					<ul className="flex flex-col gap-1">
						{check.items.map((item) => (
							<li key={item.game_id} className="flex flex-wrap items-center gap-2 text-xs">
								<span>{item.name}</span>
								<span className="text-(--admin-ink-2) tabular-nums">{item.game_id}</span>
								{section && (
									<Link
										to={`/app/admin/${section}/${check.resource}/new?${new URLSearchParams({ game_id: String(item.game_id), name: item.name })}`}
										className={`${ADMIN_BUTTON} ${ADMIN_SMALL}`}
									>
										<Plus aria-hidden="true" />
										Add
									</Link>
								)}
								{section && item.existing && (
									<Link to={`/app/admin/${section}/${check.resource}/${item.existing.id}`} className="text-(--admin-ink-2) hover:text-(--admin-ink) hover:underline">
										or give {item.existing.label} this game id
									</Link>
								)}
							</li>
						))}
					</ul>
				</div>
			</li>
		)
	}

	return (
		<section className={`${ADMIN_CARD} flex flex-col`} aria-labelledby="needs-attention">
			<div className="flex items-center gap-2 px-3 py-2.5">
				<h2 id="needs-attention" className="font-display mr-auto text-lg font-semibold">Needs Attention</h2>
				<button type="button" className={`${ADMIN_QUIET} ${ADMIN_SMALL}`} aria-pressed={showDismissed} onClick={() => setShowDismissed(!showDismissed)}>
					{showDismissed ? "Hide dismissed" : "Show dismissed"}
				</button>
			</div>
			{open.length === 0 && <p className="px-3 pb-3 text-sm text-(--admin-ink-2)">Nothing needs attention</p>}
			{groups.map((group) => (
				<div key={group.title ?? "all"}>
					{group.title && <h3 className="admin-heading border-t border-(--admin-line) px-3 pt-2.5 pb-1">{group.title}</h3>}
					<ul>{group.checks.map(row)}</ul>
				</div>
			))}
			{showDismissed && (
				<div className="flex flex-col gap-1 border-t border-(--admin-line) px-3 py-2.5">
					<h3 className="admin-heading">Marked Fine</h3>
					{dismissed.isPending ? (
						<OguriLoading in="panel">Loading</OguriLoading>
					) : (dismissed.data?.dismissed ?? []).length === 0 ? (
						<p className="text-sm text-(--admin-ink-2)">Nothing marked fine</p>
					) : (
						<ul className="flex flex-col gap-1">
							{dismissed.data?.dismissed.map((marked) => (
								<li key={`${marked.check}-${marked.object_id}`} className="flex flex-wrap items-center gap-2 text-sm">
									<span>{marked.label || marked.object_id}</span>
									<span className="text-(--admin-ink-2)">{marked.title}</span>
									<span className="text-xs text-(--admin-ink-2)">{marked.by ?? "Someone"}, {formatDate(marked.at)}</span>
									<button
										type="button"
										className={`${ADMIN_BUTTON} ${ADMIN_SMALL} ml-auto`}
										onClick={() => {
											void undismissAttention(queryClient, marked.check, marked.object_id).then(() =>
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
