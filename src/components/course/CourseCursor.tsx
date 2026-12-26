/**
 * What the map draws where the reader is pointing (useCourseCursor.ts): on the
 * strip a line through the rows, on the track a dot, on both the phase's edge
 * lit, and beside the pointer the metre and what is there.
 *
 * Each piece listens to the cursor by itself, so a moving pointer re-renders
 * these and nothing else. None of them takes the pointer (a skill's bar under
 * the line still hovers) or any room (all absolute, over the drawing).
 */
import { useLayoutEffect, useRef, type CSSProperties } from "react"
import type { RaceCourse } from "../../types"
import { courseAt, formatMetres, metreToFraction, phaseBands, pointAtMetre, type CourseSpan, type LapRange, type Shape } from "../../utils/courseGeometry"
import { placeReadout, slideInside, type ReadoutBox } from "../../utils/courseReadout"
import { useCursor, type CourseCursor } from "./useCourseCursor"

const CURSOR = "var(--color-course-cursor)"

/** The phase under the cursor, or null. Changes only as the pointer crosses into another. */
function usePhaseUnderCursor(course: RaceCourse, cursor: CourseCursor): CourseSpan | null {
	const start = useCursor(cursor, (spot) => (spot ? courseAt(course, spot.metre).phase.start : null))
	return start === null ? null : phaseBands(course.distance).find((phase) => phase.start === start) ?? null
}

/** The metre in bold, then the names: "1,450m Mid-race · Corner 1 · Uphill 2%". */
function ReadoutWords({ course, metre, stacked = false }: { course: RaceCourse; metre: number; stacked?: boolean }) {
	const { names } = courseAt(course, metre)
	return (
		<>
			<b className="font-extrabold tabular-nums text-gray-100">{formatMetres(metre)}</b>
			{stacked ? names.map((name) => <span key={name}>{name}</span>) : <span>{names.join(" · ")}</span>}
		</>
	)
}

const CHIP = "pointer-events-none absolute z-30 border bg-gray-800 text-gray-200"

// ── The strip ───────────────────────────────────────────────────────────────

/** The phase's band ringed along its inside: lit, with nothing beside it covered or dimmed. */
export function StripPhaseEdge({ course, cursor, place, vertical }: {
	course: RaceCourse
	cursor: CourseCursor
	/** Where a stretch sits along the strip (CourseStrip's own `place`). */
	place: (start: number, end: number, distance: number, vertical: boolean) => CSSProperties
	vertical: boolean
}) {
	const phase = usePhaseUnderCursor(course, cursor)
	if (!phase) return null
	return (
		<div
			data-cursor="phase"
			className={`pointer-events-none absolute z-20 rounded-sm ${vertical ? "inset-x-0" : "inset-y-0"}`}
			style={{ ...place(phase.start, phase.end, course.distance, vertical), boxShadow: `inset 0 0 0 2px ${CURSOR}` }}
		/>
	)
}

/** The line through every row. Over the layer bars, under the words (z-10), like the marks' lines. */
export function StripCursorLine({ course, cursor, vertical }: { course: RaceCourse; cursor: CourseCursor; vertical: boolean }) {
	const metre = useCursor(cursor, (spot) => spot?.metre ?? null)
	if (metre === null) return null
	const at = `calc(${metreToFraction(metre, course.distance) * 100}% - 1px)`
	return (
		<div
			data-cursor="line"
			className={`pointer-events-none absolute z-[3] ${vertical ? "inset-x-0 h-0.5" : "inset-y-0 w-0.5"}`}
			// Thin edges either side, so it reads on every band's colour.
			style={{ ...(vertical ? { top: at } : { left: at }), background: CURSOR, boxShadow: "0 0 0 1px var(--color-course-edge)" }}
		/>
	)
}

/**
 * The strip's readout: on top of the line, among the marks' words above the
 * rows, so it never lies on a row being read. (Not on the metre ruler under
 * them: with the track above, the strip's foot is often below the screen's
 * edge while its phases are being pointed at.) Down the page it is in the
 * margin beside the line, one name to a row.
 */
export function StripReadout({ course, cursor, id, vertical }: { course: RaceCourse; cursor: CourseCursor; id: string; vertical: boolean }) {
	const metre = useCursor(cursor, (spot) => (spot?.by === id ? spot.metre : null))
	const ref = useRef<HTMLDivElement>(null)
	// Placed before the browser paints, by the chip's real width: it is only ever
	// here after a pointer has moved, so the prerender's "nothing is measured" holds.
	useLayoutEffect(() => {
		const chip = ref.current
		const track = chip?.parentElement
		if (!chip || !track || metre === null) return
		const fraction = metreToFraction(metre, course.distance)
		if (vertical) {
			chip.style.top = `${slideInside(fraction * track.clientHeight, chip.offsetHeight, 0, track.clientHeight)}px`
			return
		}
		// A phone's strip is wider than its scroller: keep to the part on screen.
		const scroller = track.closest("[data-strip-scroller]")?.getBoundingClientRect()
		const left = track.getBoundingClientRect().left
		const from = scroller ? Math.max(0, scroller.left - left + 4) : 0
		const to = scroller ? Math.min(track.clientWidth, scroller.right - left - 4) : track.clientWidth
		chip.style.left = `${slideInside(fraction * track.clientWidth, chip.offsetWidth, from, to)}px`
	}, [metre, course.distance, vertical])
	if (metre === null) return null
	return (
		<div
			ref={ref}
			data-cursor="readout"
			className={`${CHIP} ${vertical ? "inset-x-0 flex flex-col gap-0.5 rounded-[7px] px-1.5 py-1 text-[10px] leading-tight" : "bottom-0 flex h-[18px] w-max items-center gap-1.5 whitespace-nowrap rounded px-1.5 text-[11px] leading-none"}`}
			style={{ borderColor: CURSOR }}
		>
			<ReadoutWords course={course} metre={metre} stacked={vertical} />
		</div>
	)
}

