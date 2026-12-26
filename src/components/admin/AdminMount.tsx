/**
 * Where Admin mode joins the site: once, at the app root (App.tsx), because
 * the info pages and the Encyclopedia's detail pages render outside the /app
 * loading gate and are editable too. Renders nothing at all unless the account
 * is a site admin (the server's `site_admin.on`) AND Admin mode is switched on
 * on this device; only then is the admin chunk fetched. During a build-time
 * render and the first hydrating render both are false, so prerendered HTML
 * never carries any of it.
 *
 * The authenticator code's dialog mounts here too, on its own, because Admin
 * mode is still off when switching it on asks for one. After a right code the
 * reads that were refused are read again, and only those: the page, an open
 * form and the account are left alone.
 */

import { Suspense, lazy, useEffect } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { useAccount } from "../../services/AuthContext"
import { useAdminMode } from "../../services/adminModeStore"
import { useAdminCode } from "../../services/adminUnlock"
import { isCodeRefusal } from "../../services/siteAdminFetchCalls"
import { isSiteAdmin } from "./adminRoutes"

const AdminChrome = lazy(() => import("./AdminChrome"))
const AdminCodeDialog = lazy(() => import("./AdminCodeDialog"))

export const AdminMount = () => {
	const { account } = useAccount()
	const mode = useAdminMode()
	const { asking, unlocks } = useAdminCode()
	const queryClient = useQueryClient()
	useEffect(() => {
		if (unlocks > 0) void queryClient.invalidateQueries({ predicate: (query) => isCodeRefusal(query.state.error) })
	}, [queryClient, unlocks])
	if (!isSiteAdmin(account)) return null
	return (
		<>
			{mode && (
				<Suspense fallback={null}>
					<AdminChrome />
				</Suspense>
			)}
			{asking && (
				<Suspense fallback={null}>
					<AdminCodeDialog />
				</Suspense>
			)}
		</>
	)
}
