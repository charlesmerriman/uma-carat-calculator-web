/**
 * Where Admin mode joins the site: once, at the app root (App.tsx), because
 * the info pages and the Encyclopedia's detail pages render outside the /app
 * loading gate and are editable too. Renders nothing at all unless the account
 * is a site admin (the server's `site_admin.on`) AND Admin mode is switched on
 * on this device; only then is the admin chunk fetched. During a build-time
 * render and the first hydrating render both are false, so prerendered HTML
 * never carries any of it.
 */

import { Suspense, lazy } from "react"
import { useAccount } from "../../services/AuthContext"
import { useAdminMode } from "../../services/adminModeStore"
import { isSiteAdmin } from "./adminRoutes"

const AdminChrome = lazy(() => import("./AdminChrome"))

export const AdminMount = () => {
	const { account } = useAccount()
	const mode = useAdminMode()
	if (!mode || !isSiteAdmin(account)) return null
	return (
		<Suspense fallback={null}>
			<AdminChrome />
		</Suspense>
	)
}
