/**
 * The course map's geometry: the ONE place a metre becomes a position, and the
 * course's own facts read off its record (notes/course-map-plan.md, "Groundwork
 * for the later layers").
 *
 * Everything the map shows that the API doesn't send is derived here: the
 * phases, the 24 sections, where position keep ends, the hills' heights, the
 * chips under the strip. The strip, the track view, the animation and every
 * later layer read these functions, so a rule changes in one place. Pure, no
 * DOM: /app/pvp is prerendered, so nothing here may measure an element.
 *
 * The game's fractions are a parameter with the game's values as the default
 * (GAME_GEOMETRY), never a number buried in a function.
 */
import type { RaceCourse } from "../types"

/** The race's fixed fractions. Backed by the team's renders and GameTora (the plan, "Backed now"). */
export interface RaceGeometry {
	/** Where Mid-race, Late-race and the final sixth start, as fractions of the distance. */
	phaseStarts: readonly [number, number, number]
	/** The race is cut into this many equal sections. */
	sections: number
	/** Position keep ends after this many sections. */
	positionKeepSections: number
}

export const GAME_GEOMETRY: RaceGeometry = {
	phaseStarts: [1 / 6, 2 / 3, 5 / 6],
	sections: 24,
	positionKeepSections: 10,
}

// ── The overlay contract ────────────────────────────────────────────────────
// What every renderer draws on top of the record: spans and markers in
// metres, nothing else. The course's own facts are the first overlay
// (courseFacts); a later layer (skill zones, veterans, pins) is a pure
// function to this same shape, so the map never changes for it.

// "window": a band a skill must fire in for a reason (the carry-over window).
export type SpanKind = "phase" | "fixed" | "random" | "point" | "anywhere" | "passive" | "window"
export interface CourseSpan {
	start: number
	end: number
	kind: SpanKind
	label?: string
	lane?: number
	/** Words for a hover: a lit skill's verdict (courseLayers.verdictLines). */
	detail?: string
	/** The layer's colour (a veteran's, or the lit skill's); the strip's default is the lit colour. */
	colour?: string
	/** Which group of spans this belongs to (the lit skill, one veteran): the track draws one arc per group. */
	group?: string
	/** The skill's icon, drawn at the span's start on the track and before its name on the strip. */
	image?: string | null
}

/**
 * A span that is one spot, not a stretch: drawn as a mark (the strip, the
 * track). A skill that fires at its first metre or not at all, a point the game
 * picks, or a chained skill that can only land on one metre.
 */
export function isMark(span: Pick<CourseSpan, "start" | "end" | "kind">): boolean {
	return span.kind === "point" || span.start === span.end
}

export type MarkerKind = "spurt-start" | "position-keep-end" | "midpoint" | "heal-check"
export interface CourseMarker {
	at: number
	kind: MarkerKind
	/** Empty for a plain divider line. */
	label: string
}

export interface CourseOverlays {
	spans: CourseSpan[]
	markers: CourseMarker[]
}

// ── Metres ──────────────────────────────────────────────────────────────────

/** A metre mark as a fraction of the race, clamped to the course. */
export function metreToFraction(metre: number, distance: number): number {
	if (distance <= 0) return 0
	return Math.min(1, Math.max(0, metre / distance))
}

/** The other way round: how far along the race a fraction of the strip is, clamped to the course. */
export function fractionToMetre(fraction: number, distance: number): number {
	return Math.min(1, Math.max(0, fraction)) * distance
}

/** "1,200m", the way the course pairs above the strip write metres. */
export function formatMetres(metres: number): string {
	return `${Math.round(metres).toLocaleString("en-US")}m`
}

/** The metre ruler's ticks: about a dozen, on round numbers, ending at the finish. */
export function rulerTicks(distance: number, maxSteps = 12): number[] {
	// 400 is there for 3200 and 3600, which land on it exactly. A phone's strip
	// asks for about half as many steps (`maxSteps`), so its numbers don't touch.
	const step = [100, 200, 250, 400, 500, 1000].find((candidate) => distance / candidate <= maxSteps) ?? 1000
	const ticks: number[] = []
	for (let at = 0; at <= distance; at += step) ticks.push(at)
	// The finish always gets its number: after the last tick, or in place of
	// one too close to it to read.
	const last = ticks[ticks.length - 1]
	if (last !== distance) {
		if (distance - last < step / 2) ticks[ticks.length - 1] = distance
		else ticks.push(distance)
	}
	return ticks
}

// ── The race's own fractions ────────────────────────────────────────────────

