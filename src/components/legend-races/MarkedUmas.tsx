import { Fragment } from "react"
import { Link } from "react-router-dom"
import { useEncyclopediaHrefs } from "../../hooks/useEncyclopediaHrefs"
import { arrivalCountdown, legendRacesReleaseHref } from "../../utils/dailyLegendRaces"
import { formatDate } from "../../utils/dateFormat"
import { hoverCardProps } from "../../utils/hoverCards"
import type { DailyLegendRaceRelease } from "../../types"
import { FramedUma } from "../FramedUma"

/**
 * The umas the reader marked, a line per batch, at the top of the Legend Races
 * tab: most batches below start folded, so the marked tiles alone would hide
 * most of them. Draws nothing until something is marked.
 *
 * `releases` are in the order to list them: the ones already out first, since
 * those can be farmed today.
 */
export const MarkedUmas = ({ releases, marked, oshiIds, now }: {
	releases: DailyLegendRaceRelease[]
	marked: ReadonlySet<number>
	oshiIds: ReadonlySet<number>
	now: Date
}) => {
	const lines = releases
		.map((release) => ({ release, umas: release.umas.filter((uma) => marked.has(uma.id)) }))
		.filter((line) => line.umas.length > 0)
	const hrefs = useEncyclopediaHrefs()
	if (lines.length === 0) return null

	return (
		<section aria-labelledby="legend-races-marked" className="rounded-lg border border-gray-700 bg-gray-800 px-4 py-3">
			<h2 id="legend-races-marked" className="text-sm font-semibold text-gray-100">
				Marked
			</h2>
			<ul className="mt-2 space-y-3 text-sm text-gray-300">
				{lines.map(({ release, umas }) => {
					const start = release.start_date === null ? null : new Date(release.start_date)
					return (
						<li key={release.id} className="flex flex-col gap-1.5 sm:flex-row sm:items-center sm:gap-4">
							<span className="sm:w-88 sm:shrink-0">
								<Link to={legendRacesReleaseHref(release.id)} className="text-brand transition hover:text-brand/75">
									{release.name}
								</Link>
								{start === null
									? ": no date yet"
									: start.getTime() <= now.getTime()
										? ": in the daily races now"
										: `: ${formatDate(release.start_date)}, ${arrivalCountdown(start, now)}`}
							</span>
							<span className="flex flex-wrap gap-2">
								{umas.map((uma) => {
									const href = hrefs.uma(uma.id)
									const card = hoverCardProps("uma", uma.id)
									const face = (
										<FramedUma
											src={uma.portrait ?? uma.image}
											layers={uma.portrait_layers}
											oshi={oshiIds.has(uma.id)}
											alt={uma.name}
											title={uma.name}
											className="w-11"
											hover={href ? undefined : card}
										/>
									)
									return href ? (
										<Link key={uma.id} to={href} {...card} className="rounded-lg outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand">
											{face}
										</Link>
									) : (
										<Fragment key={uma.id}>{face}</Fragment>
									)
								})}
							</span>
						</li>
					)
				})}
			</ul>
		</section>
	)
}
