/**
 * The Admin panel's pages, said once: each page's word and icon, and the
 * address its tab opens. Read by the panel's header (AdminPanel.tsx) and the
 * command bar's "Go to" (CommandBar.tsx).
 */

import { Boxes, CalendarCheck, CalendarRange, FlaskConical, History, Users, type LucideIcon } from "lucide-react"
import type { AdminPage, AdminSection } from "../../types/account"
import { ADMIN_LAB_PATH, ADMIN_PANEL_PATH, ADMIN_SCHEDULE_PATH } from "./adminRoutes"

export const PAGE_TABS: Readonly<Record<AdminPage, { label: string; icon: LucideIcon }>> = {
	today: { label: "Today", icon: CalendarCheck },
	schedule: { label: "Schedule", icon: CalendarRange },
	library: { label: "Library", icon: Boxes },
	lab: { label: "Lab", icon: FlaskConical },
	people: { label: "People", icon: Users },
	history: { label: "History", icon: History },
}

/** Where each page's tab goes: its first address, for an account with these sections. */
export function pagePaths(sections: readonly AdminSection[]): Record<AdminPage, string> {
	return {
		today: ADMIN_PANEL_PATH,
		schedule: ADMIN_SCHEDULE_PATH,
		library: `${ADMIN_PANEL_PATH}/${sections.includes("content") ? "content" : "site"}`,
		lab: ADMIN_LAB_PATH,
		people: `${ADMIN_PANEL_PATH}/people`,
		history: `${ADMIN_PANEL_PATH}/history`,
	}
}

/** A record's own page in the panel. */
export function recordPanelPath(section: string, resource: string, id: number | string): string {
	return `${ADMIN_PANEL_PATH}/${section}/${resource}/${id}`
}