/** Where Mid-race, Late-race and the final sixth start, in metres. */
export function phaseStarts(distance: number, geometry: RaceGeometry = GAME_GEOMETRY) {
	const [mid, late, finalSixth] = geometry.phaseStarts
	return { mid: distance * mid, late: distance * late, finalSixth: distance * finalSixth }
}

/**
 * The four phases. Phase 3 (5/6 to the finish, sections 21 to 24) gets its own
 * band (the team, 2026-11-03: the diagrams lacked phase 3), named Last
 * spurt (owner, 2026-11-03). The last spurt itself can start at the 2/3 point,
 * section 17 (the team, the same day): that is the "Last spurt" marker.
 */
export function phaseBands(distance: number, geometry: RaceGeometry = GAME_GEOMETRY): CourseSpan[] {
	const { mid, late, finalSixth } = phaseStarts(distance, geometry)
	return [
		{ start: 0, end: mid, kind: "phase", label: "Early-race" },
		{ start: mid, end: late, kind: "phase", label: "Mid-race" },
		{ start: late, end: finalSixth, kind: "phase", label: "Late-race" },
		{ start: finalSixth, end: distance, kind: "phase", label: "Last spurt" },
	]
}

/** The section boundaries, from 0 to the finish. */
export function sectionBoundaries(distance: number, geometry: RaceGeometry = GAME_GEOMETRY): number[] {
	return Array.from({ length: geometry.sections + 1 }, (_, i) => (distance * i) / geometry.sections)
}

/** Where position keep ends: after 10 of the 24 sections. */
export function positionKeepEnd(distance: number, geometry: RaceGeometry = GAME_GEOMETRY): number {
	return (distance * geometry.positionKeepSections) / geometry.sections
}

// ── The record, as parts along the race ─────────────────────────────────────

/** A slope's raw value as a percent: 20000 is 2. */
export function slopePercent(raw: number): number {
	return raw / 10000
}

export interface SlopePart {
	start: number
	end: number
	kind: "uphill" | "downhill"
	percent: number
	label: string
}

/** The hills, in race order, labelled the game's way: "Uphill 2%". */
export function slopeParts(course: RaceCourse): SlopePart[] {
	return [...course.slopes]
		.sort((a, b) => a.start - b.start)
		.map((slope) => {
			const percent = Math.abs(slopePercent(slope.slope))
			const kind = slope.slope > 0 ? "uphill" : "downhill"
			return {
				start: slope.start,
				end: slope.start + slope.length,
				kind,
				percent,
				label: `${kind === "uphill" ? "Uphill" : "Downhill"} ${percent}%`,
			}
		})
}

export interface TrackPart {
	start: number
	end: number
	kind: "straight" | "corner" | "gap"
	label: string
	/** The game's corner number, on a corner. */
	number?: number
}

/**
 * The straights and corners in race order, with the gaps the game leaves
 * between them as parts of their own (drawn as gaps, never filled in). The
 * last straight that runs to the finish is the final straight; a corner keeps
 * the game's number, and a -1 reads plain "Corner" (a normal corner, our game-data expert,
 * 2026-11-02, but "-1" means nothing to a player).
 */
export function trackParts(course: RaceCourse): TrackPart[] {
	const final = finalStraight(course)
	const parts: TrackPart[] = [
		...course.straights.map((straight) => ({
			start: straight.start,
			end: straight.start + straight.length,
			kind: "straight" as const,
			label: straight === final ? "Final straight" : "Straight",
		})),
		...course.corners.map((corner) => ({
			start: corner.start,
			end: corner.start + corner.length,
			kind: "corner" as const,
			label: corner.number > 0 ? `Corner ${corner.number}` : "Corner",
			number: corner.number,
		})),
	].sort((a, b) => a.start - b.start)

	const withGaps: TrackPart[] = []
	let reached = 0
	for (const part of parts) {
		if (part.start > reached) withGaps.push({ start: reached, end: part.start, kind: "gap", label: "" })
		withGaps.push(part)
		reached = Math.max(reached, part.end)
	}
	if (reached < course.distance) withGaps.push({ start: reached, end: course.distance, kind: "gap", label: "" })
	return withGaps
}

/** The straight that runs to the finish, if the course has one. */
export function finalStraight(course: RaceCourse) {
	const last = [...course.straights].sort((a, b) => a.start - b.start).at(-1)
	// A metre of slack: the game's numbers are whole metres.
	return last && last.start + last.length >= course.distance - 1 ? last : undefined
}

/** The last corner in race order: the final corner. */
export function finalCorner(course: RaceCourse) {
	return [...course.corners].sort((a, b) => a.start - b.start).at(-1)
}

