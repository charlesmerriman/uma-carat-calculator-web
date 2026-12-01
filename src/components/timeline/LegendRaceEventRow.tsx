import { Link } from "react-router-dom"
import { ArrowUpRight, Trophy } from "lucide-react"
import PredictedBadge from "../PredictedBadge"
import { FramedUma } from "../FramedUma"
import { useAdminTarget } from "../../hooks/useAdminTarget"
import { useAdminTimelineEvents } from "../../services/adminTimelineEvents"
import { AdminEventControls } from "./StoryEventStrip"
import { formatDate } from "../../utils/dateFormat"
import { legendRacesEventHref } from "../../utils/dailyLegendRaces"
import type { LegendRaceEvent } from "../../types"

/**
 * A limited-time Legend Race event as ONE row beneath the banner running when
 * it starts, all its races together, so an event is never split across
 * banners (the owner, 2026-12-01; Daptrius, 2026-11-30). The full card, with
 * rewards, is on the Legend Races page, and the row links to that card.
 */
export function LegendRaceEventRow({ event }: { event: LegendRaceEvent }) {
	const adminTarget = useAdminTarget("storyevent", event.id)
	// Admin view only: null for a player, so the row is unchanged for them.
	const admin = useAdminTimelineEvents()
	const name = event.name || "Legend Race event"
	return (
		<section
			{...adminTarget}
			aria-label={`Legend Race event: ${name}`}
			className="flex flex-col gap-3 p-3 sm:px-4 md:flex-row md:items-center md:gap-5"
		>
			<div className="min-w-0 md:w-64 md:shrink-0">
				<div className="flex flex-wrap items-center gap-2">
					<span data-size="xs" className="tl-pill gap-1.5 border-legend-race/50 font-semibold uppercase tracking-wide text-legend-race">
						<Trophy aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
						Legend Race
					</span>
					{event.is_predicted && <PredictedBadge />}
					{admin && <AdminEventControls admin={admin} id={event.id} shown={event.on_timeline !== false} />}
				</div>
				<h4 className="mt-1 text-lg leading-snug font-semibold text-balance text-gray-100">{name}</h4>
				<Link
					to={legendRacesEventHref(event.id)}
					className="mt-0.5 inline-flex items-center gap-1 text-sm text-brand transition hover:text-brand/75"
				>
					On the Legend Races page
					<ArrowUpRight className="h-3.5 w-3.5" />
				</Link>
			</div>
			<ol className="flex min-w-0 flex-1 flex-wrap gap-3">
				{event.races.map((race, index) => (
					<li key={race.id} className="flex min-w-0 items-center gap-2.5">
						{race.image ? (
							<img src={race.image} alt="" loading="lazy" decoding="async" className="h-14 w-auto shrink-0 object-contain" />
						) : (
							<FramedUma src={race.portrait} layers={race.portrait_layers} className="w-12 shrink-0" />
						)}
						<div className="min-w-0">
							<div className="text-sm font-semibold text-gray-100">{race.name}</div>
							<div className="text-xs text-gray-400">
								Race {index + 1}
								{race.start_date ? `: ${formatDate(race.start_date)}` : ""}
							</div>
						</div>
					</li>
				))}
			</ol>
		</section>
	)
}
