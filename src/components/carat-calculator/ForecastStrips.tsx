import type React from "react"
import { useState } from "react"
import { Line, LineChart, ReferenceDot, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis, CartesianGrid } from "recharts"
import type { ForecastEvent } from "../../utils/forecastEvents"
import { AXIS_TICK, PLOT_MARGIN, Y_AXIS_WIDTH, niceTicks, zoomedFloor, type dateAxis } from "./forecastAxis"
import ForecastEventMarks from "./ForecastEventMarks"

/**
 * THE SMALL CHARTS under the forecast's plot, one per balance: uma and support
 * tickets (the Tickets layer of the Carats view) and SR crystals (the Shards view).
 * The Hint Books view is four of them with no plot over them (`alone`), so there
 * they carry what the plot would: the months, the events and the readout's date.
 *
 * A chart each and never a second scale on the plot (owner, 2026-10-19), and
 * never two balances on one: every reward ahead pays the same number of both
 * tickets, so the lines would lie on top of each other until one is spent.
 *
 * They are handed the plot's own rows, one for one. That is what lets the hover
 * line run through all of them: Recharts matches charts of one `syncId` by a
 * row's POSITION, not by its date. The same margins and y axis width line the
 * dates up with the plot's, so the months are written once, on it.
 *
 * Drawn as steps, since nothing here comes in parts: the count holds until the
 * vertex that changes it.
 */

/** One small chart: what it plots, and how a figure of it is written. */
export interface ForecastStrip<Row> {
	key: string
	label: string
	/** The item's own picture, in place of the line key. */
	icon?: string
	color: string
	height: (row: Row) => number
	text: (row: Row) => string
}

/** Between the top and the foot of one chart's plot, in pixels. */
const PLOT_HEIGHT = 90 - PLOT_MARGIN.top - PLOT_MARGIN.bottom

interface ForecastStripsProps<Row> {
	strips: readonly ForecastStrip<Row>[]
	data: Row[]
	start: number
	end: number
	syncId: string
	/** The dot the pointer is on, whose own row the plot's readout shows. */
	hovered: Row | null
	animate: boolean
	/** The plot's own click and marked day, so all the charts pick and show the same one. */
	onPick?: (state: unknown, event: React.MouseEvent<Element>) => void
	pickedDay: number | null
	/** Given when no plot stands over them. */
	alone?: {
		dates: ReturnType<typeof dateAxis>
		events: ForecastEvent[] | null
		zoomed: boolean
		/** The lines have drawn themselves in. */
		onEntered: () => void
		dayOf: (row: Row) => string
		eventsAt: (row: Row) => ForecastEvent[]
	}
}

function ForecastStrips<Row extends { t: number }>({ strips, data, start, end, syncId, hovered, animate, onPick, pickedDay, alone }: ForecastStripsProps<Row>) {
	// The chart the pointer is on, which names the day for all of them. The first
	// until then: the arrow keys reach it first.
	const [pointed, setPointed] = useState(0)
	return strips.map(({ key, label, icon, color, height, text }, position) => {
		const last = data[data.length - 1]
		const heights = data.map(height)
		const floor = alone?.zoomed ? zoomedFloor(Math.min(...heights), Math.max(...heights)) : 0
		// At least two tall, so a plan with one of them still has whole numbers up its side.
		const ticks = niceTicks(floor, Math.max(floor + 2, ...heights), 2)
		// The end label stands over the line. With the line on the top gridline there is a
		// little less room than it needs, and the chart's edge cuts its head off.
		const top = ticks[ticks.length - 1]
		const endLabelDrop = Math.max(0, 4 - ((top - height(last)) / (top - ticks[0])) * PLOT_HEIGHT)
		const dates = position === strips.length - 1 ? alone?.dates : undefined
		return (
			<div key={key} onPointerEnter={() => setPointed(position)} onFocus={() => setPointed(position)}>
				<p className={`flex items-center gap-1.5 pl-3 text-xs text-gray-400 ${icon ? "pt-1.5" : ""}`}>
					{icon ? (
						// Empty alt: the label beside it already names it.
						<img src={icon} alt="" className="h-5 w-5 shrink-0 object-contain" />
					) : (
						<span className="h-0.5 w-3 rounded-full" style={{ background: color }} aria-hidden="true" />
					)}
					{label}
				</p>
				{/* The dates are 30px under the last one, so every plot is as tall. */}
				<div className={dates ? "h-[120px]" : "h-[90px]"}>
					<ResponsiveContainer width="100%" height="100%">
						<LineChart data={data} margin={PLOT_MARGIN} syncId={syncId} onClick={onPick}>
							<CartesianGrid vertical={false} stroke="var(--color-gray-700)" />
							<XAxis
								dataKey="t"
								type="number"
								scale="time"
								domain={[start, end]}
								hide={!dates}
								{...dates}
								minTickGap={28}
								tick={AXIS_TICK}
								axisLine={false}
								tickLine={false}
							/>
							<YAxis
								domain={[ticks[0], top]}
								ticks={ticks}
								// Every one: this short, Recharts would drop the zero.
								interval={0}
								tick={AXIS_TICK}
								axisLine={false}
								tickLine={false}
								width={Y_AXIS_WIDTH}
							/>
							{alone?.events && <ForecastEventMarks events={alone.events} />}
							{pickedDay !== null && <ReferenceLine x={pickedDay} stroke="var(--color-gray-200)" strokeWidth={1.5} />}
							<Tooltip
								content={(props) => {
									const at = hovered ?? (props.payload?.[0]?.payload as Row | undefined)
									if (!props.active || !at) return null
									// Once for all of them: the day is the same on each.
									const named = alone && position === pointed
									return (
										<div className="max-w-[15rem] rounded-md border border-edge bg-gray-800 px-2 py-1 text-xs shadow-lg">
											<div className="font-semibold text-gray-100 tabular-nums">{text(at)}</div>
											{named && <div className="text-gray-400">{alone.dayOf(at)}</div>}
											{named && alone.eventsAt(at).map((event) => (
												<div key={event.key} className="font-medium text-gray-300">{event.name}</div>
											))}
										</div>
									)
								}}
								cursor={{ stroke: "var(--color-gray-400)", strokeWidth: 1 }}
								position={{ y: 8 }}
								isAnimationActive={false}
							/>
							<Line
								type="stepAfter"
								dataKey={height}
								stroke={color}
								strokeWidth={2}
								dot={false}
								activeDot={{ r: 4, stroke: "var(--card-fill)", strokeWidth: 2, fill: color }}
								isAnimationActive={animate}
								animationDuration={900}
								onAnimationEnd={alone?.onEntered}
							/>
							{/* Where the count ends up, like the plot's own end label. */}
							<ReferenceDot
								x={last.t}
								y={height(last)}
								r={0}
								label={{
									value: text(last),
									position: "insideBottomRight",
									offset: 8,
									dy: endLabelDrop,
									fill: "var(--color-gray-200)",
									fontSize: 11,
									fontWeight: 600,
									// A halo in the card's colour, for a count that lands on a drop.
									stroke: "var(--card-fill)",
									strokeWidth: 3,
									paintOrder: "stroke",
								}}
							/>
						</LineChart>
					</ResponsiveContainer>
				</div>
			</div>
		)
	})
}

export default ForecastStrips
