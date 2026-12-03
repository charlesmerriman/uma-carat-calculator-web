/**
 * Admin mode's addresses and the one question every piece asks first: is this
 * account a site admin with Admin mode on? Small and in the main bundle; the
 * admin code itself loads lazily (AdminMount.tsx).
 */

import { API_URL } from "../../config/apiSource"
import type { Account, AdminPage, AdminSection } from "../../types/account"

/** The Admin panel's place in the navbar. */
export const ADMIN_PANEL_PATH = "/app/admin"

export function isAdminPath(pathname: string): boolean {
	return pathname === ADMIN_PANEL_PATH || pathname.startsWith(`${ADMIN_PANEL_PATH}/`)
}

/** Whether the account may use Admin mode at all (the server's answer). */
export function isSiteAdmin(account: Account | null | undefined): boolean {
	return Boolean(account?.site_admin?.on)
}

export function adminSections(account: Account | null | undefined): AdminSection[] {
	return account?.site_admin?.on ? account.site_admin.sections : []
}

/**
 * The panel's pages for this account, in order: the API's own list, or, from
 * an API older than the overhaul's, the same answer worked out from its
 * sections (Schedule needs the content tables; the Library either kind).
 */
export function adminPages(account: Account | null | undefined): AdminPage[] {
	if (!account?.site_admin?.on) return []
	// A page this build has no tab for (an API a release ahead) is left out: the
	// api deploys before the web, and a tab with no name must never be drawn.
	if (account.site_admin.pages) return account.site_admin.pages.filter((page) => KNOWN_PAGES.has(page))
	const sections = account.site_admin.sections
	const pages: AdminPage[] = ["today"]
	if (sections.includes("content")) pages.push("schedule")
	if (sections.includes("content") || sections.includes("site")) pages.push("library")
	if (sections.includes("people")) pages.push("people")
	pages.push("history")
	return pages
}

/** Every page this build draws. */
const KNOWN_PAGES: ReadonlySet<string> = new Set<AdminPage>(["today", "schedule", "library", "lab", "people", "history"])

/** The Lab's address (notes/data-lab-plan.md). */
export const ADMIN_LAB_PATH = `${ADMIN_PANEL_PATH}/lab`

/** The schedule board's address: under the content section, where its tables are. */
export const ADMIN_SCHEDULE_PATH = `${ADMIN_PANEL_PATH}/content/schedule`

/**
 * The Django admin, beside the API: production serves it at /admin on the
 * site's own address (/api is the API), a local server at /admin on :8000.
 * With a resource, its list page; with an id too, that record's page.
 */
export function djangoAdminUrl(resource?: string, id?: string | number): string {
	const base = `${API_URL.replace(/\/api\/?$/, "").replace(/\/+$/, "")}/admin/`
	if (!resource) return base
	const list = `${base}calculatorapi/${resource}/`
	return id === undefined ? list : `${list}${id}/change/`
}
