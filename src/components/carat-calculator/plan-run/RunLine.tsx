import { useLayoutEffect, useRef } from "react"
import { plannedBannerTimeline } from "../../../utils/bannerHelpers"
import { formatDate } from "../../../utils/dateFormat"
import type { PlanOdds } from "../../../utils/planLuck"
import type { RowPlay } from "../../../utils/planRun"
import { RunArt } from "./RunArt"
import { MOST_PAST, faceOf, isUmaRow, runTotals, type RunExtremes } from "./planRunView"

const WIDTH = 640
/** `pad` is the room above and below for the line's own thickness and the dot. */
const IN_WINDOW = { height: 160, pad: 16, face: 36, stroke: 2.5, dot: "h-2.5 w-2.5", text: "text-xs", score: "text-sm" }
const IN_PICTURE: typeof IN_WINDOW = { height: 230, pad: 22, face: 58, stroke: 4, dot: "h-4 w-4", text: "text-[16px]", score: "text-[20px]" }

const NO_PAST: number[][] = []

/**
 * The run from the first banner to the last: pulls ahead of the average or
 * behind it after each one, over the band eight runs in ten stay in, with the
 * best and the worst banner's face where they happened.
 *
 * The scale is the whole run's from the start, so the line grows without the
 * picture moving under it. Stretched to its box, hence the non-scaling strokes.
 *
 * Gliding, the new stretch is uncovered from left to right while the dot crosses it
 * at the same pace, so the dot is always on the line's end. The dot's moves are
 * its box's, which is the whole chart's: a transform in percent of that is a
 * place on the chart, and nothing is laid out again.
 *
 * The runs before it (`past`) stay where they ended, thin and grey, so the scale
 * holds them too. When a new run needs another scale, the chart glides from the old
 * one to it (motion/planner/runLines.ts).
 */
