/**
 * Today's "Starts soon" (notes/admin-mode-plan.md, Design 9): the banner
 * windows, Champions Meetings and League of Heroes starting on Global in the
 * next 14 days, each saying whether its date is confirmed or estimated, from
 * the calculator's own catalogue (the Timeline's dates). Each opens its
 * record; the schedule board shows them on the calendar.
 */

import { useState } from "react"
import { Link } from "react-router-dom"
import { useCalculatorDataSafe } from "../../../services/CalculatorContext"
import { useSiteAdminSchema } from "../../../services/siteAdminQueries"
import { isBannerTimeline } from "../../../types/calculator"
import { formatDate } from "../../../utils/dateFormat"
import PredictedBadge from "../../PredictedBadge"

const SOON_DAYS = 14
const DAY = 24 * 60 * 60 * 1000

export const StartsSoon = () => {
	const calculator = useCalculatorDataSafe()
	const schema = useSiteAdminSchema()
	// Read once, when Today opens: render stays pure.
	const [now] = useState(() => Date.now())
	if (!calculator || calculator.isLoading) return null
	const soon = calculator.organizedTimelineData
		.filter((event) => {
			const start = Date.parse(event.start_date)
			return start >= now && start <= now + SOON_DAYS * DAY
		})
		.sort((a, b) => Date.parse(a.start_date) - Date.parse(b.start_date))
	const sectionOf = (resource: string) => schema.data?.resources.find((item) => item.name === resource)?.section
	return (
		<section className="flex flex-col gap-2" aria-labelledby="starts-soon">
			<div className="flex items-center gap-2">
				<h2 id="starts-soon" className="mr-auto text-lg font-semibold text-gray-100">Starts soon</h2>
				{sectionOf("bannertimeline") && (
					<Link to={`/app/admin/${sectionOf("bannertimeline")}/schedule`} className="text-xs text-gray-400 hover:text-gray-100">
						Schedule board
					</Link>
				)}
			</div>
			{soon.length === 0 ? (
				<p className="text-sm text-gray-500">Nothing starts in the next {SOON_DAYS} days</p>
			) : (
				<ul className="flex flex-col gap-1 text-sm">
					{soon.map((event) => {
						const resource = isBannerTimeline(event) ? "bannertimeline" : event.event_type === "champions_meeting" ? "championsmeeting" : "leagueofheroes"
						const section = sectionOf(resource)
						return (
							<li key={`${resource}-${event.id}`} className="flex flex-wrap items-center gap-2">
								<span className="w-20 text-gray-400">{formatDate(event.start_date)}</span>
								{section ? (
									<Link to={`/app/admin/${section}/${resource}/${event.id}`} className="text-gray-100 hover:text-admin hover:underline">
										{event.name}
									</Link>
								) : (
									<span className="text-gray-100">{event.name}</span>
								)}
								{event.is_predicted && <PredictedBadge />}
							</li>
						)
					})}
				</ul>
			)}
		</section>
	)
}
