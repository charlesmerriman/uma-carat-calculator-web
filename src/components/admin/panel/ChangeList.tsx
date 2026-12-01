/**
 * The change trail as a list: who, when, what changed (old value to new),
 * where from, and Undo where the API offers it. A batch (one tool's several
 * saves, a set-field over many rows) is one entry with ONE Undo, which puts
 * the whole batch back or none of it (PR 12). An entry that cannot be undone
 * says why, in the API's words (`undo_blocked`). Authors are handles, never
 * display names.
 */

import { useState } from "react"
import { Link } from "react-router-dom"
import { useQueryClient } from "@tanstack/react-query"
import { Undo2 } from "lucide-react"
import { revertBatch, revertChange, useSiteAdminSchema } from "../../../services/siteAdminQueries"
import { SiteAdminError } from "../../../services/siteAdminFetchCalls"
import type { ChangeEntry, WireValue } from "../../../types/siteAdmin"
import { formatDate } from "../../../utils/dateFormat"
import { formatTimeAgo } from "../../../utils/relativeDate"
import { ADMIN_BUTTON } from "../form/adminStyles"

const SOURCE: Record<ChangeEntry["source"], string> = { site: "On the site", django: "Django admin", import: "Import" }
const VERB: Record<string, string> = { add: "Added", change: "Changed", delete: "Deleted", revert: "Undid a change to" }
const UNDOABLE = new Set(["change", "revert"])

function fieldName(name: string): string {
	const words = name.replace(/_/g, " ")
	return words.charAt(0).toUpperCase() + words.slice(1)
}

function shortValue(value: WireValue | undefined): string {
	if (value === null || value === undefined || value === "") return "none"
	const text = typeof value === "string" ? value : JSON.stringify(value)
	return text.length > 48 ? `${text.slice(0, 47)}…` : text
}

/** Consecutive rows of one batch become one group. */
function groupByBatch(changes: ChangeEntry[]): ChangeEntry[][] {
	const groups: ChangeEntry[][] = []
	for (const change of changes) {
		const last = groups[groups.length - 1]
		if (last && change.batch && last[0].batch === change.batch) last.push(change)
		else groups.push([change])
	}
	return groups
}

/** One Undo for a whole batch, in its header. */
const BatchUndo = ({ group }: { group: ChangeEntry[] }) => {
	const queryClient = useQueryClient()
	const [state, setState] = useState<"idle" | "undoing" | "undone">("idle")
	const [error, setError] = useState("")
	const batch = group[0].batch
	if (!batch || group.every((change) => change.undo_blocked || !UNDOABLE.has(change.action))) return null
	if (state === "undone") return <span className="ml-auto text-xs text-gray-400">Undone</span>
	return (
		<>
			<button
				type="button"
				className={`${ADMIN_BUTTON} ml-auto px-2 py-0.5 text-xs`}
				disabled={state === "undoing"}
				onClick={() => {
					setState("undoing")
					setError("")
					const resources = [...new Set(group.map((change) => change.resource).filter((name): name is string => Boolean(name)))]
					revertBatch(queryClient, batch, resources)
						.then(() => setState("undone"))
						.catch((failure: unknown) => {
							setState("idle")
							setError(failure instanceof SiteAdminError ? failure.message : "Undo failed.")
						})
				}}
			>
				<Undo2 className="h-3.5 w-3.5" aria-hidden="true" />
				Undo all
			</button>
			{error && <p role="alert" className="w-full text-xs text-red-300">{error}</p>}
		</>
	)
}

const ChangeRow = ({ change, href, inBatch = false }: { change: ChangeEntry; href: string | null; inBatch?: boolean }) => {
	const queryClient = useQueryClient()
	const [state, setState] = useState<"idle" | "undoing" | "undone">("idle")
	const [error, setError] = useState("")
	const fields = Object.keys(change.after).length ? Object.keys(change.after) : Object.keys(change.before)
	// A row of a batch is undone with its batch, from the group's header.
	const canUndo = !inBatch && !change.undo_blocked && UNDOABLE.has(change.action)
	return (
		<li className="flex flex-col gap-1 border-t border-gray-700 px-3 py-2 first:border-t-0">
			<div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 text-sm">
				<span className="font-medium text-gray-100">{VERB[change.action] ?? change.action}</span>
				{href ? (
					<Link to={href} className="text-gray-200 hover:text-admin hover:underline">
						{change.label || `#${change.object_id}`}
					</Link>
				) : (
					<span className="text-gray-200">{change.label || `#${change.object_id}`}</span>
				)}
				<span className="text-xs text-gray-400">
					{change.is_you ? "you" : change.by ?? "a deleted account"}
					{" · "}
					<time dateTime={change.at} title={formatDate(change.at)}>{formatTimeAgo(change.at)}</time>
					{" · "}
					{SOURCE[change.source]}
				</span>
				{canUndo && state !== "undone" && (
					<button
						type="button"
						className={`${ADMIN_BUTTON} ml-auto px-2 py-0.5 text-xs`}
						disabled={state === "undoing"}
						onClick={() => {
							setState("undoing")
							setError("")
							revertChange(queryClient, change)
								.then(() => setState("undone"))
								.catch((failure: unknown) => {
									setState("idle")
									setError(failure instanceof SiteAdminError ? failure.message : "Undo failed.")
								})
						}}
					>
						<Undo2 className="h-3.5 w-3.5" aria-hidden="true" />
						Undo
					</button>
				)}
				{state === "undone" && <span className="ml-auto text-xs text-gray-400">Undone</span>}
			</div>
			{change.note && <p className="text-xs text-gray-300">{change.note}</p>}
			{fields.length > 0 && change.action !== "add" && change.action !== "delete" && (
				<ul className="flex flex-col text-xs text-gray-400">
					{fields.map((name) => (
						<li key={name}>
							{fieldName(name)}: {shortValue(change.before[name])} → {shortValue(change.after[name])}
						</li>
					))}
				</ul>
			)}
			{change.rows.length > 0 && (
				<p className="text-xs text-gray-400">
					{change.rows.map((row) => `${row.op === "add" ? "Added" : row.op === "delete" ? "Removed" : "Changed"} ${row.label}`).join("; ")}
				</p>
			)}
			{!inBatch && !canUndo && change.undo_blocked && <p className="text-xs text-gray-500">{change.undo_blocked}</p>}
			{error && <p role="alert" className="text-xs text-red-300">{error}</p>}
		</li>
	)
}

export const ChangeList = ({ changes }: { changes: ChangeEntry[] }) => {
	const schema = useSiteAdminSchema()
	// Where a change's record opens: its table's panel page. Nowhere for a
	// deleted record, or a table this account can't open.
	const hrefOf = (change: ChangeEntry) => {
		const section = schema.data?.resources.find((item) => item.name === change.resource)?.section
		return section && change.action !== "delete" ? `/app/admin/${section}/${change.resource}/${change.object_id}` : null
	}
	return (
		<ol className="flex flex-col gap-2">
			{groupByBatch(changes).map((group) => (
				<li key={group[0].id} className="rounded-lg border border-gray-700 bg-gray-800">
					{group.length > 1 && (
						<div className="flex flex-wrap items-center gap-2 border-b border-gray-700 px-3 py-1.5">
							<p className="text-xs font-semibold text-gray-300">{group.length} changes made together</p>
							<BatchUndo group={group} />
						</div>
					)}
					<ul>
						{group.map((change) => <ChangeRow key={change.id} change={change} href={hrefOf(change)} inBatch={group.length > 1} />)}
					</ul>
				</li>
			))}
		</ol>
	)
}