export interface SurfacePart {
	start: number
	end: number
	surface: "turf" | "dirt"
}

/**
 * The ground along the race, only when it changes: Tokyo dirt 1600 (CM 22) is
 * turf for its first 100 m. Empty for a course on one surface.
 */
export function surfaceParts(course: RaceCourse): SurfacePart[] {
	if (course.surface_changes.length === 0) return []
	const changes = [...course.surface_changes].sort((a, b) => a.start - b.start)
	const parts: SurfacePart[] = []
	let start = 0
	let surface: SurfacePart["surface"] = course.surface
	for (const change of changes) {
		if (change.start > start) parts.push({ start, end: change.start, surface })
		start = change.start
		surface = change.surface
	}
	parts.push({ start, end: course.distance, surface })
	return parts
}

export interface ElevationPoint {
	at: number
	/** Metres above the start. */
	height: number
}

/**
 * The course's height along the race, from its slopes: each climbs or falls
 * its percent over its length, and the ground between them is flat. Relative
 * to the start; the strip scales it to fit.
 */
export function elevationProfile(course: RaceCourse): ElevationPoint[] {
	const points: ElevationPoint[] = [{ at: 0, height: 0 }]
	let height = 0
	for (const slope of [...course.slopes].sort((a, b) => a.start - b.start)) {
		points.push({ at: slope.start, height })
		height += (slope.length * slopePercent(slope.slope)) / 100
		points.push({ at: slope.start + slope.length, height })
	}
	points.push({ at: course.distance, height })
	return points
}

// ── What the strip says about the course ────────────────────────────────────

/** The course's own overlay: the phases and the three markers. */
export function courseFacts(course: RaceCourse, geometry: RaceGeometry = GAME_GEOMETRY): CourseOverlays {
	const { late } = phaseStarts(course.distance, geometry)
	return {
		spans: phaseBands(course.distance, geometry),
		markers: [
			{ at: positionKeepEnd(course.distance, geometry), kind: "position-keep-end", label: "Position keep ends" },
			// Halfway: the point "the second half" and "from half the race" skills
			// wait for (the team's render's midpoint, owner 2026-11-03).
			{ at: course.distance / 2, kind: "midpoint", label: "Halfway" },
			// Section 17, the 2/3 point, where the last spurt can start
			// (the team, 2026-11-03).
			{ at: late, kind: "spurt-start", label: "Last spurt" },
		],
	}
}

/** Which part of the track a metre falls on: the later part at a boundary. */
function partAt(parts: TrackPart[], metre: number): TrackPart | undefined {
	return parts.find((part) => metre >= part.start && metre < part.end) ?? parts.at(-1)
}

/**
 * What is at one metre, in the names the map already uses: the phase, the
 * corner or straight, and the hill. A stretch the game leaves out (a gap) and
 * flat ground have no name, so they say nothing. On a boundary the later one
 * wins, as in `partAt`; the finish belongs to whatever runs up to it.
 */
export interface CourseSpot {
	metre: number
	phase: CourseSpan
	names: string[]
}

export function courseAt(course: RaceCourse, metre: number, geometry: RaceGeometry = GAME_GEOMETRY): CourseSpot {
	const phases = phaseBands(course.distance, geometry)
	const phase = phases.find((band) => metre < band.end) ?? phases[phases.length - 1]
	const part = partAt(trackParts(course), metre)
	const hill = slopeParts(course).find((slope) => metre >= slope.start && (metre < slope.end || slope.end >= course.distance))
	return { metre, phase, names: [phase.label, part?.label, hill?.label].filter((name): name is string => Boolean(name)) }
}

// How near the late-race start a hill must be to count as "at the spurt
// start" in the chips: a presentation choice, not a game rule
// (notes/course-map-plan-2.md, section 1).
const SPURT_HILL_REACH = 100

export interface SpurtStart {
	/** The late-race start, in metres: where the last spurt can start. */
	at: number
	/** The part it falls on, and the metres of that part after `at`. */
	on: TrackPart & { left: number }
	/** The next straight or corner after it and how far ahead it starts; none when `on` runs to the finish. */
	next?: TrackPart & { in: number }
	/** An uphill under the start or beginning within its first SPURT_HILL_REACH metres. */
	uphill?: SlopePart
	/** A downhill under the start or ending within SPURT_HILL_REACH metres before it. */
	downhill?: SlopePart
}

/**
 * What the late race starts on, the map's first job (owner, 2026-11-03: the
 * game rewards acceleration that fires just as the last spurt starts, and what
 * the start falls on decides which accels can). CM 25: corner 4 with 8 m left.
 */
