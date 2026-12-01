/**
 * Everything Admin mode draws over the site, in one lazy chunk: a player's
 * browser never downloads it (AdminMount.tsx decides). While Admin view is on,
 * the click layer and the admin window; and the editor card whenever a record
 * or a tool is open (a window tool can open it). Ctrl+Z and the command bar
 * (Ctrl+K) work whenever the mode is on, the view or not (the Admin panel's
 * pages too).
 */

import { useAdminView } from "../../services/adminModeStore"
import { AdminLayer } from "./AdminLayer"
import { AdminUndoKey } from "./AdminUndoKey"
import { CommandBar } from "./CommandBar"
import { AdminWindow } from "./AdminWindow"
import { EditorCard } from "./EditorCard"
import { useAdminSelectionSerial } from "./adminSelection"

const AdminChrome = () => {
	const view = useAdminView()
	// Keyed by the selection's serial: each new pick is a fresh card (its own
	// stack of records, no draft carried over from the last).
	const serial = useAdminSelectionSerial()
	return (
		<>
			<AdminUndoKey />
			<CommandBar />
			{view && (
				<>
					<AdminLayer />
					<AdminWindow />
					<EditorCard key={serial} />
				</>
			)}
		</>
	)
}

export default AdminChrome
