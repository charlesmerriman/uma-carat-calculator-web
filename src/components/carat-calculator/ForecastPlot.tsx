import type React from "react"
import { memo, startTransition, useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react"
import {
	Area,
	ComposedChart,
	CartesianGrid,
	DefaultZIndexes,
	Line,
	ReferenceDot,
	ReferenceLine,
	ResponsiveContainer,
	Tooltip,
	XAxis,
	YAxis,
	ZIndexLayer,
	useActiveTooltipDataPoints,
	useIsTooltipActive,
	usePlotArea,
	useXAxisScale,
	useYAxisScale,
} from "recharts"
import type {
	CaratForecast,
	ForecastMarker,
	PullBar,
	PullPoint,
	ShardPoint,
	SkipMarker,
} from "../../utils/caratForecast"
import { forecastValueAt, formatCarats, formatCrystals, formatSsr } from "../../utils/caratForecast"
import { shownCarats } from "../../utils/bannerRowFigures"
import { eventsOn, type ForecastEvent } from "../../utils/forecastEvents"
import { HINT_BOOKS_SHOWN, type HintBookPoint } from "../../utils/hintBooks"
import { formatDate, formatUtcDay } from "../../utils/dateFormat"
import { standsForUtcDay } from "../../utils/utcDates"
import type { Box, LabelPoint, PixelLine } from "../../utils/forecastLabels"
import { AXIS_TICK, PLOT_MARGIN, Y_AXIS_WIDTH, dateAxis, niceTicks, vertexUnderPointer, zoomedFloor } from "./forecastAxis"
import ForecastEventMarks from "./ForecastEventMarks"
import ForecastStrips, { type ForecastStrip } from "./ForecastStrips"
import { END_LABEL_FONT_SIZE, LABEL_FONT_SIZE, estimateTextWidth, formatLabelCarats, placeEndLabel, placeForecastLabels } from "../../utils/forecastLabels"
import { useNoMotion } from "../../services/motionStore"
import { whenIdle } from "../../hooks/usePagesAhead"
import { BeforeChange } from "../../motion/BeforeChange"
import { useMaxCode, useMotionCode } from "../../motion/play"
import type { ForecastBend } from "../../motion/forecast/bend"
import { loadForecastMotion, loadForecastRun, loadForecastTurn } from "./loadForecastPlot"
import type { ForecastDot, ForecastShape } from "../../motion/forecast/shape"

/**
 * THE FORECAST PLOT, drawn with Recharts. Loaded lazily (loadForecastPlot):
 * this file and Recharts form their own chunk, downloaded only by the
 * calculator, so no other page pays for the library. The heading, the data,
 * the unit switch and the move button live in CaratForecastChart, in the main
 * bundle.
 *
 * FOUR VIEWS
 * -----------
 * - Carats: free carats over time, a dot at each banner where the line meets
 *   its row, a red dot at each skipped PvP event where it would have paid.
 *   Paid carats can stack on top as a grey band (an optional layer, off
 *   until the viewer checks it), so the top edge is the total and a
 *   step-up's paid spend shows as a drop there.
 * - Pulls: two lines, day by day (buildPullSeries): "Uma pulls" (carats and
 *   uma tickets) and "Support pulls" (carats and support tickets), since a
 *   banner spends only its own kind of ticket. Each banner's dot sits on its
 *   own kind's line, at its row's Max Pulls without free pulls.
 * - Shards: SSR crystals, a step up on each payday (buildShardSeries), with a
 *   dot and a drop at each banner whose reserved copies crystals pay for. SR
 *   crystals are a small chart under it: no row spends them.
 * - Hint Books: four small charts and no plot, one per kind (buildHintBookSeries).
 *   The game swaps none for another, so they are never one line or one total. No
 *   row spends a book, so there is no banner on them.
 *
 * The first two draw the 200-pull pity line. The first three send a click on a
 * banner back to the page, which scrolls to that row and flashes it.
 */

/** 12,345 → "12.3K". Axis ticks only; readouts use full numbers. */
function compactCarats(value: number): string {
	const abs = Math.abs(value)
	if (abs < 1000) return String(Math.round(value))
	const thousands = value / 1000
	return `${Number.isInteger(thousands) ? thousands : thousands.toFixed(1)}K`
}

/** A banner's figure as its row shows it, down to the ten, so its dot and its row say one number. */
const rowCarats = (value: number) => formatCarats(shownCarats(value))

/** One row of the carats view's data: a vertex of the line, maybe a dot. */
interface LineDatum {
	t: number
	value: number
	/** Paid carats, stacked on top of `value` as the paid band. */
	paid: number
	/** Tickets held at the vertex, for the strips under the plot. */
	umaTickets: number
	supportTickets: number
	/** Set on the vertex where a banner's dot sits (its "before" value). */
	marker?: ForecastMarker
	/**
	 * Where a banner charged early draws its dot: its row's number, off the
	 * line (ForecastMarker.chargedEarly). Read by the invisible float series.
	 */
	float?: number
	/** Set on a vertex added for a skipped PvP event (on the line already). */
	skip?: SkipMarker
}

/** One row of the pulls view's data: a vertex of both lines, maybe a dot. */
interface PullDatum extends PullPoint {
	skip?: SkipMarker
}

/** One row of the shards view's data: a vertex of both its charts, maybe a dot. */
interface ShardDatum extends ShardPoint {
	skip?: SkipMarker
}

/** The Tickets layer's two charts, and the shards view's one. Out here so that what Recharts reads them with never changes. */
const TICKET_STRIPS: readonly ForecastStrip<LineDatum>[] = [
	{ key: "uma", label: "Uma tickets", color: "var(--color-series-uma)", height: (row) => row.umaTickets, text: (row) => formatCarats(row.umaTickets) },
	{ key: "support", label: "Support tickets", color: "var(--color-series-support)", height: (row) => row.supportTickets, text: (row) => formatCarats(row.supportTickets) },
]
const SR_STRIP: readonly ForecastStrip<ShardDatum>[] = [
	{ key: "sr", label: "SR crystals", color: "var(--color-series-sr)", height: (row) => row.srHeight, text: (row) => formatCrystals(row.sr.srCrystals, row.sr.srShards) },
]

/** The Hint Books view's four, each in its own cover's colour: the rare two are gold, the others green. */
const BOOK_STRIPS: readonly ForecastStrip<HintBookPoint>[] = HINT_BOOKS_SHOWN.map(({ index, ...kind }) => ({
	key: kind.held, label: kind.label, icon: kind.icon, color: kind.rare ? "var(--color-series-sr)" : "var(--color-series-support)",
	height: (row) => row.books[index], text: (row) => formatCarats(row.books[index]),
}))

/** The least the shards axis covers, in crystals, so it always counts in whole ones. */
const FEWEST_CRYSTALS = 4

/** Which pulls line a series is. */
type PullLine = "uma" | "support"

const LINE_LABEL: Record<PullLine, string> = { uma: "Uma pulls", support: "Support pulls" }
const LINE_COLOR: Record<PullLine, string> = {
	uma: "var(--color-series-uma)",
	support: "var(--color-series-support)",
}

export type ForecastUnit = "carats" | "pulls" | "shards" | "books"

export interface PlotProps {
	forecast: CaratForecast
	unit: ForecastUnit
	/** Draw the paid band (an optional layer, switched on by the viewer). */
	showPaid: boolean
	/** Label each banner's dot with its carats (an optional layer, carats view only). */
	showCounts: boolean
	/** Draw the ticket charts under the plot (an optional layer, carats view only). */
	showTickets: boolean
	/** The pulls view's two lines (buildPullSeries). */
	pullSeries: PullPoint[]
	/** The shards view's line and small chart (buildShardSeries); null in the other views. */
	shardSeries: ShardPoint[] | null
	/** The Hint Books view's four lines (buildHintBookSeries); null in the other views. */
	bookSeries: HintBookPoint[] | null
	/** Shards per crystal, from the API's calculation constants. */
	shardsPerCrystal: number
	skipMarkers: SkipMarker[]
	/** What the Events layer marks behind the lines, clipped to the chart; null when it is off. */
	events: ForecastEvent[] | null
	/** Pulls per pity copy (PULLS_PER_PITY_COPY, 200). */
	pityPulls: number
	/** Carats per pull, from the API's calculation constants. */
	pullCost: number
	bannerName: (marker: Pick<ForecastMarker, "index">) => string
	endDateOf: (marker: ForecastMarker) => string | null
	/** Whether this banner's row is counted to another date than its end ("Count to"). */
	isCounted: (marker: Pick<ForecastMarker, "index">) => boolean
	/** Scroll to this banner's row and flash it. */
	onSelectMarker: (marker: ForecastMarker) => void
	/**
	 * A click on the plot hands back the vertex nearest the pointer, its instant
	 * and where the click was. Given while the "Day by day" layer is on, which
	 * shows what that day pays, or by Admin view's X-ray, which opens its trace.
	 */
	onPickDay?: (t: number, at: { x: number; y: number }) => void
	/** The day the day view shows, marked with a line; null when it is off. */
	pickedDay: number | null
	/** `forecast` is part of the plan (the Zoom layer), not all of it. */
	zoomed: boolean
}

const RACE_KIND_LABEL: Record<string, string> = {
	champions_meeting: "Champions Meeting",
	league_of_heroes: "League of Heroes",
}

/**
 * Where a banner charged early draws its dot: its row's free carats, or for a
 * step-up on the paid band, the band's top (free + paid), like StepUpDot's.
 */
function floatingDotValue(marker: ForecastMarker, paidBand: boolean): number {
	return marker.stepUp && paidBand ? marker.before + Math.max(0, marker.paidBefore) : marker.before
}

/**
 * Where a banner's dot is drawn: off the line for a banner charged early, on the
 * paid band's top for a step-up when the band shows, else on the line.
 */
function dotValue(datum: LineDatum, marker: ForecastMarker, paidBand: boolean): number {
	if (marker.chargedEarly) return floatingDotValue(marker, paidBand)
	return marker.stepUp && paidBand ? datum.value + datum.paid : datum.value
}

const ForecastPlot: React.FC<PlotProps> = ({
	forecast,
	unit,
	showPaid,
	showCounts,
	showTickets,
	pullSeries,
	shardSeries,
	bookSeries,
	shardsPerCrystal,
	skipMarkers,
	events,
	pityPulls,
	pullCost,
	bannerName,
	endDateOf,
	isCounted,
	onSelectMarker,
	onPickDay,
	pickedDay,
	zoomed,
}) => {
	const noMotion = useNoMotion()
	// ANIMATE ONCE PER VIEW. Recharts replays a series' animation whenever its
	// data changes, and the data changes on every planner edit: typing a pull
	// count restarted a 900ms redraw each keystroke, which read as lag. So
	// each view animates on its first draw only, and every later change
	// lands at once. Remembered per view, so switching to the other one
	// still draws it in. A paid band switched on later appears at once too.
	// Not the view an uma is about to run on Max: she lays the line down herself.
	const run = useMaxCode(loadForecastRun)
	const [enteredUnit, setEnteredUnit] = useState<ForecastUnit | null>(() => (unit === "carats" && run?.willRun() ? unit : null))
	const animate = !noMotion && enteredUnit !== unit
	const entered = () => setEnteredUnit(unit)
	const motion = useMotionCode(loadForecastMotion)
	// On Max carats turn into pulls and back (motion/max/forecastTurn.ts), once the view that is left has
	// drawn itself in. The other views have nothing in common with them, and draw themselves.
	const turn = useMaxCode(loadForecastTurn)
	const [drawnUnit, setDrawnUnit] = useState(unit)
	if (drawnUnit !== unit) {
		setDrawnUnit(unit)
		if (turn && enteredUnit === drawnUnit && isTurn(drawnUnit, unit) && !(unit === "carats" && run?.willRun())) setEnteredUnit(unit)
	}
	const plotBox = useRef<HTMLDivElement>(null)
	const gradientId = useId()
	const syncId = useId()
	const { points, markers, start, end } = forecast
	const dates = dateAxis(start, end, zoomed)

	// TOUCH: tap once to read, tap again to go. On a phone the tap that opens
	// the readout is also a click; jumping on it would scroll the reader away
	// from what they just asked to see. A mouse has hover for reading, so a
	// click goes at once.
	const [touch, setTouch] = useState(false)
	const armedRef = useRef<number | null>(null)

	// THE DOT IS THE TARGET (a player's report, 2026-11-25: "you have to pixel
	// hunt"). Recharts opens its readout for the vertex NEAREST the pointer's x,
	// and the line has a vertex for every day, about one per pixel. So a
	// banner's readout showed only within a pixel or two of its dot's centre,
	// and anywhere else on the 13px dot showed the next day's balance
	// (measured: 2 of the 17 pixels across a dot). Each dot reports the pointer
	// entering its 24px hit area, and while it is there the readout shows that
	// dot's row, whatever vertex Recharts picked. The series' own hover marker
	// is hidden meanwhile: it sits on that nearby vertex, a pixel or two off the
	// dot, and read as a second dot.
	const [hovered, setHovered] = useState<HoverDatum | null>(null)
	const select = (marker: ForecastMarker) => {
		if (touch && armedRef.current !== marker.index) {
			armedRef.current = marker.index
			return
		}
		armedRef.current = null
		// The page scrolls to the row, out from under the pointer.
		setHovered(null)
		onSelectMarker(marker)
	}

	// Recharts reads one array. Each banner's dot rides on the vertex where the
	// line meets the row's number; a skipped event gets a vertex of its own,
	// placed ON the line (buildSkipMarkers), so the line's shape is unchanged.
	// A banner charged early is the exception: its vertex is on the line, for
	// the hover, but its dot is drawn at `float`, its row's number.
	const lineData = useMemo<LineDatum[]>(() => {
		const rows: LineDatum[] = points.map((p) => {
			const marker = p.marker === undefined ? undefined : markers[p.marker]
			return {
				t: p.t,
				value: p.value,
				paid: Math.max(0, p.paid),
				umaTickets: p.umaTickets,
				supportTickets: p.supportTickets,
				...(marker && { marker }),
				...(marker?.chargedEarly && { float: floatingDotValue(marker, showPaid) }),
			}
		})
		return withSkips(rows, skipMarkers, (skip) => ({
			t: skip.t,
			value: skip.value,
			paid: Math.max(0, forecastValueAt(points, skip.t, (p) => p.paid)),
			// A ticket is whole, so a day between two vertices holds the first one's count.
			umaTickets: heldAt(points, skip.t).umaTickets,
			supportTickets: heldAt(points, skip.t).supportTickets,
			skip,
		}))
	}, [points, markers, skipMarkers, showPaid])

	// The pulls lines, with each skipped event placed on both of them: a skip
	// lowers every balance, so it is on both lines' path.
	const pullData = useMemo<PullDatum[]>(
		() =>
			withSkips<PullDatum>(
				pullSeries.map((p) => ({ ...p })),
				skipMarkers,
				(skip) => ({
					t: skip.t,
					uma: Math.round(forecastValueAt(pullSeries, skip.t, (p) => p.uma)),
					support: Math.round(forecastValueAt(pullSeries, skip.t, (p) => p.support)),
					skip,
				})
			),
		[pullSeries, skipMarkers]
	)

	// The shards view: its rows with each skipped event on the line, and what its
	// axis, end label and dots are placed from.
	const shards = useMemo(() => {
		if (!shardSeries) return null
		const data = withSkips<ShardDatum>(shardSeries, skipMarkers, (skip) => {
			const { dot: _dot, float: _float, ...held } = heldAt(shardSeries, skip.t)
			return { ...held, t: skip.t, skip }
		})
		const heights = shardSeries.map((point) => point.ssrHeight)
		const [lowest, top] = [Math.min(...heights), Math.max(...heights)]
		const last = shardSeries[shardSeries.length - 1]
		return {
			data,
			low: lowest,
			top,
			// A floating dot sits above the line, so the axis has to reach it too.
			high: Math.max(top, ...shardSeries.map((point) => point.float ?? 0)),
			last: { t: last.t, value: last.ssrHeight },
			lastText: formatSsr(last.ssrShards, shardsPerCrystal),
			// The line as drawn: along to the next vertex, then up or down to it.
			drawn: shardSeries.flatMap(({ t, ssrHeight }, i) => [
				...(i > 0 ? [{ t, value: shardSeries[i - 1].ssrHeight, paid: 0 }] : []),
				{ t, value: ssrHeight, paid: 0 },
			]),
			dots: shardSeries.flatMap((point) => (point.dot ? [{ t: point.t, value: point.float ?? point.ssrHeight, marker: point.dot }] : [])),
			leaders: shardSeries.flatMap((point) => {
				const from = point.dot?.chargedEarly?.crystalPoint
				if (!point.dot || from === undefined || point.float === undefined) return []
				return [{
					key: point.dot.index,
					from: { x: shardSeries[from].t, y: shardSeries[from].ssrHeight },
					to: { x: point.t, y: point.float },
				}]
			}),
		}
	}, [shardSeries, skipMarkers, shardsPerCrystal])

	// THE SPLIT AT ZERO (carats view). One gradient, two stops at the same
	// offset: brand above zero, the over-budget colour below. The offset is
	// where zero falls in the shape's bounding box, which for both the line and
	// the filled area runs from the highest value to the lowest (or to zero).
	const values = points.map((p) => p.value)
	// THE PAID BAND. An optional layer: the parent passes `showPaid` only when
	// the viewer switched it on and the plan ever holds paid carats.
	const hasPaid = showPaid
	// The axis must reach the TOP of the stack (free + paid), not the free line.
	// A floating dot (a banner charged early) sits above the line, so it counts too.
	const high = Math.max(
		...points.map((p) => p.value + (hasPaid ? Math.max(0, p.paid) : 0)),
		...markers.filter((m) => m.chargedEarly).map((m) => floatingDotValue(m, hasPaid))
	)
	// THE LEADERS (owner, 2026-11-16). A floating dot sits at its banner's end
	// date, but its pulls came off earlier, at the top of a drop with no dot
	// of its own. A dashed line from that spot to the dot shows which drop is
	// its own; a player read the lone dot as misplaced without it. Read from
	// `points` and `pullSeries`, not the plot data, because those two share
	// positions with `chargedEarly.point` (withSkips shifts the plot data).
	const caratLeaders = markers.flatMap((marker) => {
		const at = marker.chargedEarly?.point
		if (at === undefined) return []
		const top = points[at]
		// A step-up's dot rides the paid band's top edge when there is one,
		// and so does its drop.
		const onBand = marker.stepUp && hasPaid
		return [{
			key: marker.index,
			from: { x: top.t, y: onBand ? top.value + Math.max(0, top.paid) : top.value },
			to: { x: marker.t, y: floatingDotValue(marker, hasPaid) },
			color: onBand ? "var(--color-step-up)" : "var(--color-brand)",
		}]
	})
	const pullLeaders = pullSeries.flatMap((p) => {
		const marker = p.bar?.marker
		const at = marker?.chargedEarly?.point
		if (!marker || at === undefined || p.floatPulls === undefined || !p.kind) return []
		return [{
			key: marker.index,
			from: { x: pullSeries[at].t, y: pullSeries[at][p.kind] },
			to: { x: p.t, y: p.floatPulls },
			color: LINE_COLOR[p.kind],
		}]
	})
	const low = Math.min(...values)
	const zeroOffset = offsetOfZero(low, high)
	const last = points[points.length - 1]
	// A zoomed chart can stop days after a banner, with its dot where the end
	// label goes. The label sits under the line then. The whole plan runs 30 days on.
	const peaksNearEnd = (line: readonly { t: number; value: number }[], lastValue: number) =>
		zoomed && line.some((p) => p.t > end - (end - start) * 0.15 && p.value > lastValue)
	const caratDots = useMemo(
		() => lineData.flatMap((datum): PlotDot[] => (datum.marker ? [{ t: datum.t, value: dotValue(datum, datum.marker, hasPaid), marker: datum.marker }] : [])),
		[lineData, hasPaid]
	)

	const endFigure: EndFigureProps = {
		lineData, hasPaid, last, dots: caratDots, text: formatCarats(last.value), labelBelow: peaksNearEnd(points, last.value),
	}

	// THE PITY LINE. In pulls it is always drawn: reaching it is the question
	// the view answers. In carats it is 200 pulls' worth, drawn only when the
	// line comes near it; otherwise a plan holding 8,000 would be squashed
	// flat under an empty band up to 30,000.
	const pityCarats = pityPulls * pullCost
	const caratFloor = zoomed ? zoomedFloor(low, high) : 0
	const showCaratPity = high > 0 && pityCarats <= high * 1.25 && pityCarats >= caratFloor
	// Set just ABOVE its line ("inside bottom left" of the band above it):
	// below it, it sat on the start of the lines.
	const pityLabel = `${pityPulls} pulls (pity)`
	const [scaleLow, scaleHigh] = [Math.min(caratFloor, low), Math.max(high, showCaratPity ? pityCarats : high)]
	const caratTicks = niceTicks(scaleLow, scaleHigh, 4)
	// What the animation is told of the chart. Worked out where it is used, which
	// on a first draw is after the chart is painted.
	const describe = useCallback((): DrawnShape => {
		const ticks = niceTicks(scaleLow, scaleHigh, 4)
		return {
			start, end,
			low: ticks[0],
			high: ticks[ticks.length - 1],
			marks: [
				...ticks.map((value) => ({ value, label: compactCarats(value), kind: "grid" as const })),
				{ value: 0, label: "", kind: "zero" },
				...(showCaratPity ? [{ value: pityCarats, label: pityLabel, kind: "pity" as const }] : []),
			],
			line: lineData.map((row) => ({ t: row.t, value: row.value, top: row.value + (hasPaid ? row.paid : 0) })),
			band: hasPaid,
			dots: bendingDots(lineData, hasPaid),
			say: formatCarats,
		}
	}, [start, end, scaleLow, scaleHigh, showCaratPity, pityCarats, pityLabel, lineData, hasPaid])
	const pullHigh = Math.max(
		pityPulls,
		...pullSeries.map((p) => Math.max(p.uma, p.support, p.floatPulls ?? 0))
	)
	const pullTicks = niceTicks(zoomed ? zoomedFloor(Math.min(...pullSeries.map((p) => Math.min(p.uma, p.support))), pullHigh) : 0, pullHigh, 4)
	const beforeTurn = turn && (() => {
		if (!plotBox.current || enteredUnit !== unit) return () => {}
		const inCarats = { low: caratTicks[0], high: caratTicks[caratTicks.length - 1] }
		const inPulls = { low: pullTicks[0] * pullCost, high: pullTicks[pullTicks.length - 1] * pullCost }
		return turn.beforeTurn(plotBox.current, unit === "pulls" ? { was: inCarats, now: inPulls } : { was: inPulls, now: inCarats })
	})
	useEffect(() => () => turn?.landTurn(), [turn, lineData])
	// End labels name the two lines where they finish. When the two ends are
	// within ~14px of each other they would collide, so the legend alone
	// carries the names (dataviz: never stack colliding end labels).
	const lastPull = pullSeries[pullSeries.length - 1]
	const pullSpan = pullTicks[pullTicks.length - 1] - pullTicks[0] || 1
	const endLabelsFit = Math.abs(lastPull.uma - lastPull.support) / pullSpan >= 0.09
	const shardFloor = shards && zoomed ? zoomedFloor(shards.low, shards.high) : 0
	const shardTicks = shards
		? niceTicks(Math.min(shardFloor, shards.low), Math.max(shards.high, shardFloor + FEWEST_CRYSTALS), 4)
		: []

	const tooltip = (
		<Tooltip
			content={(props) => (
				<ForecastTooltip
					// Shown when Recharts says so (the pointer is in the plot), so a dot
					// left hovered when the page scrolled away never pins it open.
					active={props.active}
					payload={hovered ? [{ payload: hovered }] : props.payload}
					touch={touch}
					hasPaid={hasPaid}
					pityPulls={pityPulls}
					shardsPerCrystal={shardsPerCrystal}
					bannerName={bannerName}
					endDateOf={endDateOf}
					isCounted={isCounted}
					eventsAt={(t) => (events ? eventsOn(events, points, t) : [])}
				/>
			)}
			cursor={{ stroke: "var(--color-gray-400)", strokeWidth: 1 }}
			// Pinned near the top of the plot, so it never covers the mark it
			// describes or runs into the heading above the chart.
			position={{ y: 8 }}
			// Clear of the uma who stands at the pointer on Max. 10 is Recharts' own.
			offset={run && unit === "carats" ? 30 : 10}
			isAnimationActive={false}
		/>
	)

	// A banner's dot keeps its own click (its row, see selectHandler); the rest of the plot picks a day.
	const pickAt = onPickDay
		? (_: unknown, event: React.MouseEvent<Element>) => {
				onPickDay(vertexUnderPointer(lineData, event, start, end), { x: event.clientX, y: event.clientY })
		  }
		: undefined
	const pickedLine = pickedDay !== null && <ReferenceLine x={pickedDay} stroke="var(--color-gray-200)" strokeWidth={1.5} />

	return (
		<div
			// The marker Recharts draws at the nearest vertex lands a pixel or two
			// from a banner's dot, often under the pointer. Taking the pointer, it
			// would end the dot's hover the moment it was drawn.
			className={`px-1 pb-2 [&_.recharts-active-dot]:pointer-events-none ${onPickDay ? "[&_.recharts-surface]:cursor-pointer" : ""} data-pointer:[&_*]:outline-none`}
			// Recharts lets the keyboard into the chart, so a click also focuses it, and
			// the browser rings whatever was clicked: a box round the area under the
			// line. The ring is for the keyboard only.
			onPointerDown={(event) => {
				setTouch(event.pointerType === "touch")
				event.currentTarget.dataset.pointer = ""
			}}
			onKeyUp={(event) => delete event.currentTarget.dataset.pointer}
			// A dot that a zoom removes from under the pointer never reports it leaving,
			// and its readout stuck to every other day (a team report, 2026-12-28). So
			// the plot checks too: a pointer that is on no dot hovers none.
			onMouseMove={(event) => {
				if (!(event.target as Element).closest("[data-forecast-dot]")) setHovered(null)
			}}
		>
			{/* ResponsiveContainer fills this box, so its height is the chart's. */}
			<BeforeChange on={unit} look={beforeTurn}>
			{!bookSeries && <div ref={plotBox} className="relative h-[190px] sm:h-[240px]">
				<ResponsiveContainer width="100%" height="100%">
					{unit === "carats" ? (
						<ComposedChart
							data={lineData}
							// The strips' hover line follows this chart's, and this one theirs.
							syncId={syncId}
							margin={PLOT_MARGIN}
							onClick={pickAt}
						>
							<defs>
								<linearGradient id={`${gradientId}-stroke`} x1="0" y1="0" x2="0" y2="1">
									<stop offset={zeroOffset} style={{ stopColor: "var(--color-brand)" }} />
									<stop offset={zeroOffset} style={{ stopColor: "var(--color-pull-over)" }} />
								</linearGradient>
								<linearGradient id={`${gradientId}-fill`} x1="0" y1="0" x2="0" y2="1">
									<stop offset={zeroOffset} style={{ stopColor: "var(--color-brand)", stopOpacity: 0.1 }} />
									<stop offset={zeroOffset} style={{ stopColor: "var(--color-pull-over)", stopOpacity: 0.1 }} />
								</linearGradient>
							</defs>
							<CartesianGrid vertical={false} stroke="var(--color-gray-700)" />
							<XAxis
								dataKey="t"
								type="number"
								scale="time"
								domain={[start, end]}
								{...dates}
								minTickGap={28}
								tick={AXIS_TICK}
								axisLine={false}
								tickLine={false}
							/>
							<YAxis
								domain={[caratTicks[0], caratTicks[caratTicks.length - 1]]}
								ticks={caratTicks}
								// The wash under the line reaches down to zero, off the plot when it starts higher.
								allowDataOverflow={caratTicks[0] > 0}
								tickFormatter={compactCarats}
								tick={AXIS_TICK}
								axisLine={false}
								tickLine={false}
								width={Y_AXIS_WIDTH}
							/>
							{events && <ForecastEventMarks events={events} />}
							<ReferenceLine className="forecast-height" y={0} stroke="var(--color-gray-500)" />
							{showCaratPity && (
								<ReferenceLine
									className="forecast-height"
									y={pityCarats}
									stroke="var(--color-gray-400)"
									label={{ value: pityLabel, position: "insideBottomLeft", fill: "var(--color-gray-400)", fontSize: 11 }}
								/>
							)}
							{pickedLine}
							{tooltip}
							<Area
								type="linear"
								dataKey="value"
								name="Free carats"
								// One stack: the paid band sits on top of this area, so its
								// top edge is the total. Recharts stacks in order, from 0.
								stackId={hasPaid ? "carats" : undefined}
								baseValue={0}
								stroke={`url(#${gradientId}-stroke)`}
								strokeWidth={2}
								fill={`url(#${gradientId}-fill)`}
								isAnimationActive={animate}
								animationDuration={900}
								onAnimationEnd={entered}
								dot={(props: { cx?: number; cy?: number; index?: number; payload?: LineDatum }) => hasDot(props) && (
									// A step-up's dot rides the paid band instead (below), unless
									// there is no band to ride.
									<LineDot key={`dot-${props.index}`} {...props} onSelect={select} onHover={setHovered} skipStepUps={hasPaid} />
								)}
								activeDot={hovered ? false : { r: 5, stroke: "var(--card-fill)", strokeWidth: 2, fill: "var(--color-brand)" }}
							/>
							{hasPaid && (
								// Grey on purpose: the free layer wears each theme's brand
								// colour (gold, blue, green, red, purple across the twelve),
								// so any second hue clashes with one of them. A neutral reads
								// as the secondary balance on all of them.
								<Area
									type="linear"
									dataKey="paid"
									name="Paid carats"
									stackId="carats"
									stroke="var(--color-gray-400)"
									strokeWidth={1.5}
									fill="var(--color-gray-400)"
									fillOpacity={0.16}
									isAnimationActive={animate}
									animationDuration={900}
									dot={(props: { cx?: number; cy?: number; index?: number; payload?: LineDatum }) => hasDot(props) && (
										<StepUpDot key={`paid-dot-${props.index}`} {...props} onSelect={select} onHover={setHovered} />
									)}
									activeDot={hovered ? false : { r: 4, stroke: "var(--card-fill)", strokeWidth: 2, fill: "var(--color-gray-400)" }}
								/>
							)}
							{caratLeaders.map((leader) => (
								<ReferenceLine
									key={`leader-${leader.key}`}
									segment={[leader.from, leader.to]}
									stroke={leader.color}
									strokeWidth={1.5}
									strokeDasharray="4 3"
									strokeOpacity={0.6}
								/>
							))}
							{/* The dots of banners charged early, at their rows' numbers above
							    the line (see caratForecast's module note). An invisible line
							    whose only values are those dots, so they sit on the chart's
							    own scale; every other vertex has no value and draws nothing. */}
							<Line
								type="linear"
								dataKey="float"
								stroke="none"
								legendType="none"
								isAnimationActive={false}
								activeDot={false}
								dot={(props: { cx?: number; cy?: number; index?: number; payload?: LineDatum }) => hasDot(props) && (
									props.payload?.marker?.stepUp && hasPaid ? (
										<StepUpDot key={`float-${props.index}`} {...props} onSelect={select} onHover={setHovered} floating />
									) : (
										<LineDot key={`float-${props.index}`} {...props} onSelect={select} onHover={setHovered} skipStepUps={false} floating />
									)
								)}
							/>
							{/* The one direct label: where the line ends up. */}
							<EndFigure {...endFigure} />
							{motion && !run && !animate && <MovingForecast motion={motion} describe={describe} figure={endFigure} />}
							{motion && run && (
								<RunningForecast
									motion={motion} run={run} describe={describe} figure={endFigure} entered={!animate}
									hovered={hovered && "value" in hovered ? hovered : null} markers={markers}
								/>
							)}
							{showCounts && (
								<CaratCountLabels
									{...endFigure}
									pity={showCaratPity ? { value: pityCarats, label: pityLabel } : null}
								/>
							)}
						</ComposedChart>
					) : shards ? (
						<ComposedChart data={shards.data} syncId={syncId} margin={PLOT_MARGIN} onClick={pickAt}>
							<defs>
								<linearGradient id={`${gradientId}-ssr`} x1="0" y1="0" x2="0" y2="1">
									<stop offset={offsetOfZero(shards.low, shards.top)} style={{ stopColor: "var(--color-series-ssr)" }} />
									<stop offset={offsetOfZero(shards.low, shards.top)} style={{ stopColor: "var(--color-pull-over)" }} />
								</linearGradient>
							</defs>
							<CartesianGrid vertical={false} stroke="var(--color-gray-700)" />
							<XAxis
								dataKey="t"
								type="number"
								scale="time"
								domain={[start, end]}
								{...dates}
								minTickGap={28}
								tick={AXIS_TICK}
								axisLine={false}
								tickLine={false}
							/>
							<YAxis
								domain={[shardTicks[0], shardTicks[shardTicks.length - 1]]}
								ticks={shardTicks}
								tick={AXIS_TICK}
								axisLine={false}
								tickLine={false}
								width={Y_AXIS_WIDTH}
							/>
							{events && <ForecastEventMarks events={events} />}
							{shardTicks[0] <= 0 && <ReferenceLine y={0} stroke="var(--color-gray-500)" />}
							{pickedLine}
							{tooltip}
							<Line
								type="stepAfter"
								dataKey="ssrHeight"
								name="SSR crystals"
								// The gradient only where part of the line is below zero: a browser
								// paints nothing with one on a line that is level all the way.
								stroke={shards.low < 0 ? `url(#${gradientId}-ssr)` : "var(--color-series-ssr)"}
								strokeWidth={2}
								isAnimationActive={animate}
								animationDuration={900}
								onAnimationEnd={entered}
								dot={(props: { cx?: number; cy?: number; index?: number; payload?: ShardDatum }) => (
									<ShardDot key={`ssr-${props.index}`} {...props} onSelect={select} onHover={setHovered} />
								)}
								activeDot={hovered ? false : { r: 5, stroke: "var(--card-fill)", strokeWidth: 2, fill: "var(--color-series-ssr)" }}
							/>
							{shards.leaders.map((leader) => (
								<ReferenceLine
									key={`leader-${leader.key}`}
									segment={[leader.from, leader.to]}
									stroke="var(--color-series-ssr)"
									strokeWidth={1.5}
									strokeDasharray="4 3"
									strokeOpacity={0.6}
								/>
							))}
							{/* A banner charged early: its row's crystals, floating above the line. */}
							<Line
								type="linear"
								dataKey="float"
								stroke="none"
								legendType="none"
								isAnimationActive={false}
								activeDot={false}
								dot={(props: { cx?: number; cy?: number; index?: number; payload?: ShardDatum }) => (
									<ShardDot key={`float-${props.index}`} {...props} onSelect={select} onHover={setHovered} floating />
								)}
							/>
							<EndFigure
								lineData={shards.drawn}
								hasPaid={false}
								last={shards.last}
								dots={shards.dots}
								text={shards.lastText}
								labelBelow={peaksNearEnd(shards.drawn, shards.last.value)}
							/>
						</ComposedChart>
					) : (
						<ComposedChart data={pullData} margin={PLOT_MARGIN} onClick={pickAt}>
							<CartesianGrid vertical={false} stroke="var(--color-gray-700)" />
							<XAxis
								dataKey="t"
								type="number"
								scale="time"
								domain={[start, end]}
								{...dates}
								minTickGap={28}
								tick={AXIS_TICK}
								axisLine={false}
								tickLine={false}
							/>
							<YAxis
								domain={[pullTicks[0], pullTicks[pullTicks.length - 1]]}
								ticks={pullTicks}
								tick={AXIS_TICK}
								axisLine={false}
								tickLine={false}
								width={Y_AXIS_WIDTH}
							/>
							{events && <ForecastEventMarks events={events} />}
							<ReferenceLine
								className="forecast-height"
								y={pityPulls}
								stroke="var(--color-gray-400)"
								label={{ value: pityLabel, position: "insideBottomLeft", fill: "var(--color-gray-400)", fontSize: 11 }}
							/>
							{pickedLine}
							{tooltip}
							{(["support", "uma"] as const).map((line) => (
								<Line
									key={line}
									type="linear"
									dataKey={line}
									name={LINE_LABEL[line]}
									stroke={LINE_COLOR[line]}
									strokeWidth={2}
									isAnimationActive={animate}
									animationDuration={900}
									onAnimationEnd={entered}
									dot={(props: { cx?: number; cy?: number; index?: number; payload?: PullDatum }) => (
										<PullDot key={`${line}-${props.index}`} {...props} line={line} onSelect={select} onHover={setHovered} />
									)}
									activeDot={hovered ? false : { r: 4, stroke: "var(--card-fill)", strokeWidth: 2, fill: LINE_COLOR[line] }}
								/>
							))}
							{pullLeaders.map((leader) => (
								<ReferenceLine
									key={`leader-${leader.key}`}
									segment={[leader.from, leader.to]}
									stroke={leader.color}
									strokeWidth={1.5}
									strokeDasharray="4 3"
									strokeOpacity={0.6}
								/>
							))}
							{/* A banner charged early: its row's pulls, floating above its line
							    (the carats view's float series, for the pulls lines). */}
							<Line
								type="linear"
								dataKey="floatPulls"
								stroke="none"
								legendType="none"
								isAnimationActive={false}
								activeDot={false}
								dot={(props: { cx?: number; cy?: number; index?: number; payload?: PullDatum }) => (
									<PullDot
										key={`float-${props.index}`}
										{...props}
										line={props.payload?.kind ?? "uma"}
										onSelect={select}
										onHover={setHovered}
										floating
									/>
								)}
							/>
							{endLabelsFit &&
								(["uma", "support"] as const).map((line) => (
									<ReferenceDot
										key={`end-${line}`}
										x={lastPull.t}
										y={lastPull[line]}
										r={0}
										label={{
											value: `${line === "uma" ? "Uma" : "Support"} ${lastPull[line]}`,
											position: "insideBottomRight",
											offset: 8,
											fill: "var(--color-gray-200)",
											fontSize: 11,
											fontWeight: 600,
										}}
									/>
								))}
						</ComposedChart>
					)}
				</ResponsiveContainer>
				{/* Where carats turn into pulls (motion/max/forecastTurn.ts). Empty otherwise. */}
				<div aria-hidden="true" className="forecast-turn pointer-events-none absolute inset-0 overflow-hidden" />
			</div>}
			</BeforeChange>

			{showTickets && unit === "carats" && (
				<ForecastStrips
					// A ticket this plan never holds gets no chart.
					strips={TICKET_STRIPS.filter((strip) => lineData.some((row) => strip.height(row) > 0))}
					data={lineData}
					start={start}
					end={end}
					syncId={syncId}
					hovered={hovered && "umaTickets" in hovered ? hovered : null}
					animate={animate}
					onPick={pickAt}
					pickedDay={pickedDay}
				/>
			)}
			{shards && (
				<ForecastStrips
					strips={SR_STRIP}
					data={shards.data}
					start={start}
					end={end}
					syncId={syncId}
					hovered={hovered && "srHeight" in hovered ? hovered : null}
					animate={animate}
					onPick={pickAt}
					pickedDay={pickedDay}
				/>
			)}
			{bookSeries && (
				<ForecastStrips
					strips={BOOK_STRIPS}
					data={bookSeries}
					start={start}
					end={end}
					syncId={syncId}
					hovered={null}
					animate={animate}
					onPick={pickAt}
					pickedDay={pickedDay}
					alone={{
						dates, events, zoomed, onEntered: entered,
						dayOf: ({ t }) => vertexDate(t),
						eventsAt: ({ t }) => (events ? eventsOn(events, bookSeries, t) : []),
					}}
				/>
			)}

			{/* The table view, for screen readers: every banner's numbers in order.
			    Sighted readers have the planner rows, which carry the same. */}
			<ul className="sr-only">
				{shards && markers.map((m) => m.crystals && (
					<li key={`${m.index}-${m.t}`}>
						{bannerName(m)}, {isCounted(m) ? `counted to ${markerDate(m)}` : `ends ${formatDate(endDateOf(m))}`}:{" "}
						{formatSsr(m.crystals.before, shardsPerCrystal)}, {m.excluded ? "left out of the projection" : crystalsTaken(m.crystals, shardsPerCrystal)}
					</li>
				))}
				{bookSeries && HINT_BOOKS_SHOWN.map(({ index, ...kind }) => {
					const [first, last] = [bookSeries[0], bookSeries[bookSeries.length - 1]]
					return (
						<li key={kind.held}>
							{kind.label}: {formatCarats(first.books[index])} on {vertexDate(first.t)}, {formatCarats(last.books[index])} by {vertexDate(last.t)}
						</li>
					)
				})}
				{!shards && !bookSeries && markers.map((m) => (
					<li key={`${m.index}-${m.t}`}>
						{bannerName(m)}, {isCounted(m) ? `counted to ${markerDate(m)}` : `ends ${formatDate(endDateOf(m))}`}: {rowCarats(m.before)} free carats
						available
						{m.excluded ? ", left out of the projection" : `, ${rowCarats(m.after)} left after its pulls`}
						{!m.excluded && m.paidBefore - m.paidAfter > 0
							? `; ${formatCarats(m.paidBefore - m.paidAfter)} paid carats spent, ${rowCarats(m.paidAfter)} left`
							: ""}
						{m.chargedEarly
							? `; its pulls come off on ${formatDate(new Date(m.chargedEarly.t).toISOString())}, when ${bannerName({ index: m.chargedEarly.by })} ${isCounted({ index: m.chargedEarly.by }) ? "is counted" : "ends"}`
							: ""}
					</li>
				))}
				{/* A race pays no books, so a skipped one is nothing to say there. */}
				{!bookSeries && skipMarkers.map((s) => (
					<li key={`skip-${s.kind}-${s.t}`}>
						Skipping {s.name}, {formatDate(new Date(s.t).toISOString())}: its rewards are not counted
					</li>
				))}
				{events?.map((event) => (
					<li key={event.key}>
						{event.name}, {formatDate(new Date(event.from).toISOString())}
						{event.kind !== "scenario" && ` to ${formatDate(new Date(event.to).toISOString())}`}
					</li>
				))}
			</ul>
		</div>
	)
}

/** Where zero falls between a shape's top and bottom, as its gradient's offset: everything under it is below zero. */
const offsetOfZero = (low: number, high: number) => (high <= 0 ? 0 : low >= 0 ? 1 : high / (high - low))

/** A banner's dot, at the value it is drawn at. */
interface PlotDot {
	t: number
	value: number
	marker: ForecastMarker
}

interface EndFigureProps {
	/** The line's corners, as it is drawn. */
	lineData: readonly { t: number; value: number; paid: number }[]
	hasPaid: boolean
	dots: readonly PlotDot[]
	/** The line's last point, whose own figure is written beside it. */
	last: { t: number; value: number }
	/** That figure, in words. */
	text: string
	/** That figure goes under the line first, not over it. */
	labelBelow: boolean
}

/** Where the plot's data falls in pixels, through Recharts' own scales; null until it has measured itself. */
function usePlotPixels({ lineData, hasPaid, dots: drawnDots, last, text, labelBelow }: EndFigureProps) {
	const xScale = useXAxisScale()
	const yScale = useYAxisScale()
	const plot = usePlotArea()
	return useMemo(() => {
		if (!xScale || !yScale || !plot) return null
		const px = (t: number, value: number) => ({ x: xScale(t) ?? NaN, y: yScale(value) ?? NaN })
		const lines: PixelLine[] = [lineData.map((d) => px(d.t, d.value))]
		if (hasPaid) lines.push(lineData.map((d) => px(d.t, d.value + d.paid)))
		const dots = drawnDots.flatMap(({ t, value, marker }) => {
			const at = px(t, value)
			return Number.isFinite(at.x) && Number.isFinite(at.y) ? [{ ...at, marker }] : []
		})
		const area: Box = { x0: plot.x, y0: plot.y, x1: plot.x + plot.width, y1: plot.y + plot.height }
		const endLabel = placeEndLabel(text, px(last.t, last.value), lines[0], lines[1] ?? null, dots, area, labelBelow)
		return { px, plot, lines, dots, endLabel }
	}, [xScale, yScale, plot, lineData, hasPaid, drawnDots, last, text, labelBelow])
}

/** A label's halo in the card's colour, which keeps it readable where it has to cross a line or the grid. */
const LABEL_STYLE: React.CSSProperties = {
	fill: "var(--color-gray-200)",
	stroke: "var(--card-fill)",
	strokeWidth: 3,
	strokeLinejoin: "round",
	paintOrder: "stroke",
	fontVariantNumeric: "tabular-nums",
}

/** The figure at the line's end, written where no line runs through them (placeEndLabel). */
const EndFigure: React.FC<EndFigureProps> = (props) => {
	const label = usePlotPixels(props)?.endLabel
	if (!label) return null
	return (
		<ZIndexLayer zIndex={DefaultZIndexes.label}>
			<text
				className="forecast-end pointer-events-none"
				x={label.x}
				y={label.y}
				textAnchor="end"
				fontSize={END_LABEL_FONT_SIZE}
				fontWeight={600}
				style={LABEL_STYLE}
			>
				{props.text}
			</text>
		</ZIndexLayer>
	)
}

/** What the bend is told of the chart, all but what only Recharts knows: the plot's place in pixels. */
type DrawnShape = Omit<ForecastShape, "area" | "figure">

/** The dots as LineDot and StepUpDot draw them, each named by its date, so one banner's is found again after an edit. */
function bendingDots(rows: readonly LineDatum[], paidBand: boolean): ForecastDot[] {
	const onDate = new Map<string, number>()
	return rows.flatMap((row) => {
		const { marker, skip } = row
		if (!marker && !skip) return []
		const kind = `${skip ? "skip" : "banner"}-${row.t}`
		const position = onDate.get(kind) ?? 0
		onDate.set(kind, position + 1)
		const key = `${kind}-${position}`
		if (!marker) return [{ key, t: row.t, value: row.value, fill: "var(--color-pull-over)", ring: "var(--card-fill)", short: false }]
		const color = marker.stepUp && paidBand ? "var(--color-step-up)" : lineDotColor(marker)
		return [{
			key, t: row.t, value: dotValue(row, marker, paidBand),
			fill: marker.excluded ? "var(--card-fill)" : color,
			ring: marker.excluded ? color : "var(--card-fill)",
			short: isShort(marker),
		}]
	})
}

interface MovingForecastProps {
	motion: Awaited<ReturnType<typeof loadForecastMotion>>
	/** The chart in carats and dates. */
	describe: () => DrawnShape
	figure: EndFigureProps
}

/**
 * Where the bend draws, by itself: a <g> over a chart that has drawn itself in, so
 * until then an edit lands at once.
 */
const MovingForecast: React.FC<MovingForecastProps> = (props) => {
	const [isReady, setIsReady] = useState(false)
	// State, not a ref: a layer's children are on the page a moment after its first effects run.
	const [host, setHost] = useState<SVGGElement | null>(null)
	// Once the browser has nothing to do: a layer has Recharts go over the whole chart again.
	useEffect(() => whenIdle(() => startTransition(() => setIsReady(true))), [])
	return isReady && (
		<ZIndexLayer zIndex={DefaultZIndexes.label}>
			<g ref={setHost} className="pointer-events-none" aria-hidden="true" />
			{host && <BendingLine {...props} host={host} />}
		</ZIndexLayer>
	)
}

/** Hands each new shape of the chart to the bend, in a layout effect: the new line is never painted before it bends. */
function useBend({ motion: { createBend }, describe, figure, host }: MovingForecastProps & { host: SVGGElement }, plays = true): ForecastShape | null {
	const pixels = usePlotPixels(figure)
	const drawn = useMemo(() => describe(), [describe])
	const shape = useMemo<ForecastShape | null>(
		() => (pixels ? { ...drawn, area: pixels.plot, figure: pixels.endLabel } : null),
		[drawn, pixels]
	)
	const bend = useRef<ForecastBend | null>(null)
	useLayoutEffect(() => {
		const made = createBend(host)
		bend.current = made
		return () => {
			made.stop()
			bend.current = null
		}
	}, [createBend, host])
	useLayoutEffect(() => {
		if (shape) bend.current?.to(shape, plays)
	}, [host, shape, plays])
	return shape
}

const BendingLine: React.FC<MovingForecastProps & { host: SVGGElement }> = (props) => {
	useBend(props)
	return null
}

interface RunningForecastProps extends MovingForecastProps {
	run: Awaited<ReturnType<typeof loadForecastRun>>
	/** The chart has drawn itself in; until then an edit lands at once. */
	entered: boolean
	/** The dot the pointer is on, whose own row the readout shows. */
	hovered: LineDatum | null
	markers: readonly ForecastMarker[]
}

/**
 * MovingForecast on Max, where an uma runs the line (motion/max/runner.ts) and then
 * stands where the readout is. It is there from the chart's first draw, to clear the
 * way for her; the rest is made ready after the chart is painted.
 */
const RunningForecast: React.FC<RunningForecastProps> = (props) => {
	const { clearTheWay } = props.run
	const mark = useRef<SVGGElement>(null)
	const [isReady, setIsReady] = useState(false)
	const [host, setHost] = useState<SVGGElement | null>(null)
	useLayoutEffect(() => clearTheWay(mark.current!.ownerSVGElement!), [clearTheWay])
	useEffect(() => whenIdle(() => startTransition(() => setIsReady(true))), [])
	return (
		<>
			<g ref={mark} />
			{isReady && (
				<ZIndexLayer zIndex={DefaultZIndexes.label}>
					<g ref={setHost} className="pointer-events-none" aria-hidden="true" />
					{host && <RunningLine {...props} host={host} />}
				</ZIndexLayer>
			)}
		</>
	)
}

const RunningLine: React.FC<RunningForecastProps & { host: SVGGElement }> = (props) => {
	const { run: { ForecastRunner }, host, hovered, entered, markers } = props
	const shape = useBend(props, entered)
	const reading = useIsTooltipActive()
	const row = useActiveTooltipDataPoints<LineDatum>()?.[0]
	const band = shape?.band ?? false
	const at = useMemo(() => {
		const datum = hovered ?? row
		if (!reading || !datum) return null
		return { t: datum.t, value: hovered?.marker ? dotValue(hovered, hovered.marker, band) : datum.value }
	}, [reading, row, hovered, band])
	const chart = useMemo(() => host.closest<HTMLElement>(".recharts-wrapper"), [host])
	return chart && shape && <ForecastRunner chart={chart} shape={shape} at={at} bends={entered} markers={markers} />
}

/**
 * THE CARAT COUNTS LAYER (a player's request, 2026-11-25: "it would be nice if
 * we could see crystal count ... instead of manually checking everything").
 * Off until the viewer checks it, like every layer added after the chart's
 * first release (owner, 2026-10-19).
 *
 * Each banner's dot gets the number its hover readout leads with: the free
 * carats on hand when it ends, or a step-up's paid carats. Where the labels go
 * is utils/forecastLabels.ts, a pure function of pixel positions; this only
 * turns the plot's data into pixels through Recharts' own scales (so a label
 * sits on the dot the series drew) and draws the result. A dot whose number
 * has nowhere clear to go gets none, rather than a pile of overlapping
 * numbers; the readout still has it.
 *
 * Rendered as a child of the chart, inside its SVG, which Recharts 3 allows
 * for any component that reads the chart through its hooks.
 */
const CaratCountLabels: React.FC<EndFigureProps & {
	/** The pity line and its label, when drawn, kept clear too. */
	pity: { value: number; label: string } | null
}> = ({ pity, ...props }) => {
	const pixels = usePlotPixels(props)
	const placed = useMemo(() => {
		if (!pixels) return []
		const { px, plot, lines, dots, endLabel } = pixels
		const texts = new Map<number, string>()
		const points: LabelPoint[] = dots.map(({ x, y, marker }) => {
			const text = formatLabelCarats(shownCarats(marker.stepUp ? marker.paidBefore : marker.before))
			texts.set(marker.index, text)
			return { key: marker.index, x, y, text }
		})
		const reserved: Box[] = [endLabel.box]
		// The pity label: "insideBottomLeft" of its line, 11px type.
		if (pity) {
			const { y } = px(props.last.t, pity.value)
			if (Number.isFinite(y)) {
				reserved.push({ x0: plot.x, y0: y - 18, x1: plot.x + 10 + estimateTextWidth(pity.label, 11), y1: y + 2 })
			}
		}
		// The plot, plus most of the 20px right margin so the last dots can use it.
		const bounds: Box = { x0: plot.x, y0: plot.y, x1: plot.x + plot.width + 16, y1: plot.y + plot.height }
		return placeForecastLabels(points, lines, reserved, bounds).map((label) => ({
			...label,
			text: texts.get(label.key as number) ?? "",
		}))
	}, [pixels, props.last.t, pity])

	return (
		// Over the lines, or a halo that has to cross one is drawn under it.
		<ZIndexLayer zIndex={DefaultZIndexes.label}>
			{/* Out of the pointer's way: the dots underneath keep their hover. */}
			<g className="forecast-counts pointer-events-none" aria-hidden="true">
				{placed.map((label) => (
					<text
						key={label.key}
						x={label.x}
						y={label.y}
						textAnchor={label.anchor}
						fontSize={LABEL_FONT_SIZE}
						fontWeight={600}
						style={LABEL_STYLE}
					>
						{label.text}
					</text>
				))}
			</g>
		</ZIndexLayer>
	)
}

const isTurn = (from: ForecastUnit, to: ForecastUnit) => (from === "carats" && to === "pulls") || (from === "pulls" && to === "carats")

/** What is held at an instant, of something that comes in whole: the last vertex at or before it. */
function heldAt<P extends { t: number }>(points: readonly P[], t: number): P {
	let held = points[0]
	for (const point of points) {
		if (point.t > t) break
		held = point
	}
	return held
}

/**
 * Rows with a vertex added for each skipped event, after every vertex at or
 * before its instant, so it never splits a banner's arrival from its drop.
 */
function withSkips<R extends { t: number }>(
	rows: readonly R[],
	skips: SkipMarker[],
	make: (skip: SkipMarker) => R
): R[] {
	const out = [...rows]
	for (const skip of skips) {
		const i = out.findIndex((r) => r.t > skip.t)
		out.splice(i === -1 ? out.length : i, 0, make(skip))
	}
	return out
}

/** A dot's row, handed to the readout while the pointer is on the dot. */
type HoverDatum = LineDatum | PullDatum | ShardDatum
type OnHover = (datum: HoverDatum | null) => void

/**
 * What every dot's group carries for the readout: entering its hit area shows
 * its row, leaving hands the choice back to Recharts.
 */
const hoverProps = (datum: HoverDatum, onHover: OnHover) => ({
	// The same in the carats and the pulls view, where a turn finds it again (motion/max/forecastTurn.ts).
	"data-forecast-dot": ("marker" in datum ? datum.marker?.index : undefined) ?? ("bar" in datum ? datum.bar?.marker.index : undefined) ?? `skip-${datum.t}`,
	onMouseEnter: () => onHover(datum),
	onMouseLeave: () => onHover(null),
})

/** A dot's click goes to its row, and stops there: the plot under it would pick the day too. */
const selectHandler = (marker: ForecastMarker, onSelect: (marker: ForecastMarker) => void) => (event: React.MouseEvent) => {
	event.stopPropagation()
	onSelect(marker)
}

/** A banner's dot, clickable, with a 24px target round its 9px. Hollow when the row is left out of the projection. */
const BannerDot: React.FC<{
	cx: number
	cy: number
	datum: HoverDatum
	marker: ForecastMarker
	color: string
	onSelect: (marker: ForecastMarker) => void
	onHover: OnHover
}> = ({ cx, cy, datum, marker, color, onSelect, onHover }) => (
	<g className="cursor-pointer" onClick={selectHandler(marker, onSelect)} {...hoverProps(datum, onHover)}>
		<circle cx={cx} cy={cy} r={12} fill="transparent" />
		<circle
			cx={cx}
			cy={cy}
			r={4.5}
			strokeWidth={2}
			style={{
				stroke: marker.excluded ? color : "var(--card-fill)",
				fill: marker.excluded ? "var(--card-fill)" : color,
			}}
		/>
	</g>
)

/** The red dot for a skipped PvP event, on whichever line it sits. */
const SkipDot: React.FC<{ cx: number; cy: number; datum: HoverDatum; onHover: OnHover }> = ({ cx, cy, datum, onHover }) => (
	// Its readout opens anywhere on the drawn dot. No wider ring, unlike a
	// banner's: a skip often falls a few pixels from a banner's end, and a
	// ring drawn over that banner's dot took its hover and its click (seen on
	// a plan skipping every PvP event, 2026-11-25).
	<g {...hoverProps(datum, onHover)}>
		{/* Red, the over-budget token: a skip is rewards left on the table, and the
		    token follows the theme and colorblind mode like the rest. */}
		<circle cx={cx} cy={cy} r={4.5} strokeWidth={2} style={{ stroke: "var(--card-fill)", fill: "var(--color-pull-over)" }} />
	</g>
)

/**
 * A dot on a pulls line: a banner's, on its own kind's line only (clickable),
 * or a skipped event's (red, on both lines).
 */
const PullDot: React.FC<{
	cx?: number
	cy?: number
	payload?: PullDatum
	line: PullLine
	onSelect: (marker: ForecastMarker) => void
	onHover: OnHover
	/** Draw only the dots of banners charged early (the float series), or only the rest. */
	floating?: boolean
}> = ({ cx, cy, payload, line, onSelect, onHover, floating = false }) => {
	if (cx === undefined || cy === undefined || !payload) return <g />
	if (payload.skip) return floating ? <g /> : <SkipDot cx={cx} cy={cy} datum={payload} onHover={onHover} />
	if (!payload.bar || payload.kind !== line) return <g />
	const { marker } = payload.bar
	if (Boolean(marker.chargedEarly) !== floating) return <g />
	return <BannerDot cx={cx} cy={cy} datum={payload} marker={marker} color={LINE_COLOR[line]} onSelect={onSelect} onHover={onHover} />
}

/**
 * A step-up's dot, on the paid band's top edge: a step-up spends paid carats
 * only, so that is the edge it moves. In the step-up purple the planner row's
 * type tile wears (`--color-step-up`, which every theme and colorblind mode
 * set), clickable like every banner's dot.
 */
const StepUpDot: React.FC<{
	cx?: number
	cy?: number
	payload?: LineDatum
	onSelect: (marker: ForecastMarker) => void
	onHover: OnHover
	/** Draw only the dots of banners charged early (the float series), or only the rest. */
	floating?: boolean
}> = ({ cx, cy, payload, onSelect, onHover, floating = false }) => {
	const marker = payload?.marker
	if (cx === undefined || cy === undefined || !payload || !marker?.stepUp) return <g />
	if (Boolean(marker.chargedEarly) !== floating) return <g />
	return <BannerDot cx={cx} cy={cy} datum={payload} marker={marker} color="var(--color-step-up)" onSelect={onSelect} onHover={onHover} />
}

/**
 * Whether a vertex of the carat line has a dot at all. There is one for every day, and
 * an empty <g> for each of them was a good part of what drawing the chart costs.
 */
const hasDot = ({ payload }: { payload?: LineDatum }) => Boolean(payload?.marker || payload?.skip)

/** Its pulls take more carats than there are. */
const isShort = (marker: ForecastMarker) => marker.after < 0 && !marker.excluded
const lineDotColor = (marker: ForecastMarker) => (isShort(marker) ? "var(--color-pull-over)" : "var(--color-brand)")

/**
 * A dot on the line: a banner (clickable, with a hit area wider than the dot)
 * or a skipped PvP event (red). Every other vertex draws nothing.
 */
const LineDot: React.FC<{
	cx?: number
	cy?: number
	payload?: LineDatum
	onSelect: (marker: ForecastMarker) => void
	onHover: OnHover
	/** Leave step-ups to the paid band's StepUpDot. */
	skipStepUps: boolean
	/** Draw only the dots of banners charged early (the float series), or only the rest. */
	floating?: boolean
}> = ({ cx, cy, payload, onSelect, onHover, skipStepUps, floating = false }) => {
	if (cx === undefined || cy === undefined || !payload) return <g />
	if (payload.skip) return floating ? <g /> : <SkipDot cx={cx} cy={cy} datum={payload} onHover={onHover} />
	const marker = payload.marker
	if (!marker || (skipStepUps && marker.stepUp)) return <g />
	if (Boolean(marker.chargedEarly) !== floating) return <g />
	return <BannerDot cx={cx} cy={cy} datum={payload} marker={marker} color={lineDotColor(marker)} onSelect={onSelect} onHover={onHover} />
}

/**
 * A dot on the SSR line: a banner that takes crystals, or a skipped PvP event.
 */
const ShardDot: React.FC<{
	cx?: number
	cy?: number
	payload?: ShardDatum
	onSelect: (marker: ForecastMarker) => void
	onHover: OnHover
	/** Draw only the dots of banners charged early (the float series), or only the rest. */
	floating?: boolean
}> = ({ cx, cy, payload, onSelect, onHover, floating = false }) => {
	if (cx === undefined || cy === undefined || !payload) return <g />
	if (payload.skip) return floating ? <g /> : <SkipDot cx={cx} cy={cy} datum={payload} onHover={onHover} />
	const marker = payload.dot
	if (!marker || (payload.float !== undefined) !== floating) return <g />
	return <BannerDot cx={cx} cy={cy} datum={payload} marker={marker} color="var(--color-series-ssr)" onSelect={onSelect} onHover={onHover} />
}

/**
 * The date under a hovered vertex. A daily point is the end of a UTC day and
 * holds that day's rewards, so it is read in UTC: read locally, the end of Nov 2
 * says "Nov 3" east of Greenwich beside Nov 2's number. Any other vertex is a
 * banner's end or drop instant, read in local time like its row's "Ends" date.
 */
const vertexDate = (t: number) => {
	const at = new Date(t)
	return standsForUtcDay(at) ? formatUtcDay(at) : formatDate(at.toISOString())
}

/** A counted row's date: where its dot stands, which is the start of the line once the date it chose has passed. */
const markerDate = (marker: ForecastMarker) => formatDate(new Date(marker.t).toISOString())

/** "2 copies take 2 crystals, leaving 1": what a banner's reserved copies cost, at a crystal each. */
function crystalsTaken({ before, taken }: NonNullable<ForecastMarker["crystals"]>, shardsPerCrystal: number): string {
	const left = Math.floor(before / shardsPerCrystal) - taken
	return `${taken === 1 ? "1 copy takes 1 crystal" : `${taken} copies take ${taken} crystals`}, leaving ${left}`
}

// Only the fields of Recharts' tooltip props this readout reads.
type ForecastTooltipProps = {
	active?: boolean
	payload?: ReadonlyArray<{ payload?: unknown }>
	touch: boolean
	/** The plan holds paid carats: a day's readout lists both layers. */
	hasPaid: boolean
	pityPulls: number
	shardsPerCrystal: number
	bannerName: (marker: Pick<ForecastMarker, "index">) => string
	endDateOf: (marker: ForecastMarker) => string | null
	isCounted: (marker: Pick<ForecastMarker, "index">) => boolean
	/** What the Events layer has on at a vertex. */
	eventsAt: (t: number) => ForecastEvent[]
}

/** The hover readout. Recharts hands it the nearest vertex. */
const ForecastTooltip: React.FC<ForecastTooltipProps> = ({
	active,
	payload,
	touch,
	hasPaid,
	pityPulls,
	shardsPerCrystal,
	bannerName,
	endDateOf,
	isCounted,
	eventsAt,
}) => {
	const datum = payload?.[0]?.payload as (Partial<LineDatum> & Partial<PullDatum> & Partial<ShardDatum>) | undefined
	if (!active || !datum) return null
	const dateLine = (marker: ForecastMarker) =>
		isCounted(marker) ? `Counted to ${markerDate(marker)}` : `Ends ${formatDate(endDateOf(marker))}`
	const goHint = touch ? "Tap again to go to its row" : "Click to go to its row"

	let body: React.ReactNode
	if (datum.bar) {
		const { bar } = datum as { bar: PullBar }
		const short = pityPulls - bar.pulls
		body = (
			<>
				<div className="text-sm font-semibold text-gray-100 tabular-nums">{bar.pulls} pulls</div>
				<div className="font-medium text-gray-300">{bannerName(bar.marker)}</div>
				<div className="text-gray-400">{dateLine(bar.marker)}</div>
				<ChargedEarlyNote marker={bar.marker} what="pulls" bannerName={bannerName} isCounted={isCounted} />
				<div className="mt-1 text-gray-400 tabular-nums">
					{bar.breakdown.tickets} from tickets, {bar.breakdown.freeCaratPulls} from free carats,{" "}
					{bar.breakdown.paidPulls} from paid
				</div>
				<div className="text-gray-400">
					{bar.marker.excluded
						? "Left out of the projection"
						: short <= 0
						? `Enough for a ${pityPulls}-pull pity`
						: `${short} short of a ${pityPulls}-pull pity`}
				</div>
				<div className="mt-1 text-gray-500">{goHint}</div>
			</>
		)
	} else if (datum.marker) {
		body = (
			<>
				<MarkerReadout marker={datum.marker} name={bannerName(datum.marker)} dateLine={dateLine(datum.marker)} />
				<ChargedEarlyNote marker={datum.marker} what="pulls" bannerName={bannerName} isCounted={isCounted} />
				<div className="mt-1 text-gray-500">{goHint}</div>
			</>
		)
	} else if (datum.skip) {
		body = (
			<>
				<div className="text-sm font-semibold text-(--color-pull-over)">Skipped</div>
				<div className="font-medium text-gray-300">{datum.skip.name}</div>
				<div className="text-gray-400">
					{RACE_KIND_LABEL[datum.skip.kind] ?? "PvP event"}, {formatDate(new Date(datum.skip.t).toISOString())}
				</div>
				<div className="mt-1 text-gray-400">Its rewards aren't counted in your {datum.ssrShards === undefined ? "carats" : "shards"}.</div>
			</>
		)
	} else if (datum.dot?.crystals) {
		const { dot } = datum
		body = (
			<>
				<div className="text-sm font-semibold text-gray-100 tabular-nums">{formatSsr(datum.dot.crystals.before, shardsPerCrystal)}</div>
				<div className="font-medium text-gray-300">{bannerName(dot)}</div>
				<div className="text-gray-400">{dateLine(dot)}</div>
				<div className="mt-1 text-gray-400">
					{dot.excluded ? "Left out of the projection" : crystalsTaken(datum.dot.crystals, shardsPerCrystal)}
				</div>
				<ChargedEarlyNote marker={dot} what="crystals" bannerName={bannerName} isCounted={isCounted} />
				<div className="mt-1 text-gray-500">{goHint}</div>
			</>
		)
	} else if (datum.ssrShards !== undefined) {
		body = (
			<>
				<div className="text-sm font-semibold text-gray-100 tabular-nums">{formatSsr(datum.ssrShards, shardsPerCrystal)}</div>
				<div className="text-gray-400">{vertexDate(datum.t!)}</div>
			</>
		)
	} else if (datum.uma !== undefined && datum.support !== undefined) {
		// Values lead, labels follow, keyed by a short stroke of each line's
		// colour (dataviz: line keys, not boxes).
		body = (
			<>
				{(["uma", "support"] as const).map((line) => (
					<div key={line} className="flex items-center gap-2">
						<span className="h-0.5 w-3 shrink-0 rounded-full" style={{ background: LINE_COLOR[line] }} />
						<span className="text-sm font-semibold text-gray-100 tabular-nums">{datum[line]}</span>
						<span className="text-gray-400">{LINE_LABEL[line].toLowerCase()}</span>
					</div>
				))}
				<div className="text-gray-400">{vertexDate(datum.t!)}</div>
			</>
		)
	} else if (hasPaid) {
		// Values lead, labels follow, keyed by a short stroke of each layer.
		body = (
			<>
				{[
					{ key: "free", label: "free carats", value: datum.value ?? 0, color: "var(--color-brand)" },
					{ key: "paid", label: "paid carats", value: datum.paid ?? 0, color: "var(--color-gray-400)" },
				].map((row) => (
					<div key={row.key} className="flex items-center gap-2">
						<span className="h-0.5 w-3 shrink-0 rounded-full" style={{ background: row.color }} />
						<span className="text-sm font-semibold text-gray-100 tabular-nums">{formatCarats(row.value)}</span>
						<span className="text-gray-400">{row.label}</span>
					</div>
				))}
				<div className="text-gray-400">{vertexDate(datum.t!)}</div>
			</>
		)
	} else {
		body = (
			<>
				<div className="text-sm font-semibold text-gray-100 tabular-nums">
					{formatCarats(datum.value ?? 0)} carats
				</div>
				<div className="text-gray-400">{vertexDate(datum.t!)}</div>
			</>
		)
	}

	return (
		<div className="max-w-[15rem] rounded-md border border-edge bg-gray-800 px-3 py-2 text-xs shadow-lg">
			{body}
			{/* A skipped event's own readout names it already. */}
			{eventsAt(datum.t!).filter((event) => event.name !== datum.skip?.name).map((event, position) => (
				<div key={event.key} className={`font-medium text-gray-300 ${position === 0 ? "mt-1 border-t border-edge pt-1" : ""}`}>
					{event.name}
				</div>
			))}
		</div>
	)
}

/**
 * Why a dot floats above the line: the planner paid for this banner first,
 * so its pulls came off when the banner inside its window ended.
 */
const ChargedEarlyNote: React.FC<{
	marker: ForecastMarker
	what: "pulls" | "crystals"
	bannerName: (marker: Pick<ForecastMarker, "index">) => string
	isCounted: (marker: Pick<ForecastMarker, "index">) => boolean
}> = ({ marker, what, bannerName, isCounted }) => {
	if (!marker.chargedEarly) return null
	const { t, by } = marker.chargedEarly
	return (
		<div className="mt-1 text-gray-400">
			It started first, so its {what} come off on {formatDate(new Date(t).toISOString())}, when{" "}
			{bannerName({ index: by })} {isCounted({ index: by }) ? "is counted" : "ends"}.
		</div>
	)
}

const MarkerReadout: React.FC<{ marker: ForecastMarker; name: string; dateLine: string }> = ({
	marker,
	name,
	dateLine,
}) => {
	const spent = marker.before - marker.after
	const paidSpent = marker.paidBefore - marker.paidAfter
	if (marker.stepUp) {
		// A step-up's money is paid carats only, so that is what it leads with.
		return (
			<>
				<div className="text-sm font-semibold text-gray-100 tabular-nums">
					{rowCarats(marker.paidBefore)} paid carats
				</div>
				<div className="font-medium text-gray-300">{name}</div>
				<div className="text-gray-400">{dateLine}</div>
				<div className="mt-1 text-gray-400">
					{marker.excluded
						? "Left out of the projection"
						: paidSpent > 0 ? (
							<>
								{marker.paidLabel ?? "Steps"} spend {formatCarats(paidSpent)} paid,{" "}
								{marker.paidAfter < 0 ? (
									// Over-planned past the budget: the deficit is the message,
									// as on the step-up row itself.
									<span className="font-semibold text-(--color-pull-over)">
										short by {formatCarats(-shownCarats(marker.paidAfter))}
									</span>
								) : (
									<>leaving {rowCarats(marker.paidAfter)}</>
								)}
							</>
						) : (
							"No paid carats spent here"
						)}
				</div>
			</>
		)
	}
	return (
		<>
			<div className="text-sm font-semibold text-gray-100 tabular-nums">
				{rowCarats(marker.before)} carats
			</div>
			<div className="font-medium text-gray-300">{name}</div>
			<div className="text-gray-400">{dateLine}</div>
			{marker.excluded ? (
				<div className="mt-1 text-gray-400">Left out of the projection</div>
			) : spent > 0 ? (
				<div className="mt-1 text-gray-400">
					Pulls spend {formatCarats(spent)},{" "}
					{marker.after < 0 ? (
						<span className="font-semibold text-(--color-pull-over)">
							short by {formatCarats(-shownCarats(marker.after))}
						</span>
					) : (
						<>leaving {rowCarats(marker.after)}</>
					)}
				</div>
			) : (
				<div className="mt-1 text-gray-400">No free carats spent here</div>
			)}
			{!marker.excluded && paidSpent > 0 && (
				<div className="text-gray-400">
					and {formatCarats(paidSpent)} paid,{" "}
					{marker.paidAfter < 0 ? (
						<span className="font-semibold text-(--color-pull-over)">
							short by {formatCarats(-shownCarats(marker.paidAfter))}
						</span>
					) : (
						<>leaving {rowCarats(marker.paidAfter)}</>
					)}
				</div>
			)}
		</>
	)
}

// Memoised: the page re-renders for many reasons that change nothing here,
// and each re-render would redraw the whole Recharts tree. The parent keeps
// every prop stable (memoised data, useCallback'd functions) for this to hold.
export default memo(ForecastPlot)