export function spurtStart(course: RaceCourse, geometry: RaceGeometry = GAME_GEOMETRY): SpurtStart {
	const { late: at } = phaseStarts(course.distance, geometry)
	const parts = trackParts(course)
	const on = partAt(parts, at) ?? { start: 0, end: course.distance, kind: "gap" as const, label: "" }
	const next = parts.find((part) => part.kind !== "gap" && part.start >= on.end)
	const slopes = slopeParts(course)
	return {
		at,
		on: { ...on, left: on.end - at },
		next: next && { ...next, in: next.start - at },
		uphill: slopes.find((slope) => slope.kind === "uphill" && slope.start <= at + SPURT_HILL_REACH && slope.end > at),
		downhill: slopes.find((slope) => slope.kind === "downhill" && slope.start <= at && slope.end >= at - SPURT_HILL_REACH),
	}
}

/** A part as the chips name it: "corner 4", "the final straight", "a straight". */
function partName(part: TrackPart): string {
	if (part.kind === "corner") return part.number && part.number > 0 ? `corner ${part.number}` : "a corner"
	return part.label === "Final straight" ? "the final straight" : "a straight"
}

/**
 * The spurt sentence: what the start falls on and how far the next part is.
 * "Last spurt can start": the 2/3 point, under the "Last spurt" marker (owner,
 * 2026-11-03); on the final straight it counts into the straight, not to the
 * goal.
 */
function spurtChip(spurt: SpurtStart): string | null {
	const { on, next } = spurt
	const ahead = next ? `, ${formatMetres(next.in)} before ${partName(next)}` : ""
	if (on.kind === "corner") return `Last spurt can start in ${partName(on)}${ahead}`
	if (on.kind === "straight") {
		return on.label === "Final straight"
			? `Last spurt can start on the final straight, ${formatMetres(spurt.at - on.start)} into it`
			: `Last spurt can start on a straight${ahead}`
	}
	return next ? `Last spurt can start ${formatMetres(next.in)} before ${partName(next)}` : null
}

/**
 * The chips under the strip: what a player reads off the course without
 * counting. Plain sentences in the game's words (copy.md). The slope chips
 * name the stat a hill near the spurt rewards (owner, 2026-11-03: stat hints
 * in the chips only): Power on an uphill, Wit on a downhill (GameTora).
 */
export function derivedFacts(course: RaceCourse, geometry: RaceGeometry = GAME_GEOMETRY): string[] {
	const facts: string[] = []
	const corner = finalCorner(course)
	if (corner) facts.push(`Final corner from ${formatMetres(corner.start)}`)
	const straight = finalStraight(course)
	if (straight) facts.push(`Final straight ${formatMetres(straight.length)}`)

	const spurt = spurtStart(course, geometry)
	const chip = spurtChip(spurt)
	if (chip) facts.push(chip)
	if (spurt.uphill) facts.push("Uphill at the late-race start: Power helps")
	const slopes = slopeParts(course)
	const downhillMetres = slopes.filter((slope) => slope.kind === "downhill").reduce((sum, slope) => sum + slope.end - slope.start, 0)
	if (spurt.downhill) facts.push("Downhill into the late race: Wit helps")
	else if (downhillMetres >= course.distance / 2) facts.push("Mostly downhill: Wit helps")

	// The steepest climb that reaches into the last 400 m, unless it is the
	// hill the spurt line already named (owner, 2026-11-03: say it once).
	const lastStretch = course.distance - 400
	const climb = slopes
		.filter((slope) => slope.kind === "uphill" && slope.end > lastStretch)
		.sort((a, b) => b.percent - a.percent)[0]
	if (climb && climb.start !== spurt.uphill?.start) facts.push(`${climb.percent}% climb in the last 400m`)
	return facts
}

/**
 * Lanes for marker labels so two near each other don't overlap: a label takes
 * the first lane where the previous label is at least `minGap` (a fraction of
 * the race) behind it.
 */
export function markerLanes(markers: CourseMarker[], distance: number, minGap = 0.18): number[] {
	const lanes = new Array<number>(markers.length).fill(0)
	const lastInLane: number[] = []
	// In race order, whatever order a layer handed them in; the answer comes
	// back in the caller's order.
	const order = markers.map((_, index) => index).sort((a, b) => markers[a].at - markers[b].at)
	for (const index of order) {
		const at = metreToFraction(markers[index].at, distance)
		let lane = lastInLane.findIndex((previous) => at - previous >= minGap)
		if (lane === -1) lane = lastInLane.length
		lastInLane[lane] = at
		lanes[index] = lane
	}
	return lanes
}

