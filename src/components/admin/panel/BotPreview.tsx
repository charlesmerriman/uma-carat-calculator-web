/**
 * Today's "The Discord bot": its posts for the next 14 days, from the same
 * function the bot's own route serves (notes/admin-mode-plan.md, PR 10,
 * round 2's v). A predicted date says so, as the bot's post will; a post
 * already claimed will not be sent again.
 */

import { Bot } from "lucide-react"
import { OguriLoading } from "../../OguriLoading"
import { useBotPreview } from "../../../services/siteAdminQueries"
import { formatDate, formatTime } from "../../../utils/dateFormat"
import { botPostWords } from "../botWords"
import { ADMIN_CARD, adminChip } from "../form/adminStyles"

export const BotPreview = () => {
	const preview = useBotPreview()
	return (
		<section className={`${ADMIN_CARD} flex flex-col`} aria-labelledby="bot-preview">
			<h2 id="bot-preview" className="font-display px-3 py-2.5 text-lg font-semibold">The Discord Bot, Next 14 Days</h2>
			{preview.isPending ? (
				<OguriLoading in="panel">Loading the next posts</OguriLoading>
			) : preview.isError ? (
				<p role="alert" className="admin-error px-3 pb-3 text-sm">{preview.error.message}</p>
			) : preview.data.moments.length === 0 ? (
				<p className="px-3 pb-3 text-sm text-(--admin-ink-2)">No posts due</p>
			) : (
				<ul>
					{preview.data.moments.map((moment) => (
						<li key={moment.key} className="admin-change">
							<span className="admin-avatar" aria-hidden="true"><Bot className="h-3.5 w-3.5" /></span>
							<div className="flex min-w-0 flex-col gap-0.5 text-sm">
								<span className="font-semibold">{botPostWords(moment.milestone, moment.name)}</span>
								<span className="text-xs text-(--admin-ink-2)">{formatDate(moment.at)} {formatTime(moment.at)}</span>
							</div>
							<div className="flex flex-col items-end gap-1">
								{moment.predicted && <span className={adminChip("warn")}>(predicted)</span>}
								{moment.claimed && <span className={adminChip()}>already posted</span>}
							</div>
						</li>
					))}
				</ul>
			)}
		</section>
	)
}
