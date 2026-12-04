/**
 * How a Lab tool opens a record: the editor at the side in Admin view, the
 * record's page in the panel otherwise. One hook, so every tool does the same.
 */

import { useNavigate } from "react-router-dom"
import { useAdminView } from "../../../../services/adminModeStore"
import { useSiteAdminSchema } from "../../../../services/siteAdminQueries"
import { openAdminEditor } from "../../adminSelection"
import { recordPanelPath } from "../../panelPages"

export function useOpenRecord(): (resource: string, id: number) => void {
	const navigate = useNavigate()
	const adminView = useAdminView()
	const schema = useSiteAdminSchema()
	return (resource, id) => {
		if (adminView) return openAdminEditor(resource, String(id))
		const section = schema.data?.resources.find((item) => item.name === resource)?.section ?? "content"
		navigate(recordPanelPath(section, resource, id))
	}
}