// ── The track view: positions on a path ────────────────────────────────────
// A shape is the course's path in screen axes (y down, finish along the
// bottom), metres, 1,001 points: point i at i / 1000 of the race. The real
// one comes from the API (services/courseQueries.ts), the schematic from
// utils/courseSchematic.ts; both read through these functions.

export type ShapePoint = readonly [number, number]
export type Shape = readonly ShapePoint[]

/** Where a metre mark sits on a shape: point m / distance × 1000, interpolated. */
export function pointAtMetre(shape: Shape, metre: number, distance: number): [number, number] {
	const last = shape.length - 1
	const at = metreToFraction(metre, distance) * last
	const below = Math.floor(at)
	const above = Math.min(last, below + 1)
	const t = at - below
	const [x0, y0] = shape[below]
	const [x1, y1] = shape[above]
	return [x0 + (x1 - x0) * t, y0 + (y1 - y0) * t]
}

/**
 * `pointAtMetre` the other way round: the metre of the spot on the path nearest
 * a point, and how far the point is from it, in the shape's units. A course
 * over one lap passes the same ground more than once. Its later laps are either
 * drawn as rings (withLapRings): given the RINGED shape, the nearest ring wins,
 * so the metre is that of the pass being pointed at. Or it is one loop
 * (lapGround), where the passes lie on one line and "nearest" is a coin toss
 * between them:
 *
 *  - `lap` looks along one lap only (a lap never runs its own ground twice, so
 *    there is one answer);
 *  - `onTop`, half the drawn surface's width, settles the whole race: the
 *    LATEST pass whose surface is under the point, since the race is painted
 *    in order and that is the colour the reader sees there.
 */
export function metreNearPoint(shape: Shape, [x, y]: ShapePoint, distance: number, { lap = null, onTop }: { lap?: LapRange | null; onTop?: number } = {}): { metre: number; away: number } {
	const last = shape.length - 1
	const first = lap ? Math.round(metreToFraction(lap.start, distance) * last) : 0
	const end = lap ? Math.round(metreToFraction(lap.end, distance) * last) : last
	/** The spot on piece i nearest the point: how far away, and where, in points along the path. */
	const onPiece = (i: number) => {
		const [ax, ay] = shape[i]
		const dx = shape[i + 1][0] - ax
		const dy = shape[i + 1][1] - ay
		// How far along this piece the point falls, held to the piece's own ends.
		const t = Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)))
		return { away: Math.hypot(ax + dx * t - x, ay + dy * t - y), at: i + t }
	}
	let best = { away: Infinity, at: first }
	for (let i = first; i < end; i++) {
		const spot = onPiece(i)
		if (spot.away < best.away) best = spot
	}
	if (onTop !== undefined) {
		// Each run of pieces within reach is one pass; the last run is the one on
		// top. The quarter is for a point beside the track, on no surface at all.
		const reach = Math.max(onTop, best.away + onTop / 4)
		let inRun = false
		for (let i = first; i < end; i++) {
			const spot = onPiece(i)
			const within = spot.away <= reach
			if (within && (!inRun || spot.away < best.away)) best = spot
			inRun = within
		}
	}
	return { metre: fractionToMetre(best.at / last, distance), away: best.away }
}

/** The shape's box: its size and where it starts. */
export function shapeBounds(shape: Shape) {
	const xs = shape.map(([x]) => x)
	const ys = shape.map(([, y]) => y)
	const minX = Math.min(...xs)
	const minY = Math.min(...ys)
	return { minX, minY, width: Math.max(...xs) - minX, height: Math.max(...ys) - minY }
}

/**
 * The total turn up to each point, in degrees, positive clockwise on screen.
 * A course passes the same ground again once it has turned a full circle,
 * which is how the laps are found on any shape.
 */
export function cumulativeTurn(shape: Shape): number[] {
	const turns = [0]
	let total = 0
	let previous: number | null = null
	for (let i = 1; i < shape.length; i++) {
		const [x0, y0] = shape[i - 1]
		const [x1, y1] = shape[i]
		if (x0 === x1 && y0 === y1) {
			turns.push(total)
			continue
		}
		const heading = Math.atan2(y1 - y0, x1 - x0)
		if (previous !== null) total += ((heading - previous + 3 * Math.PI) % (2 * Math.PI)) - Math.PI
		previous = heading
		turns.push((total * 180) / Math.PI)
	}
	return turns
}

// How far short of a full circle still counts as one. A course that starts and
// finishes on its home straight turns a little under 360 on its real shape
// (Nakayama 2000: 357.1; Nakayama 3600: 716.8 for two), and 10 degrees clears
// that without reaching the next course up (540, 549.5 or 557.9).
const TURN_SLACK = 10

