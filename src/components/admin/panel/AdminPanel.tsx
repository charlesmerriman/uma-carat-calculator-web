/**
 * The Admin panel, /app/admin (notes/admin-mode-plan.md, Design 9): the jobs
 * that belong to no one page, organised by job rather than by table. Its pages
 * are the screen header's tabs, one per section this account may open
 * (`site_admin.sections` on GET /account, from the account's own Django admin
 * permissions):
 *
 *   Today            what changed, what starts soon, what needs a look
 *   Content          the schedule, every content table, rank tables, constants
 *   Site             pages, FAQ, changelog, supporter tier names
 *   People           accounts, supporters, moderation (after the unlock)
 *   History & tools  the change trail with Undo, imports, security links
 *
 * Lazy, staff only (anyone else is sent to the calculator), never prerendered,
 * noindex (AppRouteMeta). Renders outside the /app loading gate: it needs
 * nothing from /calculator-data.
 *
 * This is the shell. Each page lists the tables it holds, with a link to the
 * Django admin's page for each, until the site's own tables replace those
 * links (PR 4, admin-panel-library).
 */

import { Navigate, Route, Routes } from "react-router-dom"
import { useQuery } from "@tanstack/react-query"
import { Boxes, CalendarCheck, ExternalLink, Globe, History, ShieldCheck, Users, Wrench, type LucideIcon } from "lucide-react"
import { useAccount } from "../../../services/AuthContext"
import { siteAdminFetch, type SiteAdminSchema } from "../../../services/siteAdminFetchCalls"
import type { AdminSection } from "../../../types/account"
import { OguriSpinner } from "../../OguriSpinner"
import { ScreenHeader } from "../../ScreenHeader"
import { ADMIN_PANEL_PATH, adminSections, djangoAdminUrl, isSiteAdmin } from "../adminRoutes"

interface SectionTab {
	label: string
	short?: string
	path: string
	icon: LucideIcon
}

const SECTION_TABS: Record<AdminSection, SectionTab> = {
	today: { label: "Today", path: "", icon: CalendarCheck },
	content: { label: "Content", path: "content", icon: Boxes },
	site: { label: "Site", path: "site", icon: Globe },
	people: { label: "People", path: "people", icon: Users },
	history: { label: "History & tools", short: "History", path: "history", icon: History },
}

/** The Django admin's own security pages (tier C): linked, never on the site. */
const SECURITY_LINKS: Array<{ label: string; path: string }> = [
	{ label: "Groups and permissions", path: "auth/group/" },
	{ label: "Sign-in log", path: "axes/accesslog/" },
	{ label: "Lockouts", path: "axes/accessattempt/" },
	{ label: "Your authenticator", path: "two-factor/" },
]

const LINK_ROW =
	"flex items-center justify-between gap-3 rounded-lg border border-gray-700 bg-gray-800 px-3 py-2.5 text-sm text-gray-200 transition hover:border-gray-500"

function useSiteAdminSchema() {
	return useQuery({
		queryKey: ["site-admin", "schema"],
		queryFn: ({ signal }) => siteAdminFetch<SiteAdminSchema>("schema", { signal }),
		staleTime: 5 * 60 * 1000,
	})
}

const SectionPage = ({ section }: { section: AdminSection }) => {
	const schema = useSiteAdminSchema()
	if (schema.isPending) return <OguriSpinner />
	if (schema.isError) return <p className="text-sm text-red-300">{schema.error.message}</p>
	const resources = schema.data.resources.filter((resource) => section === "today" || resource.section === section)
	return (
		<div className="flex flex-col gap-6">
			{resources.length > 0 && (
				<ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
					{resources.map((resource) => (
						<li key={resource.name}>
							<a href={djangoAdminUrl(resource.name)} target="_blank" rel="noopener noreferrer" className={LINK_ROW}>
								<span className="truncate">{resource.label_plural}</span>
								<ExternalLink className="h-4 w-4 shrink-0 text-gray-400" aria-label="Opens the Django admin" />
							</a>
						</li>
					))}
				</ul>
			)}
			{section === "history" && (
				<section className="flex flex-col gap-2">
					<h2 className="flex items-center gap-2 text-sm font-semibold text-gray-300">
						<ShieldCheck className="h-4 w-4" aria-hidden="true" />
						Security
					</h2>
					<ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
						{SECURITY_LINKS.map((link) => (
							<li key={link.path}>
								<a href={`${djangoAdminUrl()}${link.path}`} target="_blank" rel="noopener noreferrer" className={LINK_ROW}>
									<span className="truncate">{link.label}</span>
									<ExternalLink className="h-4 w-4 shrink-0 text-gray-400" aria-label="Opens the Django admin" />
								</a>
							</li>
						))}
					</ul>
				</section>
			)}
		</div>
	)
}

const AdminPanel = () => {
	const { account, status } = useAccount()
	if (status === "loading") {
		return (
			<div className="flex min-h-[40vh] items-center justify-center">
				<OguriSpinner />
			</div>
		)
	}
	if (!isSiteAdmin(account)) return <Navigate to="/app" replace />
	const sections = adminSections(account)
	const tabs = sections.map((section) => {
		const tab = SECTION_TABS[section]
		return {
			label: tab.label,
			short: tab.short,
			icon: tab.icon,
			to: tab.path ? `${ADMIN_PANEL_PATH}/${tab.path}` : ADMIN_PANEL_PATH,
		}
	})
	return (
		<>
			<ScreenHeader kind="links" title="Admin" icon={Wrench} label="Admin panel" column="max-w-[76rem]" tabs={tabs} />
			<div className="mx-auto w-full max-w-[76rem] px-4 py-6">
				<Routes>
					{sections.map((section) =>
						SECTION_TABS[section].path ? (
							<Route key={section} path={SECTION_TABS[section].path} element={<SectionPage section={section} />} />
						) : (
							<Route key={section} index element={<SectionPage section={section} />} />
						),
					)}
					<Route path="*" element={<Navigate to={ADMIN_PANEL_PATH} replace />} />
				</Routes>
			</div>
		</>
	)
}

export default AdminPanel
