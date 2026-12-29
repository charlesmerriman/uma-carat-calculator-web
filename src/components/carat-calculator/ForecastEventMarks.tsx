import type React from "react"
import { usePlotArea, useXAxisScale } from "recharts"
import type { ForecastEvent } from "../../utils/forecastEvents"

/** How tall the strip of Champions Meetings and League of Heroes is, in pixels. */
const RACE_STRIP = 5

/**
 * THE EVENTS LAYER: what is on, behind the lines. A long plan holds dozens of
 * these, so each kind takes only the room it needs: anniversaries and New Year
 * a grey band the height of the plot, Champions Meetings and League of Heroes a
 * block each in a strip along its foot (as bands, 46 of them were stripes), and
 * a new scenario a line. No text: the readout names what is on at the pointer.
 *
 * Drawn through Recharts' own scales, like ForecastPlot's CaratCountLabels, and placed
 * before the lines in the chart, so they are drawn over it.
 */
const ForecastEventMarks: React.FC<{ events: ForecastEvent[] }> = ({ events }) => {
	const xScale = useXAxisScale()
	const plot = usePlotArea()
	if (!xScale || !plot) return null
	const right = plot.x + plot.width
	const foot = plot.y + plot.height
	const at = (t: number) => Math.min(right, Math.max(plot.x, xScale(t) ?? plot.x))
	return (
		<g className="pointer-events-none" aria-hidden="true">
			{events.map(({ key, kind, from, to }) => {
				const x = at(from)
				if (kind === "scenario") {
					// Lighter on a phone (owner, 2026-12-27): a long plan has one every 25 pixels there, and at full
					// strength they competed with the forecast line. The grey the bands take, since it comes out
					// about as strong on every theme (1.7 to 2.3 to 1 on the card, where a band is 1.2).
					return <line key={key} x1={x} x2={x} y1={plot.y} y2={foot} strokeWidth={1} className="stroke-gray-400/40 sm:stroke-gray-500" />
				}
				// Never thinner than two pixels: six days of a three-year plan on a phone are less than that.
				const width = Math.max(2, at(to) - x)
				return kind === "campaign" ? (
					<rect key={key} x={x} y={plot.y} width={width} height={plot.height} fill="var(--color-gray-400)" fillOpacity={0.14} />
				) : (
					<rect key={key} x={x} y={foot - RACE_STRIP} width={width} height={RACE_STRIP} fill="var(--color-gray-400)" />
				)
			})}
		</g>
	)
}

export default ForecastEventMarks