export function RunLine({ plays, odds, extremes, shown = plays.length, past = NO_PAST, big = false, glide, lines: linesMotion = null }: {
	plays: RowPlay[]
	odds: PlanOdds
	extremes: RunExtremes
	/** Rows played so far. */
	shown?: number
	/** The runs before this one, oldest first, each by its totals (`runTotals`). Another run is another `key`. */
	past?: number[][]
	/** Drawn for the share picture. */
	big?: boolean
	/** How long the line takes to reach the next banner, in ms. Without it, it is there at once. */
	glide?: number
	/** What lets the run before this one settle among the past ones (motion/planner/runLines.ts). */
	lines?: { settle: (chart: HTMLElement, glide: { shift: number; grow: number }) => () => void } | null
}) {
	const { height, pad, face: faceSize, stroke, dot, text, score: scoreText } = big ? IN_PICTURE : IN_WINDOW
	const line = runTotals(plays)
	const lows = [0, ...odds.band.map(({ low }) => low)]
	const highs = [0, ...odds.band.map(({ high }) => high)]
	const settled = past.slice(-MOST_PAST)
	/** The scale that holds the band and these runs. */
	const scaleOf = (runs: number[][]) => {
		const top = Math.max(...highs, ...runs.flat())
		const bottom = Math.min(...lows, ...runs.flat())
		return { top, perPull: (height - pad * 2) / Math.max(top - bottom, 1) }
	}
	const { top, perPull } = scaleOf([...settled, line])

	const x = (step: number) => (step / plays.length) * WIDTH
	const y = (score: number) => pad + (top - score) * perPull
	const points = (scores: number[]) => scores.map((score, step) => `${x(step).toFixed(1)} ${y(score).toFixed(1)}`)
	const band = `M${points(highs).join("L")}L${points(lows).reverse().join("L")}Z`
	const now = line[shown]
	/** How far along the chart the run is, in percent. */
	const done = (shown / plays.length) * 100

	const face = (index: number | null, above: boolean) => {
		if (index === null || index >= shown) return null
		const play = plays[index]
		const card = faceOf(play)
		if (!card) return null
		const middle = y((line[index] + line[index + 1]) / 2)
		const top = above ? middle - faceSize - 14 : middle + 12
		return (
			<span
				key={index}
				className={`absolute -translate-x-1/2 ${glide === undefined ? "" : "sim-pop"}`}
				style={{
					left: `clamp(${faceSize / 2}px, ${((index + 0.5) / plays.length) * 100}%, calc(100% - ${faceSize / 2}px))`,
					top: Math.min(height - faceSize, Math.max(0, top)),
					width: isUmaRow(play.row) ? faceSize : faceSize * 0.75,
				}}
			>
				<RunArt row={play.row} id={card.id} />
			</span>
		)
	}
	const startOf = (play: RowPlay | undefined) => play && plannedBannerTimeline(play.row.banner)?.start_date
	const from = startOf(plays[0])
	const to = startOf(plays.at(-1))

	const chart = useRef<HTMLDivElement>(null)
	// The scale this chart was on a moment ago: of the runs before this one. One scale to another is a shift and a stretch.
	const was = scaleOf(past)
	const grow = was.perPull / perPull
	const shift = pad + (was.top - top) * was.perPull - pad * grow
	const isNext = past.length > 0
	useLayoutEffect(() => {
		if (isNext && linesMotion && chart.current) return linesMotion.settle(chart.current, { shift, grow })
	}, [isNext, linesMotion, shift, grow])

	return (
		<div className={text}>
			<div ref={chart} className="relative" style={{ height }}>
				<span className="absolute inset-x-0 border-t border-dashed border-gray-400" style={{ top: y(0) }} />
				{/* The colour is the svg's own: the share picture's drawer copies the
				    paths without their classes, and they came out solid black. */}
				<svg viewBox={`0 0 ${WIDTH} ${height}`} preserveAspectRatio="none" className="absolute inset-0 h-full w-full text-brand" aria-hidden="true">
					<path d={band} fill="currentColor" fillOpacity="0.16" />
				</svg>
				{settled.length > 0 && (
					<svg
						data-run-past viewBox={`0 0 ${WIDTH} ${height}`} preserveAspectRatio="none" aria-hidden="true"
						// Half of each run's dot is past the chart's end.
						className="absolute inset-0 h-full w-full overflow-visible text-gray-400"
						fill="none" stroke="currentColor" strokeWidth="1.25" strokeLinejoin="round" strokeLinecap="round"
					>
						{settled.map((totals, index) => (
							<g key={index}>
								<path d={`M${points(totals).join("L")}`} vectorEffect="non-scaling-stroke" />
								{/* No length and a round end: a dot, which stays round in a stretched drawing. */}
								<path d={`M${points(totals).at(-1)}h0`} strokeWidth="6" vectorEffect="non-scaling-stroke" />
							</g>
						))}
					</svg>
				)}
				<svg
					viewBox={`0 0 ${WIDTH} ${height}`} preserveAspectRatio="none" className="absolute inset-0 h-full w-full text-brand" aria-hidden="true"
					// Past its top, bottom and left: the line's own thickness is not to be cut.
					style={glide === undefined ? undefined : { clipPath: `inset(-10px ${100 - done}% -10px -10px)`, transition: `clip-path ${glide}ms linear` }}
				>
					<path
						d={`M${points(line.slice(0, shown + 1)).join("L")}`}
						fill="none" stroke="currentColor" strokeWidth={stroke} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke"
					/>
				</svg>
				{face(extremes.best, true)}
				{face(extremes.worst, false)}
				<span
					className="absolute inset-0"
					style={{ transform: `translate(${done}%, ${y(now).toFixed(1)}px)`, transition: glide === undefined ? undefined : `transform ${glide}ms linear` }}
				>
					<span className={`absolute top-0 left-0 -translate-x-1/2 -translate-y-1/2 rounded-full bg-brand ${dot}`} />
				</span>
			</div>
			<div className="mt-1 flex items-baseline justify-between gap-2 tabular-nums text-gray-300">
				<span>{from && formatDate(from)}</span>
				<span className={`text-center font-semibold text-gray-100 ${scoreText}`}>
					{now === 0 ? "On the average" : `${Math.abs(now).toLocaleString()} pulls ${now > 0 ? "ahead of" : "behind"} average`}
				</span>
				{/* Said once when every banner starts on one day; its place is kept, so the middle stays put. */}
				<span className={to === from ? "invisible" : ""}>{to && formatDate(to)}</span>
			</div>
		</div>
	)
}
