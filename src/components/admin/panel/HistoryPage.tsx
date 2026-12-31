/**
 * History: the change trail with Undo (every admin write, the site's and the
 * Django admin's, newest first, for the content this account may view), under
 * headings by day, and beside it links to the Django admin's own security
 * pages, which never open on the site (tier C), and the keys Admin mode has.
 *
 * FILTERS (notes/admin-overhaul-plan.md), each kept in the address so Back
 * works and a filtered list can be linked: a word in the record's name (`q`),
 * where the change was made (`source`), how far back (`since`), and "mine"
 * (`by`, this account's handle). The API narrows the rows this account may
 * already see; a filter can never widen them.
 */

import { useState } from "react"
import { useSearchParams } from "react-router-dom"
import { ChevronLeft, ChevronRight, ExternalLink, Keyboard, Search, ShieldCheck } from "lucide-react"
import { OguriLoading } from "../../OguriLoading"
import { useAccount } from "../../../services/AuthContext"
import { useChanges } from "../../../services/siteAdminQueries"
import type { ChangeEntry } from "../../../types/siteAdmin"
import { formatDate } from "../../../utils/dateFormat"
import { ADMIN_BUTTON, ADMIN_CARD, ADMIN_FIELD, ADMIN_ICON, ADMIN_INPUT, ADMIN_KBD, ADMIN_SMALL, adminCount } from "../form/adminStyles"
import { djangoAdminUrl } from "../adminRoutes"
import { ChangeList } from "./ChangeList"

/** The Django admin's own security pages (tier C): linked, never on the site. */
const SECURITY_LINKS: Array<{ label: string; path: string }> = [
	{ label: "Groups and permissions", path: "auth/group/" },
	{ label: "Sign-in log", path: "axes/accesslog/" },
	{ label: "Lockouts", path: "axes/accessattempt/" },
	{ label: "Your authenticator", path: "two-factor/" },
]

/** Where a change was made: the trail's own three sources. */
const SOURCES: Array<[string, string]> = [["", "All"], ["site", "On the site"], ["django", "Django admin"], ["import", "Imports"]]

/** How far back, in days; the API takes the date it works out to. */
const SINCE: Array<[string, string]> = [["", "Any time"], ["1", "Today"], ["7", "The last 7 days"], ["30", "The last 30 days"]]

/** The keys Admin mode has, as they are (adminKeys.ts, CommandBar.tsx, AdminUndoKey.tsx). */
const KEYS: Array<[string, string[]]> = [
	["Undo your last save", ["Ctrl", "Z"]],
	["Find a record or a tool", ["Ctrl", "K"]],
	["Edit what the pointer is on", ["E"]],
	["Next and previous record", ["J", "K"]],
	["Pick a tile for edit many", ["Shift", "Click"]],
	["Use a record as a player would", ["Alt", "Click"]],
	["Close the editor", ["Esc"]],
]

/** The date `days` ago as the API's `since` (a calendar day, in UTC as the trail stores it). */
function sinceDate(days: string): string {
	const at = new Date(Date.now() - (Number(days) - 1) * 24 * 60 * 60 * 1000)
	return at.toISOString().slice(0, 10)
}

/** Consecutive changes of one day, under that day's heading. */
function byDay(changes: ChangeEntry[]): Array<{ day: string; changes: ChangeEntry[] }> {
	const days: Array<{ day: string; changes: ChangeEntry[] }> = []
	for (const change of changes) {
		const day = formatDate(change.at)
		const last = days[days.length - 1]
		if (last && last.day === day) last.changes.push(change)
		else days.push({ day, changes: [change] })
	}
	return days
}

