import { Link } from "react-router-dom"
import { Sparkles } from "lucide-react"
import { FramedUma } from "../FramedUma"
import { useEncyclopediaHrefs } from "../../hooks/useEncyclopediaHrefs"
import { hoverCardProps } from "../../utils/hoverCards"
import { splitOutfit } from "../../utils/umaName"
import { formatDate } from "../../utils/dateFormat"
import { arrivalCountdown, type RaceBatch } from "../../utils/dailyLegendRaces"
import type { MarkedLine } from "../../hooks/useStarPieces"
import type { DailyLegendRaceUma } from "../../types"

/** What the page, the Marked chart and the shared picture all draw. */

const FOCUS = "rounded outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"

/** Her face. Never drawn past 52px here, so the small copy of her art when she has one. */
export const Face = ({ uma, oshiIds, className, hover }: {
	uma: DailyLegendRaceUma
	oshiIds: ReadonlySet<number>
	className: string
	hover?: Record<string, string>
}) => (
	<FramedUma src={uma.portrait ?? uma.image} layers={uma.portrait_layers_small ?? uma.portrait_layers} oshi={oshiIds.has(uma.id)} className={className} hover={hover} />
)

/**
 * Her name, with an alternate outfit on a line of its own: the outfit is all
 * that tells two versions of one uma apart, and it ends the name, so one clamp
 * over both cut off exactly that part.
 *
 * It leads to her Encyclopedia page, and a mouse click on it opens her card;
 * an uma with no page yet has the card alone. `plain` is the shared picture's.
 */
export function UmaName({ uma, oshi, look, plain = false }: { uma: DailyLegendRaceUma; oshi: boolean; look: "tile" | "chart" | "card"; plain?: boolean }) {
	const { base, outfit } = splitOutfit(uma.name)
	const href = useEncyclopediaHrefs().uma(uma.id)
	const card = plain ? {} : hoverCardProps("uma", uma.id)
	const size = { tile: "line-clamp-2 text-[0.6875rem] [overflow-wrap:anywhere]", chart: "block truncate text-xs", card: "line-clamp-2 text-[0.8125rem]" }[look]
	const small = look === "tile" ? "line-clamp-2" : "block truncate"
	const words = (
		<>
			<span className={`${size} leading-[1.2] font-semibold text-gray-100 group-hover:text-brand`}>{base}</span>
			{outfit && <span className={`${small} text-[0.6875rem] leading-[1.15] text-gray-400`}>{outfit}</span>}
			{oshi && <span className="sr-only"> (your favorite)</span>}
		</>
	)
	const box = `block w-full min-w-0 ${look === "tile" ? "text-center" : ""}`
	const title = look === "tile" ? undefined : uma.name
	return href && !plain
		? <Link to={href} title={title} {...card} className={`group ${box} ${FOCUS}`}>{words}</Link>
		: <span title={title} {...card} className={box}>{words}</span>
}

/** When a batch joins, and how far off that is. */
export const BatchDate = ({ batch, now }: { batch: RaceBatch; now: Date }) => (
	<span className="flex min-w-0 flex-wrap items-center gap-x-1.5 text-xs leading-4 text-gray-300">
		{batch.start === null ? (
			<span title="The date isn't known yet, and who is in the batch could change.">No date yet, tentative</span>
		) : (
			<>
				<span className="inline-flex items-center gap-1 whitespace-nowrap">
					{batch.release.is_predicted && <Sparkles className="h-3 w-3 text-brand" role="img" aria-label="Estimated" />}
					{formatDate(batch.release.start_date)}
				</span>
				<span className={`whitespace-nowrap ${batch.state === "out" ? "font-semibold text-brand" : "text-gray-400"}`}>
					{batch.state === "out" ? "Out now" : arrivalCountdown(batch.start, now)}
				</span>
			</>
		)}
	</span>
)

/** The key to the sparkle beside a date. */
export const EstimatedKey = ({ className }: { className: string }) => (
	<span className={`inline-flex items-center text-gray-300 ${className}`}><Sparkles className="size-[1em] text-brand" aria-hidden="true" />Estimated date</span>
)

/** The day she has her pieces. With no count to work one out from, when her race is out. */
export const Ready = ({ line: { batch, estimate: { done } }, now }: { line: MarkedLine; now: Date }) => {
	if (done === null) {
		return <span className="text-gray-300">{batch.state === "out" ? "Out now" : batch.start ? `Joins ${formatDate(batch.release.start_date)}` : "No date yet"}</span>
	}
	if (done <= now) return <b className="text-brand">Ready</b>
	return <span className="text-gray-300">Ready <b className="text-gray-50 tabular-nums">{formatDate(done.toISOString())}</b></span>
}
