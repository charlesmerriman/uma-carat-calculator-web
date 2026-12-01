/**
 * Everything Admin mode draws over the site, in one lazy chunk: a player's
 * browser never downloads it (AdminMount.tsx decides). While Admin view is on,
 * the click layer and the admin window.
 */

import { useAdminView } from "../../services/adminModeStore"
import { AdminLayer } from "./AdminLayer"
import { AdminWindow } from "./AdminWindow"

const AdminChrome = () => {
	const view = useAdminView()
	if (!view) return null
	return (
		<>
			<AdminLayer />
			<AdminWindow />
		</>
	)
}

export default AdminChrome
