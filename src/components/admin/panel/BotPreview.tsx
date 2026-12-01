/**
 * Today's "The Discord bot": its posts for the next 14 days, from the same
 * function the bot's own route serves (notes/admin-mode-plan.md, PR 10,
 * round 2's v). A predicted date says so, as the bot's post will; a post
 * already claimed will not be sent again.
 */

import { useBotPreview } from "../../../services/siteAdminQueries"
import { formatDate, formatTime } from "../../../utils/dateFormat"
import { OguriSpinner } from "../../OguriSpinner"
import { botPostWords } from "../botWords"

export const BotPreview = () => {
	const preview = useBotPreview()
	return (
		<section className="flex flex-col gap-2" aria-labelledby="bot-preview">
			<h2 id="bot-preview" className="text-lg font-semibold text-gray-100">The Discord bot, next 14 days</h2>
			{preview.isPending ? (
				<OguriSpinner />
			) : preview.isError ? (
				<p role="alert" className="text-sm text-red-300">{preview.error.message}</p>
			) : preview.data.moments.length === 0 ? (
				<p className="text-sm text-gray-500">No posts due</p>
			) : (
				<ul className="flex flex-col gap-1 text-sm">
					{preview.data.moments.map((moment) => (
						<li key={moment.key} className="flex flex-wrap gap-x-2">
							<span className="text-gray-400">{formatDate(moment.at)} {formatTime(moment.at)}</span>
							<span className="text-gray-100">{botPostWords(moment.milestone, moment.name)}</span>
							{moment.predicted && <span className="text-gray-400">(predicted)</span>}
							{moment.claimed && <span className="text-gray-400">already posted</span>}
						</li>
					))}
				</ul>
			)}
		</section>
	)
}
