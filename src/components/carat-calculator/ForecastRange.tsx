import type React from "react"
import { useLayoutEffect, useRef, useState } from "react"
import { formatUtcDay } from "../../utils/dateFormat"
import { addUtcDays } from "../../utils/utcDates"

/**
 * THE ZOOM SLIDER under the forecast (its Zoom layer): which part of a long
 * plan the chart draws.
 *
 * THREE NATIVE RANGE INPUTS over one track, so the keyboard, touch and screen
 * readers work without a line of code here:
 *
 *   From, To   a round handle each. Only the handles take the pointer, or the
 *              one on top would cover the other two.
 *   the part   one wide thumb, like a scrollbar's. Its width is the part's
 *   between    share of the track, so where the browser puts it is exactly
 *              between the handles, and dragging it moves both.
 *
 * On a phone three years are about 200px wide, so three months is 17 of them
 * and two handles would lie on top of each other. There it is three buttons for
 * the length instead (decided with the plan), and the wide thumb still moves it.
 */

/** The shortest part that can be shown: four weeks. */
export const SHORTEST_DAYS = 28

const LENGTHS = [
	{ label: "3 months", days: 91 },
	{ label: "6 months", days: 182 },
]

interface ForecastRangeProps {
	/** The plan's first day, UTC midnight, and how many days the whole chart has. */
	start: Date
	days: number
	/** The part shown, in days from `start`; `to` is the first day after it. */
	from: number
	to: number
	onChange: (from: number, to: number) => void
}

/** The input itself is see-through: the track and the thumbs are what is drawn. */
const INPUT = "absolute top-0 h-6 appearance-none bg-transparent outline-none [&::-webkit-slider-runnable-track]:h-6 [&::-moz-range-track]:h-6 [&::-moz-range-track]:bg-transparent"

const HANDLE = `${INPUT} pointer-events-none -left-2 hidden w-[calc(100%+1rem)] sm:block
	[&::-webkit-slider-thumb]:pointer-events-auto [&::-webkit-slider-thumb]:mt-1 [&::-webkit-slider-thumb]:h-4 [&::-webkit-slider-thumb]:w-4 [&::-webkit-slider-thumb]:cursor-ew-resize [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:border-2 [&::-webkit-slider-thumb]:border-solid [&::-webkit-slider-thumb]:border-gray-300 [&::-webkit-slider-thumb]:bg-gray-800
	[&::-moz-range-thumb]:pointer-events-auto [&::-moz-range-thumb]:box-border [&::-moz-range-thumb]:h-4 [&::-moz-range-thumb]:w-4 [&::-moz-range-thumb]:cursor-ew-resize [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-2 [&::-moz-range-thumb]:border-solid [&::-moz-range-thumb]:border-gray-300 [&::-moz-range-thumb]:bg-gray-800
	[&:focus-visible::-webkit-slider-thumb]:ring-2 [&:focus-visible::-webkit-slider-thumb]:ring-brand [&:focus-visible::-moz-range-thumb]:ring-2 [&:focus-visible::-moz-range-thumb]:ring-brand`

/** 24px tall to grab and 8 to look at: the rest is a see-through border. */
const PART = `${INPUT} left-0 w-full
	[&::-webkit-slider-thumb]:h-6 [&::-webkit-slider-thumb]:w-(--part) [&::-webkit-slider-thumb]:cursor-grab [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-[4px/12px] [&::-webkit-slider-thumb]:border-x-0 [&::-webkit-slider-thumb]:border-y-8 [&::-webkit-slider-thumb]:border-solid [&::-webkit-slider-thumb]:border-transparent [&::-webkit-slider-thumb]:bg-gray-500 [&::-webkit-slider-thumb]:bg-clip-padding [&:active::-webkit-slider-thumb]:cursor-grabbing
	[&::-moz-range-thumb]:box-border [&::-moz-range-thumb]:h-6 [&::-moz-range-thumb]:w-(--part) [&::-moz-range-thumb]:cursor-grab [&::-moz-range-thumb]:rounded-[4px/12px] [&::-moz-range-thumb]:border-x-0 [&::-moz-range-thumb]:border-y-8 [&::-moz-range-thumb]:border-solid [&::-moz-range-thumb]:border-transparent [&::-moz-range-thumb]:bg-gray-500 [&::-moz-range-thumb]:bg-clip-padding
	[&:focus-visible::-webkit-slider-thumb]:bg-brand [&:focus-visible::-moz-range-thumb]:bg-brand`

