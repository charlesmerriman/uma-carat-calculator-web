/**
 * History & tools: the change trail with Undo (every admin write, the site's
 * and the Django admin's, newest first, for the content this account may
 * view), and links to the Django admin's own security pages, which never
 * open on the site (tier C).
 */

import { useSearchParams } from "react-router-dom"
import { ChevronLeft, ChevronRight, ExternalLink, ShieldCheck } from "lucide-react"
import { useChanges } from "../../../services/siteAdminQueries"
import { OguriSpinner } from "../../OguriSpinner"
import { ADMIN_BUTTON } from "../form/adminStyles"
import { djangoAdminUrl } from "../adminRoutes"
import { ChangeList } from "./ChangeList"

/** The Django admin's own security pages (tier C): linked, never on the site. */
const SECURITY_LINKS: Array<{ label: string; path: string }> = [
	{ label: "Groups and permissions", path: "auth/group/" },
	{ label: "Sign-in log", path: "axes/accesslog/" },
	{ label: "Lockouts", path: "axes/accessattempt/" },
	{ label: "Your authenticator", path: "two-factor/" },
]

export const HistoryPage = () => {
	const [params, setParams] = useSearchParams()
	const changes = useChanges(params.toString())
	const goTo = (page: number) => {
		const next = new URLSearchParams(params)
		next.set("p", String(page))
		setParams(next)
	}
	return (
		<div className="flex flex-col gap-6">
			<section className="flex flex-col gap-2">
				<h2 className="text-lg font-semibold text-gray-100">History</h2>
				{changes.isPending ? (
					<OguriSpinner />
				) : changes.isError ? (
					<p role="alert" className="text-sm text-red-300">{changes.error.message}</p>
				) : changes.data.results.length === 0 ? (
					<p className="text-sm text-gray-500">No changes yet</p>
				) : (
					<>
						<ChangeList changes={changes.data.results} />
						{changes.data.pages > 1 && (
							<nav aria-label="Pages" className="flex items-center justify-end gap-2 text-sm">
								<button type="button" className={ADMIN_BUTTON} disabled={changes.data.page <= 1} onClick={() => goTo(changes.data.page - 1)} aria-label="Newer">
									<ChevronLeft className="h-4 w-4" />
								</button>
								<span className="text-gray-400">{changes.data.page} / {changes.data.pages}</span>
								<button type="button" className={ADMIN_BUTTON} disabled={changes.data.page >= changes.data.pages} onClick={() => goTo(changes.data.page + 1)} aria-label="Older">
									<ChevronRight className="h-4 w-4" />
								</button>
							</nav>
						)}
					</>
				)}
			</section>
			<section className="flex flex-col gap-2">
				<h2 className="flex items-center gap-2 text-sm font-semibold text-gray-300">
					<ShieldCheck className="h-4 w-4" aria-hidden="true" />
					Security
				</h2>
				<ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
					{SECURITY_LINKS.map((link) => (
						<li key={link.path}>
							<a href={`${djangoAdminUrl()}${link.path}`} target="_blank" rel="noopener noreferrer" className="flex items-center justify-between gap-3 rounded-lg border border-gray-700 bg-gray-800 px-3 py-2.5 text-sm text-gray-200 transition hover:border-gray-500">
								<span className="truncate">{link.label}</span>
								<ExternalLink className="h-4 w-4 shrink-0 text-gray-400" aria-label="Opens the Django admin" />
							</a>
						</li>
					))}
				</ul>
			</section>
		</div>
	)
}