/** 0 to 1, easing in and out: how far through a blend a point is. */
function smoothstep(t: number): number {
	const clamped = Math.min(1, Math.max(0, t))
	return clamped * clamped * (3 - 2 * clamped)
}

// How many points either side the ring blend averages the turn over (1.2% of
// the race, 25 to 43 m on the courses that ring). A real shape's heading
// wobbles from point to point, and a blend read off the raw turn steps with
// it, so a bend comes out jagged; a schematic's turn is smooth either way.
const RING_TURN_SMOOTHING = 12

/**
 * A course over one lap with each later lap drawn as its own ring, inside or
 * outside lap one (`later_laps`, chosen per course; owner, 2026-11-02), so
 * the passes don't sit on top of each other. The team's method: the step to
 * the next ring is blended across the next two corners, so it hides in a bend
 * instead of kinking a straight. `gap` is the distance between rings, in the
 * shape's metres. A one-lap course comes back unchanged.
 */
export function withLapRings(shape: Shape, course: RaceCourse, gap: number): Shape {
	const turns = cumulativeTurn(shape).map(Math.abs)
	const total = cumulativeTurn(shape).at(-1) ?? 0
	// Each full circle the course turns past the first puts it back over
	// ground it has run: one more ring.
	const rings = Math.floor((Math.abs(total) + TURN_SLACK) / 360)
	if (rings === 0) return shape
	const last = shape.length - 1

	// Ring k blends in over the half turn (two corners) before the course has
	// turned k full circles, so it is in place by the time the course is back
	// over old ground, and the step hides in the bend. Measured from the lap
	// boundary instead, the last ring of a course that finishes on its home
	// straight would have to blend along the straight.
	//
	// The blend is read off the turn itself, never off metres between two
	// turn readings. A straight holds its turn, so a straight's offset can't
	// change. Metres between "first turned 180" and "first turned 350" put
	// the blend's start at the exit of the bend BEFORE the straight (the
	// straight already reads 180), so lap one's home straight took the whole
	// step along its length and ran at an angle to the final straight (the team,
	// 2026-11-21, board post 1573498930824613938: Kyoto 3200 and 3000,
	// Kawasaki 2100, Sapporo 2600, Nakayama 2500). The turn is averaged over
	// a few points (RING_TURN_SMOOTHING) and never allowed to fall back, so a
	// real shape's wobble doesn't step the blend.
	const steady: number[] = []
	let highest = 0
	for (let i = 0; i <= last; i++) {
		const from = Math.max(0, i - RING_TURN_SMOOTHING)
		const to = Math.min(last, i + RING_TURN_SMOOTHING)
		let sum = 0
		for (let j = from; j <= to; j++) sum += turns[j]
		highest = Math.max(highest, sum / (to - from + 1))
		steady.push(highest)
	}
	const span = 180 - TURN_SLACK
	const offsetAt = (index: number) => {
		let offset = 0
		for (let k = 0; k < rings; k++) offset += smoothstep((steady[index] - (360 * (k + 1) - 180)) / span)
		return offset
	}

	// Inside a clockwise course is to the right of travel; the sign of the
	// total turn says which way this one goes.
	const inward = total >= 0 ? 1 : -1
	const side = course.later_laps === "outside" ? -inward : inward

	return shape.map(([x, y], index) => {
		const offset = offsetAt(index)
		if (offset === 0) return [x, y] as const
		const [ax, ay] = shape[Math.max(0, index - 1)]
		const [bx, by] = shape[Math.min(last, index + 1)]
		const length = Math.hypot(bx - ax, by - ay) || 1
		// The right-hand normal of travel in screen axes (y down).
		const nx = (-(by - ay) / length) * side
		const ny = ((bx - ax) / length) * side
		return [x + nx * gap * offset, y + ny * gap * offset] as const
	})
}

/** One lap of a race, in metres from the gate. */
export interface LapRange {
	start: number
	end: number
}

export interface LapGround {
	/**
	 * The course as ONE loop: every later pass moved onto the line of the first
	 * pass over the same ground. The very shape handed in when the race never
	 * runs its own ground twice.
	 */
	shape: Shape
	/** In race order; one entry when the race never runs its own ground twice. */
	laps: LapRange[]
	/**
	 * Per point of the shape, the points on the same ground: its own index and
	 * the nearest one of every other pass, in race order. Length 1 on ground the
	 * race runs once.
	 */
	passes: number[][]
}