const ForecastRange: React.FC<ForecastRangeProps> = ({ start, days, from, to, onChange }) => {
	const length = to - from
	const whole = length >= days
	const date = (day: number) => formatUtcDay(addUtcDays(start, day))

	// The part's thumb is sized in pixels: a percentage means different things to different browsers' thumbs.
	const track = useRef<HTMLDivElement>(null)
	const [width, setWidth] = useState(0)
	useLayoutEffect(() => {
		const box = track.current
		if (!box) return
		const observer = new ResizeObserver(() => setWidth(box.clientWidth))
		observer.observe(box)
		return () => observer.disconnect()
	}, [])

	/** Moves the part so that it starts on a day, as far as the plan allows. */
	const moveTo = (day: number, long = length) => {
		const first = Math.min(Math.max(0, day), Math.max(0, days - long))
		onChange(first, Math.min(days, first + long))
	}
	const button = (label: string, pressed: boolean, onClick: () => void) => (
		<button
			key={label}
			type="button"
			aria-pressed={pressed}
			onClick={onClick}
			className={`rounded px-2.5 py-1 font-medium transition ${pressed ? "bg-gray-700 text-gray-100" : "text-gray-400 hover:text-gray-200"}`}
		>
			{label}
		</button>
	)

	return (
		<div role="group" aria-label="Zoom" className="flex flex-wrap items-center gap-x-4 gap-y-1.5 px-4 pt-1 pb-3 text-xs text-gray-400 tabular-nums" data-forecast-range="">
			<span className="w-17 sm:text-right">{date(from)}</span>
			<div ref={track} className="relative h-6 min-w-0 flex-1" style={{ "--part": `${Math.max(sliderLeast(width), (length / days) * width)}px` } as React.CSSProperties}>
				<span className="absolute inset-x-0 top-2.5 h-1 rounded-full bg-gray-700" aria-hidden="true" />
				<input
					type="range" min={0} max={days - length} value={from} disabled={whole} aria-label="Zoom"
					aria-valuetext={`${date(from)} - ${date(to - 1)}`}
					onChange={(event) => moveTo(Number(event.target.value))}
					className={PART}
				/>
				<input
					type="range" min={0} max={days} value={from} aria-label="From" aria-valuetext={date(from)}
					onChange={(event) => onChange(Math.min(Number(event.target.value), to - SHORTEST_DAYS), to)}
					className={HANDLE}
				/>
				<input
					type="range" min={0} max={days} value={to} aria-label="To" aria-valuetext={date(to - 1)}
					onChange={(event) => onChange(from, Math.max(Number(event.target.value), from + SHORTEST_DAYS))}
					className={HANDLE}
				/>
			</div>
			<span className="w-17 text-right sm:text-left">{date(to - 1)}</span>
			<div className="flex w-full justify-center sm:w-auto">
				<div className="inline-flex rounded-md border border-edge p-0.5">
					<span className="contents sm:hidden">
						{LENGTHS.map((item) => button(item.label, !whole && length === item.days, () => moveTo(from, item.days)))}
					</span>
					{button("All", whole, () => onChange(0, days))}
				</div>
			</div>
		</div>
	)
}

/** The narrowest the part's thumb gets: a finger's width where there are no handles to line it up with. */
const sliderLeast = (trackWidth: number) => (trackWidth < 400 ? 36 : 0)

export default ForecastRange