// ── The track ───────────────────────────────────────────────────────────────

/**
 * The phase's stretch of kerb lit, drawn under the surface so only a thin edge
 * shows either side of it: the surface keeps its colour, by phase or by course.
 */
export function TrackPhaseEdge({ course, cursor, lineOf, width }: {
	course: RaceCourse
	cursor: CourseCursor
	/** A stretch of the drawn path, as a polyline's points. */
	lineOf: (start: number, end: number) => string
	width: number
}) {
	const phase = usePhaseUnderCursor(course, cursor)
	if (!phase) return null
	return <polyline data-cursor="phase" points={lineOf(phase.start, phase.end)} fill="none" stroke={CURSOR} strokeWidth={width} strokeLinejoin="round" strokeLinecap="butt" pointerEvents="none" />
}

/**
 * Is a pointed-at metre on the lap the track is showing? One it doesn't run
 * (pointed at on the strip, which is always the whole race) marks nothing on
 * the track: that ground is bare there, or carries this lap's colours. The
 * cursor holds whole metres and a lap's ends are not whole.
 */
function onLap(metre: number, lap: LapRange | null): boolean {
	return !lap || (metre >= Math.floor(lap.start) && metre <= Math.ceil(lap.end))
}

/** The dot, on the pass of the track the metre is on. `lap`: the only lap shown, if there is one. */
export function TrackDot({ course, cursor, shape, track, lap }: { course: RaceCourse; cursor: CourseCursor; shape: Shape; track: number; lap: LapRange | null }) {
	const metre = useCursor(cursor, (spot) => (spot && onLap(spot.metre, lap) ? spot.metre : null))
	if (metre === null) return null
	const [x, y] = pointAtMetre(shape, metre, course.distance)
	return <circle data-cursor="dot" cx={x} cy={y} r={track * 0.42} fill={CURSOR} stroke="var(--color-course-edge)" strokeWidth={track * 0.2} pointerEvents="none" />
}

export interface TrackFrame {
	/** The drawing's box in the shape's units (the SVG's viewBox). */
	x: number
	y: number
	width: number
	height: number
}

/** The track's readout: beside the dot, off the track, clear of the callouts where it can be. */
export function TrackReadout({ course, cursor, id, shape, lap, frame, track, path, chips }: {
	course: RaceCourse
	cursor: CourseCursor
	id: string
	shape: Shape
	/** The only lap shown, if there is one. */
	lap: LapRange | null
	frame: TrackFrame
	/** The track's width, in the shape's units. */
	track: number
	path: readonly (readonly [number, number])[]
	/** The callouts: middles in the shape's units, sizes in px (their text doesn't scale). */
	chips: readonly ReadoutBox[]
}) {
	const metre = useCursor(cursor, (spot) => (spot?.by === id && onLap(spot.metre, lap) ? spot.metre : null))
	const ref = useRef<HTMLDivElement>(null)
	const place = useRef<number | null>(null)
	useLayoutEffect(() => {
		const chip = ref.current
		const box = chip?.parentElement
		if (!chip || !box || metre === null) {
			place.current = null
			return
		}
		const scale = box.clientWidth / frame.width
		const px = ([x, y]: readonly [number, number]) => [(x - frame.x) * scale, (y - frame.y) * scale] as const
		const placed = placeReadout({
			spot: px(pointAtMetre(shape, metre, course.distance)),
			width: chip.offsetWidth,
			height: chip.offsetHeight,
			boxWidth: box.clientWidth,
			boxHeight: box.clientHeight,
			// Past the kerb, and never so close that a mouse's arrow sits on it.
			clear: Math.max(track * 1.2 * scale, 18),
			path: path.map(px),
			half: (track / 2) * scale,
			chips: chips.map((other) => {
				const [x, y] = px([other.x, other.y])
				return { ...other, x, y }
			}),
			was: place.current,
		})
		place.current = placed.place
		chip.style.left = `${placed.left}px`
		chip.style.top = `${placed.top}px`
	})
	if (metre === null) return null
	return (
		<div ref={ref} data-cursor="readout" className={`${CHIP} flex w-max items-center gap-1.5 whitespace-nowrap rounded-[7px] px-2 py-[3px] text-[11px] leading-tight shadow-[0_2px_8px_rgb(0_0_0/25%)]`} style={{ borderColor: CURSOR }}>
			<ReadoutWords course={course} metre={metre} />
		</div>
	)
}
