/**
 * Everything Admin mode draws over the site, in one lazy chunk: a player's
 * browser never downloads it (AdminMount.tsx decides). While Admin view is on,
 * the click layer and the admin bar; and the editor card whenever a record
 * or a tool is open (one of the bar's tools can open it). Ctrl+Z and the command bar
 * (Ctrl+K) work whenever the mode is on, the view or not (the Admin panel's
 * pages too).
 */

import { useEffect, useMemo } from "react"
// The admin's roles, parts and marks. Imported here and by the panel, so the
// stylesheet rides in the lazy chunks and never reaches a player.
import "./admin.css"
import { useAccount } from "../../services/AuthContext"
import { useAdminView } from "../../services/adminModeStore"
import { bindTray } from "../../services/adminTray"
import { bindLabChanges } from "../../services/labChanges"
import { useSiteAdminSchema } from "../../services/siteAdminQueries"
import { AdminLayer } from "./AdminLayer"
import { capitalize } from "./form/adminStyles"
import { AdminUndoKey } from "./AdminUndoKey"
import { CommandBar } from "./CommandBar"
import { AdminBar } from "./AdminBar"
import { AdminJpDates } from "./AdminJpDates"
import { AdminTimelineEvents } from "./AdminTimelineEvents"
import { EditorCard } from "./EditorCard"
import { FiguresLayer } from "./FiguresLayer"
import { useAdminFigures } from "./adminFigures"
import { useAdminSelectionSerial } from "./adminSelection"

const AdminChrome = () => {
	const view = useAdminView()
	const figures = useAdminFigures()
	// Keyed by the selection's serial: each new pick is a fresh card (its own
	// stack of records, no draft carried over from the last).
	const serial = useAdminSelectionSerial()
	// The changes tray is this account's, kept on this device (PR 14).
	const { account } = useAccount()
	const handle = account?.username ?? null
	useEffect(() => bindTray(handle), [handle])
	// The Lab's staged changes too, so signing out anywhere finds them (SiteMenu).
	useEffect(() => bindLabChanges(handle), [handle])
	// Each table's own name ("Uma banner"), for the label on the record under
	// the pointer. From the schema, so the word is the admin's and lives once.
	const schema = useSiteAdminSchema()
	const labels = useMemo(
		() => Object.fromEntries((schema.data?.resources ?? []).map((resource) => [resource.name, capitalize(resource.label)])),
		[schema.data],
	)
	return (
		<>
			<AdminUndoKey />
			<CommandBar />
			{view && (
				<>
					<AdminLayer labels={labels} />
					{figures && <FiguresLayer />}
					<AdminBar />
					<AdminTimelineEvents />
					<AdminJpDates />
					<EditorCard key={serial} />
				</>
			)}
		</>
	)
}

export default AdminChrome
