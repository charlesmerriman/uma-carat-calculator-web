import type React from "react"
import { Line, LineChart, ReferenceDot, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis, CartesianGrid } from "recharts"
import { formatCarats } from "../../utils/caratForecast"
import { AXIS_TICK, PLOT_MARGIN, Y_AXIS_WIDTH, niceTicks } from "./forecastAxis"

/**
 * THE TICKET CHARTS under the carat plot: uma tickets and support tickets, one
 * short chart each (the forecast's Tickets layer, off until it is ticked).
 *
 * Two charts and never a second scale on the carat plot (owner, 2026-10-19),
 * and never both kinds on one: every reward ahead pays the same number of each,
 * so the two lines would lie on top of each other until something is spent.
 *
 * They are handed the plot's own rows, one for one. That is what lets the hover
 * line run through all three: Recharts matches charts of one `syncId` by a
 * row's POSITION, not by its date. The same margins and y axis width line the
 * dates up with the plot's, so the months are written once, on it.
 *
 * Drawn as steps, since a ticket is whole: the count holds until the vertex
 * that changes it.
 */

export interface TicketDatum {
	t: number
	umaTickets: number
	supportTickets: number
}

const STRIPS = [
	{ key: "umaTickets", label: "Uma tickets", color: "var(--color-series-uma)" },
	{ key: "supportTickets", label: "Support tickets", color: "var(--color-series-support)" },
] as const

interface ForecastTicketsProps {
	data: TicketDatum[]
	start: number
	end: number
	syncId: string
	/** The dot the pointer is on, whose own row the plot's readout shows. */
	hovered: TicketDatum | null
	animate: boolean
	/** The plot's own click and marked day, so all three charts pick and show the same one. */
	onPick?: (state: unknown, event: React.MouseEvent<Element>) => void
	pickedDay: number | null
}

const ForecastTickets: React.FC<ForecastTicketsProps> = ({ data, start, end, syncId, hovered, animate, onPick, pickedDay }) => (
	<>
		{/* A ticket this plan never holds gets no chart. */}
		{STRIPS.filter((strip) => data.some((point) => point[strip.key] > 0)).map((strip) => {
			const last = data[data.length - 1]
			// At least two tall, so a plan with one ticket still has whole numbers up its side.
			const ticks = niceTicks(0, Math.max(2, ...data.map((point) => point[strip.key])), 2)
			return (
				<div key={strip.key}>
					<p className="flex items-center gap-1.5 pl-3 text-xs text-gray-400">
						<span className="h-0.5 w-3 rounded-full" style={{ background: strip.color }} aria-hidden="true" />
						{strip.label}
					</p>
					<div className="h-[90px]">
						<ResponsiveContainer width="100%" height="100%">
							<LineChart data={data} margin={PLOT_MARGIN} syncId={syncId} onClick={onPick}>
								<CartesianGrid vertical={false} stroke="var(--color-gray-700)" />
								<XAxis dataKey="t" type="number" scale="time" domain={[start, end]} hide />
								<YAxis
									domain={[0, ticks[ticks.length - 1]]}
									ticks={ticks}
									// Every one: this short, Recharts would drop the zero.
									interval={0}
									tick={AXIS_TICK}
									axisLine={false}
									tickLine={false}
									width={Y_AXIS_WIDTH}
								/>
								{pickedDay !== null && <ReferenceLine x={pickedDay} stroke="var(--color-gray-200)" strokeWidth={1.5} />}
								<Tooltip
									content={(props) => {
										const at = hovered ?? (props.payload?.[0]?.payload as TicketDatum | undefined)
										if (!props.active || !at) return null
										return (
											<div className="rounded-md border border-edge bg-gray-800 px-2 py-1 text-xs font-semibold text-gray-100 tabular-nums shadow-lg">
												{formatCarats(at[strip.key])}
											</div>
										)
									}}
									cursor={{ stroke: "var(--color-gray-400)", strokeWidth: 1 }}
									position={{ y: 8 }}
									isAnimationActive={false}
								/>
								<Line
									type="stepAfter"
									dataKey={strip.key}
									stroke={strip.color}
									strokeWidth={2}
									dot={false}
									activeDot={{ r: 4, stroke: "var(--card-fill)", strokeWidth: 2, fill: strip.color }}
									isAnimationActive={animate}
									animationDuration={900}
								/>
								{/* Where the count ends up, like the plot's own end label. */}
								<ReferenceDot
									x={last.t}
									y={last[strip.key]}
									r={0}
									label={{
										value: formatCarats(last[strip.key]),
										position: "insideBottomRight",
										offset: 8,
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
		})}
	</>
)

export default ForecastTickets