// Two passes nearer than this are the same ground. The game's own passes sit
// 0.2 to 1.6 m apart (3.2 m at the most, where Hanshin 3200's outer course
// joins the inner one); the track is drawn 15 to 30 m wide.
const SAME_GROUND_M = 10
// Two points nearer than this ALONG the race are one pass, not two.
const PASS_GAP_M = 200

// One answer per shape: it compares every point with every other, and the map
// is drawn in several places from the same shape.
const GROUNDS = new WeakMap<Shape, { distance: number; ground: LapGround }>()

/**
 * Where a race runs over its own ground: the course as one loop, and its laps
 * (notes/course-real-shape-plan.md). The game's path already retraces itself to
 * within a metre or two, so the true footprint is the stored shape with the
 * passes laid on one line; left a metre apart, a sliver of the lower one would
 * show along one edge.
 *
 * A LAP is one full circuit FROM THE GATE, not from the finish line: a new one
 * starts the moment the race is about to run ground this lap already ran. So no
 * lap ever covers itself, and every course that reuses ground has at least two:
 * Kyoto 3200 is 0 to 1,830 and 1,830 to 3,200 m; Nakayama 2000, which starts on
 * its home straight, is 0 to 1,684 and the last 316 m. The boundary falls a few
 * metres short of the gate's own spot (SAME_GROUND_M).
 *
 * Worked out from the shape each time, never stored: an editor swapping a
 * course's path can't leave a stale lap table behind.
 */
export function lapGround(base: Shape, distance: number): LapGround {
	const known = GROUNDS.get(base)
	if (known?.distance === distance) return known.ground

	const last = base.length - 1
	let length = 0
	for (let i = 1; i <= last; i++) length += Math.hypot(base[i][0] - base[i - 1][0], base[i][1] - base[i - 1][1])
	// The shape's units are near metres but not exact ones (Kyoto 3200's path is
	// 3,295 long), so a reach in metres is scaled by the course's own length.
	const reach = SAME_GROUND_M * (length / distance || 1)
	const gap = Math.max(2, Math.round((PASS_GAP_M / distance) * last))

	const passes = base.map(([x, y], i) => {
		// The points within reach, a run of them being one pass: its nearest stands for it.
		const others: number[] = []
		let away = Infinity
		let previous = -Infinity
		for (let j = 0; j <= last; j++) {
			if (Math.abs(i - j) < gap) continue
			const d = Math.hypot(base[j][0] - x, base[j][1] - y)
			if (d >= reach) continue
			if (j - previous > gap) {
				others.push(j)
				away = d
			} else if (d < away) {
				others[others.length - 1] = j
				away = d
			}
			previous = j
		}
		return [...others, i].sort((a, b) => a - b)
	})

	const starts = [0]
	passes.forEach((members, i) => {
		const lapStart = starts[starts.length - 1]
		if (members.some((other) => other >= lapStart && other < i)) starts.push(i)
	})
	const metre = (index: number) => (index / last) * distance
	const laps = starts.map((start, n) => ({ start: metre(start), end: n + 1 < starts.length ? metre(starts[n + 1]) : distance }))

	const shape = starts.length === 1 ? base : onOneLine(base, passes, reach, distance)
	const ground = { shape, laps, passes }
	GROUNDS.set(base, { distance, ground })
	return ground
}

// Every step onto or off a shared line is spread over this much of the race
// either side, or the track shows a notch where a pass joins the loop.
const JOIN_EASE_M = 25

/**
 * The path with every later pass moved onto the line of the first pass over the
 * same ground. How far each point has to move is worked out by itself
 * (ontoFirstPass), then averaged along the race: two passes hold their distance
 * from each other for hundreds of metres, so the average changes nothing there
 * but the centimetres, and where they join or part the move comes on gently.
 */
function onOneLine(base: Shape, passes: number[][], reach: number, distance: number): Shape {
	const last = base.length - 1
	const moves = base.map((point, i): ShapePoint => (passes[i][0] === i ? [0, 0] : ontoFirstPass(base, passes[i][0], point, reach)))
	const ease = Math.round((JOIN_EASE_M / distance) * last)
	return base.map(([x, y], i) => {
		const near = moves.slice(Math.max(0, i - ease), i + ease + 1)
		if (near.every(([dx, dy]) => dx === 0 && dy === 0)) return base[i]
		return [x + near.reduce((sum, [dx]) => sum + dx, 0) / near.length, y + near.reduce((sum, [, dy]) => sum + dy, 0) / near.length]
	})
}

/**
 * The move that puts a later pass's point on the line of the pass at index
 * `at`: all of it for two passes that run together, less as they part.
 */
