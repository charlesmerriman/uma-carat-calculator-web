/**
 * The admin window's tools on every Encyclopedia page, list or detail (the
 * owner's rule, named: "Each individual page inside encyclopedia, with ease of
 * adding/removing umas/supports/skills, or editing individual ones"). Adding
 * opens the add form in the editor card; after the save the new record's own
 * page opens. Changing and removing are a click on the uma, the card or the
 * skill, wherever it is drawn. Registered only while Admin view is on
 * (useAdminTools); renders nothing.
 */

import { openAdminEditor } from "../admin/adminSelection"
import { useAdminTools, type AdminTool } from "../admin/adminTools"

const TOOLS: readonly AdminTool[] = [
	{ id: "add-uma", label: "Add an uma", adds: "uma", run: () => openAdminEditor("uma") },
	{ id: "add-card", label: "Add a support card", adds: "supportcard", run: () => openAdminEditor("supportcard") },
	{ id: "add-skill", label: "Add a skill", adds: "skill", run: () => openAdminEditor("skill") },
]

export const EncyclopediaAdminTools = () => {
	useAdminTools("encyclopedia", TOOLS)
	return null
}
