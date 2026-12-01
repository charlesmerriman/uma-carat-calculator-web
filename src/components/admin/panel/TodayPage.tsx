/**
 * Today: the panel's first page. Quick ways to add the records the team adds
 * most, what needs attention (AttentionList), the latest changes, and the
 * Discord bot's next posts (BotPreview), and what starts soon (StartsSoon,
 * with Confirmed or Estimated, PR 11).
 */

import { Link } from "react-router-dom"
import { Plus } from "lucide-react"
import { useChanges, useSiteAdminSchema } from "../../../services/siteAdminQueries"
import { OguriSpinner } from "../../OguriSpinner"
import { ADMIN_BUTTON } from "../form/adminStyles"
import { AttentionList } from "./AttentionList"
import { BotPreview } from "./BotPreview"
import { ChangeList } from "./ChangeList"
import { StartsSoon } from "./StartsSoon"

/** The adds the team makes most, in the order they come up. */
const QUICK_ADDS = ["bannertimeline", "championsmeeting", "leagueofheroes", "uma", "supportcard", "skill", "gameevent"]

export const TodayPage = () => {
	const schema = useSiteAdminSchema()
	const changes = useChanges("")
	const adds = (schema.data?.resources ?? []).filter(
		(resource) => QUICK_ADDS.includes(resource.name) && resource.can.add && resource.section,
	)
	adds.sort((a, b) => QUICK_ADDS.indexOf(a.name) - QUICK_ADDS.indexOf(b.name))
	return (
		<div className="flex flex-col gap-6">
			{adds.length > 0 && (
				<section className="flex flex-wrap gap-2" aria-label="Add">
					{adds.map((resource) => (
						<Link key={resource.name} to={`/app/admin/${resource.section}/${resource.name}/new`} className={ADMIN_BUTTON}>
							<Plus className="h-4 w-4" aria-hidden="true" />
							{resource.label.charAt(0).toUpperCase() + resource.label.slice(1)}
						</Link>
					))}
				</section>
			)}
			<StartsSoon />
			<AttentionList />
			<section className="flex flex-col gap-2">
				<h2 className="text-lg font-semibold text-gray-100">Latest changes</h2>
				{changes.isPending ? (
					<OguriSpinner />
				) : changes.isError ? (
					<p role="alert" className="text-sm text-red-300">{changes.error.message}</p>
				) : changes.data.results.length === 0 ? (
					<p className="text-sm text-gray-500">No changes yet</p>
				) : (
					<ChangeList changes={changes.data.results.slice(0, 10)} />
				)}
			</section>
			<BotPreview />
		</div>
	)
}