function ontoFirstPass(base: Shape, at: number, [x, y]: ShapePoint, reach: number): ShapePoint {
	let on: ShapePoint = base[at]
	let away = Infinity
	for (const from of [at - 1, at]) {
		if (from < 0 || from + 1 >= base.length) continue
		const [ax, ay] = base[from]
		const dx = base[from + 1][0] - ax
		const dy = base[from + 1][1] - ay
		const along = ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)
		// Coming up to the gate there is no line yet to land on: the first piece
		// carried on backwards. Held to its end, the last few points before the
		// gate would all land ON the gate, in one heap with no direction.
		const t = from === 0 && along < 0 ? along : Math.min(1, Math.max(0, along))
		const spot: ShapePoint = [ax + dx * t, ay + dy * t]
		const d = Math.hypot(spot[0] - x, spot[1] - y)
		if (d >= away) continue
		away = d
		on = spot
	}
	const share = 1 - smoothstep((away / reach - 0.3) / 0.7)
	return [(on[0] - x) * share, (on[1] - y) * share]
}

/**
 * The part of a stretch one lap runs, or null for none; with no lap, all of it.
 * A lap starts a few metres before the ground it repeats (lapGround), so a
 * stretch that only just reaches over the line belongs to the lap that has the
 * rest of it: a 4 m scrap of a hill or a skill's zone is nothing to read. A
 * stretch whose start is that near keeps its own start, the metre it is known by.
 */
export function lapShare(start: number, end: number, lap: LapRange | null): LapRange | null {
	if (!lap) return { start, end }
	const from = lap.start - start < SAME_GROUND_M ? start : lap.start
	const to = Math.min(end, lap.end)
	const inside = to - Math.max(start, lap.start)
	return inside <= 0 || inside < Math.min(SAME_GROUND_M, (end - start) / 2) ? null : { start: from, end: to }
}

/**
 * Lay a path in screen axes the way the API's shapes are (course_shapes.py
 * to_screen): the home straight level along the bottom, the box at 0, 0.
 * For the schematic, which is built here; the real shape arrives done.
 */
export function normaliseShape(points: Shape, distance: number, finalStraightStart?: number): Shape {
	const last = points.length - 1
	const first = finalStraightStart !== undefined && finalStraightStart < distance
		? Math.round((finalStraightStart / distance) * last)
		: Math.round(0.9 * last)
	const [ax, ay] = points[first]
	const [bx, by] = points[last]
	const angle = -Math.atan2(by - ay, bx - ax)
	const rotate = (turn: number) => points.map(([x, y]) => [
		x * Math.cos(turn) - y * Math.sin(turn),
		x * Math.sin(turn) + y * Math.cos(turn),
	] as const)
	const finishBelow = (candidate: Shape) =>
		candidate[last][1] - candidate.reduce((sum, [, y]) => sum + y, 0) / candidate.length
	const level = rotate(angle)
	const flipped = rotate(angle + Math.PI)
	const chosen = finishBelow(flipped) > finishBelow(level) + 1 ? flipped : level
	const { minX, minY } = shapeBounds(chosen)
	return chosen.map(([x, y]) => [x - minX, y - minY] as const)
}

/**
 * Where the layer arcs run (one lane per group: the lit skill, each veteran),
 * in track widths from the centre line, and how thick.
 *
 * On the track itself, every course (the team, board 1573414912909377596,
 * 2026-11-25: "at the center of the track"). Beside the track they shared a
 * side with the hill brackets and ran into them (a ring's lanes at 1.2, the
 * brackets at 1.25), and an arc offset to the inside of a tight corner folded
 * back on itself, which broke a dashed arc into blobs. One group runs on the
 * centre line; several share the band from -0.25 to +0.25, thinner, so every
 * stroke stays inside the track. CourseTrack draws an edge under each
 * (`LANE_EDGE` either side).
 *
 * TWO SKILLS ON ONE STRETCH (owner, 2026-11-29: two lit skills to compare,
 * "the visual mess" where they overlap). Each group has its own lane, so two
 * arcs never draw on each other; but at 0.8 of the step, with their edges,
 * neighbouring lanes touched, and two dashed ribbons over the same metres
 * read as one striped band. A stroke of about half the step leaves a strip
 * of the track's own colour between them, like two lanes of a road.
 */
export const LANE_EDGE = 0.05

export function layerLanes(_ringed: boolean, groups: number): { offset: (lane: number) => number; stroke: number } {
	if (groups <= 1) return { offset: () => 0, stroke: 0.34 }
	const step = 0.5 / (groups - 1)
	return { offset: (lane) => -0.25 + lane * step, stroke: Math.min(0.24, step * 0.55) }
}
