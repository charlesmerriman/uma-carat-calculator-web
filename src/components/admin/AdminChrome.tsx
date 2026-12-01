/**
 * Everything Admin mode draws over the site, in one lazy chunk: a player's
 * browser never downloads it (AdminMount.tsx decides). While Admin view is on,
 * the click layer and the admin window; and the editor card whenever a record
 * or a tool is open (a window tool can open it). Ctrl+Z and the command bar
 * (Ctrl+K) work whenever the mode is on, the view or not (the Admin panel's
 * pages too).
 */

import { useEffect } from "react"
import { useAccount } from "../../services/AuthContext"
import { useAdminView } from "../../services/adminModeStore"
import { bindTray } from "../../services/adminTray"
import { AdminLayer } from "./AdminLayer"
import { AdminUndoKey } from "./AdminUndoKey"
import { CommandBar } from "./CommandBar"
import { AdminWindow } from "./AdminWindow"
import { AdminTimelineEvents } from "./AdminTimelineEvents"
import { EditorCard } from "./EditorCard"
import { useAdminSelectionSerial } from "./adminSelection"

const AdminChrome = () => {
	const view = useAdminView()
	// Keyed by the selection's serial: each new pick is a fresh card (its own
	// stack of records, no draft carried over from the last).
	const serial = useAdminSelectionSerial()
	// The changes tray is this account's, kept on this device (PR 14).
	const { account } = useAccount()
	const handle = account?.username ?? null
	useEffect(() => bindTray(handle), [handle])
	return (
		<>
			<AdminUndoKey />
			<CommandBar />
			{view && (
				<>
					<AdminLayer />
					<AdminWindow />
					<AdminTimelineEvents />
					<EditorCard key={serial} />
				</>
			)}
		</>
	)
}

export default AdminChrome
