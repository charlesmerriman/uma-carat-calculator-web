/**
 * The navbar's "Admin view" button (notes/admin-mode-plan.md, Design 9): on,
 * records on the page are outlined and a click opens their editor; off, the
 * page reads as a player sees it. Filled in the brand colour while on, so the
 * state reads at a glance. Only for a staff account with Admin mode switched
 * on in the menu; nothing at all otherwise. Icon only below desktop-nav, like
 * the Team button beside it.
 */

import { MousePointerClick } from "lucide-react"
import { useAccount } from "../../services/AuthContext"
import { setAdminView, useAdminMode, useAdminView } from "../../services/adminModeStore"
import { confirmLeaveEditor } from "../admin/adminSelection"
import { isSiteAdmin } from "../admin/adminRoutes"
import { NAV_BUTTON } from "./navStyles"

export const AdminViewButton = () => {
	const { account } = useAccount()
	const mode = useAdminMode()
	const view = useAdminView()
	if (!mode || !isSiteAdmin(account)) return null
	return (
		<button
			type="button"
			data-admin-chrome=""
			aria-pressed={view}
			title={view ? "Turn off Admin view (Alt-click uses a record as normal)" : "Turn on Admin view"}
			// Turning the view off closes the editor: unsaved edits ask first.
			onClick={() => (view ? confirmLeaveEditor() && setAdminView(false) : setAdminView(true))}
			// On is painted by a rule keyed off aria-pressed (index.css, "ADMIN VIEW
			// BUTTON, ON"): the navbar's key style outweighs utilities here.
			className={`${NAV_BUTTON} px-2.5`}
		>
			<MousePointerClick className="h-4 w-4" aria-hidden="true" />
			<span className="hidden whitespace-nowrap desktop-nav:inline">Admin view</span>
		</button>
	)
}
