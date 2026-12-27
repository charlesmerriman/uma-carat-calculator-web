/**
 * The Library's yearly spend filter: one track, two thumbs, moving by stop
 * (utils/spendRange.ts has the rules and what each position means).
 *
 * TWO NATIVE RANGE INPUTS lie over one drawn track, so keyboard, touch and
 * screen readers work as the browser's own. Each input covers the whole track,
 * so neither takes a click itself (`pointer-events-none`) and only its thumb
 * does. On the same stop one thumb hides the other, and the one on top must be
 * able to leave: at $0 only the high one can, at the end only the low one.
 *
 * THE LIST WAITS FOR THE THUMB TO REST. The words follow every step; the filter
 * changes on release, or shortly after the last step (arrow keys, or a browser
 * that sends no release for a range input).
 */

import { useEffect, useId, useRef, useState } from "react"
import { formatUsd } from "../../utils/formatCurrency"
import { limitsFor, moveThumb, spendRangeLabel, thumbsFor, type SpendLimits, type SpendThumbs } from "../../utils/spendRange"

const REST_MS = 300

// The thumb's middle travels from 0.75rem inside one edge to 0.75rem inside
// the other, so the drawn track is inset by the same (inset-x-3).
const THUMB_WEBKIT =
	"[&::-webkit-slider-thumb]:pointer-events-auto [&::-webkit-slider-thumb]:h-6 [&::-webkit-slider-thumb]:w-6 [&::-webkit-slider-thumb]:cursor-pointer [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:border-2 [&::-webkit-slider-thumb]:border-brand [&::-webkit-slider-thumb]:bg-gray-800"
const THUMB_MOZ =
	"[&::-moz-range-thumb]:pointer-events-auto [&::-moz-range-thumb]:box-border [&::-moz-range-thumb]:h-6 [&::-moz-range-thumb]:w-6 [&::-moz-range-thumb]:cursor-pointer [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-2 [&::-moz-range-thumb]:border-brand [&::-moz-range-thumb]:bg-gray-800 [&::-moz-range-track]:bg-transparent"
const INPUT =
	`pointer-events-none absolute inset-0 m-0 h-full w-full appearance-none bg-transparent outline-none ${THUMB_WEBKIT} ${THUMB_MOZ} ` +
	"focus-visible:[&::-webkit-slider-thumb]:ring-2 focus-visible:[&::-webkit-slider-thumb]:ring-gray-100 focus-visible:[&::-moz-range-thumb]:ring-2 focus-visible:[&::-moz-range-thumb]:ring-gray-100"

const same = (a: SpendThumbs, b: SpendThumbs) => a[0] === b[0] && a[1] === b[1]

export function SpendRange({ stops, value, onChange, headingClass }: {
	stops: readonly number[]
	value: SpendLimits
	onChange: (next: SpendLimits) => void
	headingClass: string
}) {
	const headingId = useId()
	const resting = thumbsFor(stops, value)
	const [thumbs, setThumbs] = useState(resting)
	// The filter changed from outside ("Clear filters", another address): follow it.
	const [followed, setFollowed] = useState(value)
	if (followed.spendMin !== value.spendMin || followed.spendMax !== value.spendMax) {
		setFollowed(value)
		setThumbs(resting)
	}

	// The latest `onChange` and thumbs, for a timer set several renders ago.
	const latest = useRef({ onChange, thumbs, resting, stops })
	useEffect(() => {
		latest.current = { onChange, thumbs, resting, stops }
	})
	const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
	useEffect(() => () => clearTimeout(timer.current), [])
	const settle = () => {
		clearTimeout(timer.current)
		const now = latest.current
		if (!same(now.thumbs, now.resting)) now.onChange(limitsFor(now.stops, now.thumbs))
	}
	const move = (which: "low" | "high", to: number) => {
		setThumbs(moveThumb(thumbs, which, to))
		clearTimeout(timer.current)
		timer.current = setTimeout(settle, REST_MS)
	}

	const last = stops.length - 1
	const [low, high] = thumbs
	const portion = (at: number) => `${(at / last) * 100}%`
	const thumb = (which: "low" | "high") => {
		const at = which === "low" ? low : high
		return (
			<input
				type="range"
				min={0}
				max={last}
				step={1}
				value={at}
				aria-label={which === "low" ? "Lowest yearly spend" : "Highest yearly spend"}
				aria-valuetext={which === "high" && at === last ? `${formatUsd(stops[at])} or more` : formatUsd(stops[at])}
				onChange={(change) => move(which, Number(change.target.value))}
				onPointerUp={settle}
				// See the header. Anywhere but the very end, the high one is on top.
				className={`${INPUT} ${which === "low" && low === last ? "z-[2]" : "z-[1]"}`}
			/>
		)
	}

	return (
		<div role="group" aria-labelledby={headingId} className="flex flex-col gap-1.5">
			<div className="flex items-baseline justify-between gap-2">
				<span id={headingId} className={headingClass}>
					Yearly spend
				</span>
				<span className="text-sm text-gray-100">{spendRangeLabel(same(thumbs, resting) ? value : limitsFor(stops, thumbs))}</span>
			</div>
			<div className="relative h-6">
				<div className="absolute inset-x-3 top-1/2 h-1 -translate-y-1/2 rounded-full bg-gray-600" aria-hidden="true">
					<div className="absolute inset-y-0 rounded-full bg-brand" style={{ left: portion(low), right: `calc(100% - ${portion(high)})` }} />
				</div>
				{thumb("low")}
				{thumb("high")}
			</div>
		</div>
	)
}