export const HistoryPage = () => {
	const [params, setParams] = useSearchParams()
	const { account } = useAccount()
	const [find, setFind] = useState(params.get("q") ?? "")
	// `days` is the page's own word for "how far back"; the API takes a date.
	const days = params.get("days") ?? ""
	const query = new URLSearchParams(params)
	query.delete("days")
	if (days) query.set("since", sinceDate(days))
	const changes = useChanges(query.toString())
	const set = (name: string, value: string) => {
		const next = new URLSearchParams(params)
		if (value) next.set(name, value)
		else next.delete(name)
		next.delete("p")
		setParams(next)
	}
	const goTo = (page: number) => {
		const next = new URLSearchParams(params)
		next.set("p", String(page))
		setParams(next)
	}
	const source = params.get("source") ?? ""
	const mine = Boolean(account?.username) && params.get("by") === account?.username
	const filtered = Boolean(params.get("q") || source || days || params.get("by"))

	return (
		<div className="admin-two admin-two--aside text-(--admin-ink)">
			<section className="flex min-w-0 flex-col gap-3" aria-labelledby="history">
				<h2 id="history" className="sr-only">History</h2>
				<div className="flex flex-wrap items-center gap-2">
					<form
						role="search"
						// It gives way first, so the four filters stay on one row beside the two cards.
						className="relative max-w-xs min-w-40 flex-1 basis-40"
						onSubmit={(event) => {
							event.preventDefault()
							set("q", find.trim())
						}}
					>
						<Search className="pointer-events-none absolute top-1/2 left-2.5 h-4 w-4 -translate-y-1/2 text-(--admin-ink-3)" aria-hidden="true" />
						<input type="search" aria-label="Find a change" value={find} onChange={(event) => setFind(event.target.value)} placeholder="Find a change" className={`${ADMIN_INPUT} admin-field--icon`} />
					</form>
					<select aria-label="How far back" value={days} data-edited={days ? "" : undefined} onChange={(event) => set("days", event.target.value)} className={ADMIN_FIELD}>
						{SINCE.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
					</select>
					{account?.username && (
						<button type="button" aria-pressed={mine} className={ADMIN_BUTTON} onClick={() => set("by", mine ? "" : account.username)}>
							Mine
						</button>
					)}
					<div role="group" aria-label="Where it was made" className="admin-seg ml-auto">
						{SOURCES.map(([value, label]) => (
							<button key={value} type="button" aria-pressed={source === value} onClick={() => set("source", value)}>{label}</button>
						))}
					</div>
				</div>
				{changes.isPending ? (
					<OguriLoading in="page">Loading the history</OguriLoading>
				) : changes.isError ? (
					<p role="alert" className="admin-error text-sm">{changes.error.message}</p>
				) : changes.data.results.length === 0 ? (
					<p className="text-sm text-(--admin-ink-2)">{filtered ? "No change matches" : "No changes yet"}</p>
				) : (
					<>
						{byDay(changes.data.results).map((group) => (
							<div key={group.day} className="flex flex-col gap-2">
								<h3 className="admin-heading flex items-center gap-2">
									{group.day}
									<span className={adminCount()}>{group.changes.length}</span>
								</h3>
								<ChangeList changes={group.changes} />
							</div>
						))}
						{changes.data.pages > 1 && (
							<nav aria-label="Pages" className="flex items-center justify-end gap-2 text-sm">
								<button type="button" className={`${ADMIN_BUTTON} ${ADMIN_SMALL} ${ADMIN_ICON}`} disabled={changes.data.page <= 1} onClick={() => goTo(changes.data.page - 1)} aria-label="Newer">
									<ChevronLeft aria-hidden="true" />
								</button>
								<span className="text-(--admin-ink-2) tabular-nums">{changes.data.page} / {changes.data.pages}</span>
								<button type="button" className={`${ADMIN_BUTTON} ${ADMIN_SMALL} ${ADMIN_ICON}`} disabled={changes.data.page >= changes.data.pages} onClick={() => goTo(changes.data.page + 1)} aria-label="Older">
									<ChevronRight aria-hidden="true" />
								</button>
							</nav>
						)}
					</>
				)}
			</section>
			<aside className="flex flex-col gap-4">
				<section className={`${ADMIN_CARD} flex flex-col`}>
					<h2 className="font-display flex items-center gap-2 px-3 py-2.5 text-base font-semibold">
						<ShieldCheck className="h-4 w-4" aria-hidden="true" />
						Security
						<span className="admin-heading ml-auto">Django admin</span>
					</h2>
					<ul className="flex flex-col px-1.5 pb-1.5">
						{SECURITY_LINKS.map((link) => (
							<li key={link.path}>
								<a href={`${djangoAdminUrl()}${link.path}`} target="_blank" rel="noopener noreferrer" className="admin-menu__row justify-between">
									<span className="truncate">{link.label}</span>
									<ExternalLink aria-label="Opens the Django admin" />
								</a>
							</li>
						))}
					</ul>
				</section>
				<section className={`${ADMIN_CARD} flex flex-col`}>
					<h2 className="font-display flex items-center gap-2 px-3 py-2.5 text-base font-semibold">
						<Keyboard className="h-4 w-4" aria-hidden="true" />
						Keys
					</h2>
					<dl className="flex flex-col gap-2 px-3 pb-3 text-sm">
						{KEYS.map(([what, keys]) => (
							<div key={what} className="flex items-center gap-1.5">
								<dt className="mr-auto text-(--admin-ink-2)">{what}</dt>
								{keys.map((key) => <dd key={key}><kbd className={ADMIN_KBD}>{key}</kbd></dd>)}
							</div>
						))}
					</dl>
				</section>
			</aside>
		</div>
	)
}
