import { plannedBannerTimeline } from "../../../utils/bannerHelpers"
import { formatDate } from "../../../utils/dateFormat"
import type { PlanOdds } from "../../../utils/planLuck"
import type { RowPlay } from "../../../utils/planRun"
import { RunArt } from "./RunArt"
import { faceOf, isUmaRow, type RunExtremes } from "./planRunView"

const WIDTH = 640
const HEIGHT = 160
/** Room above and below for the line's own thickness and the dot. */
const PAD = 16
const FACE = 36

/**
 * The run from the first banner to the last: pulls ahead of the average or
 * behind it after each one, over the band eight runs in ten stay in, with the
 * best and the worst banner's face where they happened.
 *
 * The scale is the whole run's from the start, so the line grows without the
 * picture moving under it. Stretched to its box, hence the non-scaling strokes.
 */
export function RunLine({ plays, odds, extremes, shown = plays.length }: {
	plays: RowPlay[]
	odds: PlanOdds
	extremes: RunExtremes
	/** Rows played so far. */
	shown?: number
}) {
	const line = [0]
	for (const { score } of plays) line.push(line[line.length - 1] + score)
	const lows = [0, ...odds.band.map(({ low }) => low)]
	const highs = [0, ...odds.band.map(({ high }) => high)]
	const top = Math.max(...highs, ...line)
	const bottom = Math.min(...lows, ...line)
	const span = Math.max(top - bottom, 1)

	const x = (step: number) => (step / plays.length) * WIDTH
	const y = (score: number) => PAD + ((top - score) / span) * (HEIGHT - PAD * 2)
	const points = (scores: number[]) => scores.map((score, step) => `${x(step).toFixed(1)} ${y(score).toFixed(1)}`)
	const band = `M${points(highs).join("L")}L${points(lows).reverse().join("L")}Z`
	const now = line[shown]

	const face = (index: number | null, above: boolean) => {
		if (index === null || index >= shown) return null
		const play = plays[index]
		const card = faceOf(play)
		if (!card) return null
		const middle = y((line[index] + line[index + 1]) / 2)
		const top = above ? middle - FACE - 14 : middle + 12
		return (
			<span
				key={index}
				className="absolute -translate-x-1/2"
				style={{
					left: `clamp(${FACE / 2}px, ${((index + 0.5) / plays.length) * 100}%, calc(100% - ${FACE / 2}px))`,
					top: Math.min(HEIGHT - FACE, Math.max(0, top)),
					width: isUmaRow(play.row) ? FACE : FACE * 0.75,
				}}
			>
				<RunArt row={play.row} id={card.id} />
			</span>
		)
	}
	const startOf = (play: RowPlay | undefined) => play && plannedBannerTimeline(play.row.banner)?.start_date
	const from = startOf(plays[0])
	const to = startOf(plays.at(-1))

	return (
		<div className="text-xs">
			<div className="relative" style={{ height: HEIGHT }}>
				<svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} preserveAspectRatio="none" className="absolute inset-0 h-full w-full" aria-hidden="true">
					<path d={band} className="fill-brand/16" />
					<path d={`M0 ${y(0)}H${WIDTH}`} strokeWidth="1" strokeDasharray="4 4" vectorEffect="non-scaling-stroke" className="stroke-gray-400" />
					<path
						d={`M${points(line.slice(0, shown + 1)).join("L")}`}
						fill="none" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke"
						className="stroke-brand"
					/>
				</svg>
				{face(extremes.best, true)}
				{face(extremes.worst, false)}
				<span
					className="absolute h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-brand"
					style={{ left: `${(shown / plays.length) * 100}%`, top: y(now) }}
				/>
			</div>
			<div className="mt-1 flex items-baseline justify-between gap-2 tabular-nums text-gray-300">
				<span>{from && formatDate(from)}</span>
				<span className="text-center text-sm font-semibold text-gray-100">
					{now === 0 ? "On the average" : `${Math.abs(now).toLocaleString()} pulls ${now > 0 ? "ahead of" : "behind"} average`}
				</span>
				<span>{to && formatDate(to)}</span>
			</div>
		</div>
	)
}
