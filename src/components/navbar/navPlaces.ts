/**
 * The navbar's places: the few things the site is, each with its name (owner,
 * 2026-11-24; notes/navigation-plan.md). One list, read by the phone bar and
 * the desktop bar alike, so the two cannot disagree and a new place is one
 * entry here.
 *
 * A PLACE IS NOT A PAGE. Calculator is three pages and Timeline is two; the
 * pages inside a place are switched by that screen's own bar
 * (components/ScreenHeader.tsx), and the place stays lit on all of them, which
 * is what `isOpen` answers. Selectors (2026-11-24, web #456) and Legend Races
 * (PR 3) each had a tab here until they moved under a place; seven tabs was
 * more than a phone could name, and Encyclopedia and Rankings were icons
 * without a word below 1536px.
 *
 * Anything that is not a place (the theme, the account, the info pages) goes
 * in the menu at the end of the bar (SiteMenu), never here.
 */

import { BookOpen, CalendarDays, Calculator, ListOrdered, Swords, Wrench, type LucideIcon } from "lucide-react"
import { UMA_LIST_PATH, isEncyclopediaPath } from "../../utils/encyclopediaRoutes"
import { ADMIN_PANEL_PATH, isAdminPath } from "../admin/adminRoutes"
import { isCalculatorScreen } from "../carat-calculator/calculatorTabs"
import { isPvpScreen } from "../pvp/pvpTabs"
import { isTimelineScreen } from "../timeline/timelineTabs"

export interface NavPlace {
	id: "calculator" | "timeline" | "pvp" | "encyclopedia" | "rankings" | "admin"
	label: string
	/** Where the place's link goes: the first of its pages. */
	to: string
	icon: LucideIcon
	/** Whether `pathname` is one of the place's pages. */
	isOpen: (pathname: string) => boolean
	/**
	 * A place only some readers get. The Admin panel is a staff account with Admin
	 * mode switched on (notes/admin-mode-plan.md). Nothing is "earlyAccess" today
	 * (Rankings was until 2026-12-02); it stays for the next one.
	 */
	gate?: "earlyAccess" | "admin"
	/**
	 * Drawn in the desktop bar only. A phone's row is five named places, the
	 * most it can name (owner, 2026-11-24, icon-only places ruled out), so the
	 * Admin panel is a row in the menu there and a button in the admin bar.
	 */
	desktopOnly?: boolean
}

export const NAV_PLACES: readonly NavPlace[] = [
	{ id: "calculator", label: "Calculator", to: "/app", icon: Calculator, isOpen: isCalculatorScreen },
	{ id: "timeline", label: "Timeline", to: "/app/timeline", icon: CalendarDays, isOpen: isTimelineScreen },
	// Two pages: the event guides and the Team Trials planner, switched by the screen's header (pvp/PvpTabs.tsx).
	{ id: "pvp", label: "PvP", to: "/app/pvp", icon: Swords, isOpen: isPvpScreen },
	{ id: "encyclopedia", label: "Encyclopedia", to: UMA_LIST_PATH, icon: BookOpen, isOpen: isEncyclopediaPath },
	{ id: "rankings", label: "Rankings", to: "/app/rankings", icon: ListOrdered, isOpen: (pathname) => pathname === "/app/rankings" },
	{ id: "admin", label: "Admin", to: ADMIN_PANEL_PATH, icon: Wrench, isOpen: isAdminPath, gate: "admin", desktopOnly: true },
]

/**
 * The places this reader gets, in order. The account is unknown during the
 * prerender and while it loads, so a gated place joins after load and never
 * flashes. `admin`: a staff account with Admin mode switched on.
 */
export function navPlacesFor({ earlyAccess, admin = false }: { earlyAccess: boolean; admin?: boolean }): NavPlace[] {
	return NAV_PLACES.filter((place) => {
		if (place.gate === "earlyAccess") return earlyAccess
		if (place.gate === "admin") return admin
		return true
	})
}
