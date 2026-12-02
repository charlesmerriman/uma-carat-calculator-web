/**
 * Today's "Up next" (notes/admin-overhaul-plan.md): the banner windows,
 * Champions Meetings and League of Heroes running on Global now or starting
 * in the next 14 days, soonest first, as cards with their art. Each says
 * whether its dates are confirmed or estimated, and a banner window answers
 * "is it ready": does it have a picture, and how many of its featured umas
 * and cards have a purpose line. From the calculator's own catalogue (the
 * Timeline's dates), so it costs no request. Each card opens its record.
 */

import { useState } from "react"
import { Link } from "react-router-dom"
import { CircleCheck, ImageOff, TriangleAlert } from "lucide-react"
import { useCalculatorDataSafe } from "../../../services/CalculatorContext"
import { useSiteAdminSchema } from "../../../services/siteAdminQueries"
import { isBannerTimeline, type TimelineEvent } from "../../../types/calculator"
import { formatDate } from "../../../utils/dateFormat"
import { ADMIN_CARD, adminChip } from "../form/adminStyles"

const SOON_DAYS = 14
const DAY = 24 * 60 * 60 * 1000

/** One line of "is it ready": a tick or a warning, what it is about, the answer. */
const Ready = ({ ok, label, value }: { ok: boolean; label: string; value: string }) => (
	<>
		{ok
			? <CircleCheck aria-hidden="true" style={{ color: "var(--admin-ok)" }} />
			: <TriangleAlert aria-hidden="true" style={{ color: "var(--admin-warn)" }} />}
		<dt className="text-(--admin-ink-2)">{label}</dt>
		<dd>{value}</dd>
	</>
)

/** How many of a banner window's featured umas and cards have a purpose line: [with, of]. */
function purposeLines(event: TimelineEvent): [number, number] | null {
	if (!isBannerTimeline(event)) return null
	const featured = [
		...event.banner_umas.flatMap((banner) => banner.umas),
		...event.banner_supports.flatMap((banner) => banner.support_cards),
	]
	return [featured.filter((item) => Boolean(item.purpose)).length, featured.length]
}

export const StartsSoon = () => {
	const calculator = useCalculatorDataSafe()
	const schema = useSiteAdminSchema()
	// Read once, when Today opens: render stays pure.
	const [now] = useState(() => Date.now())
	if (!calculator || calculator.isLoading) return null
	const soon = calculator.organizedTimelineData
		.filter((event) => Date.parse(event.end_date) >= now && Date.parse(event.start_date) <= now + SOON_DAYS * DAY)
		.sort((a, b) => Date.parse(a.start_date) - Date.parse(b.start_date))
	const sectionOf = (resource: string) => schema.data?.resources.find((item) => item.name === resource)?.section
	return (
		<section className="flex flex-col gap-3" aria-labelledby="up-next">
			<h2 id="up-next" className="font-display text-xl font-semibold">Up next</h2>
			{soon.length === 0 ? (
				<p className="text-sm text-(--admin-ink-2)">Nothing is running or starts in the next {SOON_DAYS} days</p>
			) : (
				<ul className="admin-upnext">
					{soon.map((event) => {
						const resource = isBannerTimeline(event) ? "bannertimeline" : event.event_type === "champions_meeting" ? "championsmeeting" : "leagueofheroes"
						const section = sectionOf(resource)
						const start = Date.parse(event.start_date)
						const days = Math.ceil((start - now) / DAY)
						const purposes = purposeLines(event)
						return (
							<li key={`${resource}-${event.id}`} className={`${ADMIN_CARD} admin-upnext__card`}>
								{event.image
									? <img src={event.image} alt="" loading="lazy" className="admin-upnext__art" />
									: <div className="admin-upnext__art grid place-items-center text-(--admin-ink-3)"><ImageOff className="h-5 w-5" aria-hidden="true" /></div>}
								<div className="flex flex-col gap-2 px-3 pt-2.5 pb-3">
									<div className="flex flex-wrap items-center gap-2 text-xs">
										<span className={adminChip(start <= now ? "accent" : undefined)}>
											{start <= now ? "Running now" : days <= 1 ? "Tomorrow" : `In ${days} days`}
										</span>
										<time dateTime={event.start_date} className="font-semibold text-(--admin-ink-2) tabular-nums">{formatDate(event.start_date)}</time>
									</div>
									{section ? (
										<Link to={`/app/admin/${section}/${resource}/${event.id}`} className="truncate font-semibold hover:text-(--color-admin) hover:underline" title={event.name}>
											{event.name}
										</Link>
									) : (
										<span className="truncate font-semibold">{event.name}</span>
									)}
									<dl className="admin-ready">
										<Ready ok={!event.is_predicted} label="Dates" value={event.is_predicted ? "Estimated" : "Confirmed"} />
										<Ready ok={Boolean(event.image)} label="Picture" value={event.image ? "Set" : "Missing"} />
										{purposes && purposes[1] > 0 && (
											<Ready ok={purposes[0] === purposes[1]} label="Purpose lines" value={`${purposes[0]} of ${purposes[1]}`} />
										)}
									</dl>
								</div>
							</li>
						)
					})}
				</ul>
			)}
		</section>
	)
}
