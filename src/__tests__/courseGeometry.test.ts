/**
 * The course map's geometry (utils/courseGeometry.ts): the one place a metre
 * becomes a position, and the facts read off a course record. Chukyo turf
 * 1200 m is the plan's worked example (notes/course-map-plan.md, "Design").
 */
import { describe, expect, it } from "vitest"
import {
	courseAt,
	courseFacts,
	derivedFacts,
	elevationProfile,
	formatMetres,
	fractionToMetre,
	lapGround,
	lapShare,
	markerLanes,
	metreNearPoint,
	metreToFraction,
	phaseBands,
	pointAtMetre,
	positionKeepEnd,
	rulerTicks,
	sectionBoundaries,
	slopeParts,
	spurtStart,
	surfaceParts,
	trackParts,
	withLapRings,
	type CourseMarker,
	type Shape,
} from "../utils/courseGeometry"
import { schematicShape } from "../utils/courseSchematic"
import { CHUKYO_1200, HANSHIN_2200, KAWASAKI_2100, NAKAYAMA_2000, NAKAYAMA_2500, NAKAYAMA_3600, SANTA_ANITA_2400, TOKYO_DIRT_1600 } from "./courseFixtures"
import { HANSHIN_3200_SHAPE, KYOTO_3200_SHAPE } from "./courseShapeFixtures"

describe("Chukyo turf 1200 m, the worked example", () => {
	it("puts the phases at 1/6, 2/3 and 5/6, phase 3 a band of its own", () => {
		expect(phaseBands(1200).map(({ start, end, label }) => [label, start, end])).toEqual([
			["Early-race", 0, 200],
			["Mid-race", 200, 800],
			["Late-race", 800, 1000],
			["Last spurt", 1000, 1200],
		])
	})

	it("cuts 24 sections of 50 m and ends position keep after 10 of them", () => {
		const bounds = sectionBoundaries(1200)
		expect(bounds).toHaveLength(25)
		expect(bounds[1]).toBe(50)
		expect(positionKeepEnd(1200)).toBe(500)
	})

	it("reads the straights and corners in race order, the last straight as the final one", () => {
		expect(trackParts(CHUKYO_1200).map(({ label, start, end }) => [label, start, end])).toEqual([
			["Straight", 0, 300],
			["Corner 3", 300, 550],
			["Corner 4", 550, 788],
			["Final straight", 788, 1200],
		])
	})

	it("labels the hills in percent and builds the height from them", () => {
		expect(slopeParts(CHUKYO_1200).map(({ label, start, end }) => [label, start, end])).toEqual([
			["Downhill 1%", 100, 875],
			["Uphill 2%", 875, 975],
		])
		// 775 m at -1% drops 7.75 m, then 100 m at 2% climbs 2 m.
		expect(elevationProfile(CHUKYO_1200)).toEqual([
			{ at: 0, height: 0 },
			{ at: 100, height: 0 },
			{ at: 875, height: -7.75 },
			{ at: 875, height: -7.75 },
			{ at: 975, height: -5.75 },
			{ at: 1200, height: -5.75 },
		])
	})

	it("reads off the facts: the spurt start exactly, and the stat each hill near it rewards", () => {
		expect(derivedFacts(CHUKYO_1200)).toEqual([
			"Final corner from 550m",
			"Final straight 412m",
			"Last spurt can start on the final straight, 12m into it",
			// The uphill begins 75 m into the spurt; the downhill runs over it.
			// That uphill is also the climb in the last 400 m, said once.
			"Uphill at the late-race start: Power helps",
			"Downhill into the late race: Wit helps",
		])
	})

	it("names a climb in the last 400 m only when it isn't the spurt's own uphill", () => {
		// The uphill moved to the last 200 m: too far from the spurt to be its hill.
		const lateClimb = { ...CHUKYO_1200, slopes: [{ start: 1000, length: 150, slope: 20000 }] }
		expect(derivedFacts(lateClimb)).toContain("2% climb in the last 400m")
		expect(derivedFacts(lateClimb)).not.toContain("Uphill at the late-race start: Power helps")
	})

	it("says what the late race starts on, how much of it is left and what comes next", () => {
		const spurt = spurtStart(CHUKYO_1200)
		expect(spurt.at).toBe(800)
		expect(spurt.on).toMatchObject({ kind: "straight", label: "Final straight", left: 400 })
		expect(spurt.next).toBeUndefined()
		expect(spurt.uphill?.start).toBe(875)
		expect(spurt.downhill?.start).toBe(100)
	})

	it("hands the strip its own overlay: four phases and three markers", () => {
		const facts = courseFacts(CHUKYO_1200)
		expect(facts.spans.map((span) => span.label)).toEqual(["Early-race", "Mid-race", "Late-race", "Last spurt"])
		expect(facts.markers.map(({ kind, at }) => [kind, at])).toEqual([
			["position-keep-end", 500],
			["midpoint", 600],
			["spurt-start", 800],
		])
	})
})

describe("courses that aren't the worked example", () => {
	it("keeps a gap as a gap and calls corner -1 plain Corner (Santa Anita 2400)", () => {
		const parts = trackParts(SANTA_ANITA_2400)
		expect(parts[0]).toEqual({ start: 0, end: 200, kind: "gap", label: "" })
		expect(parts[1]).toMatchObject({ kind: "corner", label: "Corner", number: -1, start: 200, end: 700 })
		expect(derivedFacts(SANTA_ANITA_2400)).toEqual([
			"Final corner from 1,950m",
			"Final straight 300m",
			// 1,600 m is on the straight to 1,800 m, where corner 3 starts.
			"Last spurt can start on a straight, 200m before corner 3",
		])
	})

	it("reads two laps' corners and says which corner the spurt can start on (Nakayama 3600)", () => {
		const corners = trackParts(NAKAYAMA_3600).filter((part) => part.kind === "corner").map((part) => part.label)
		expect(corners).toEqual(["Corner 1", "Corner 2", "Corner 3", "Corner 4", "Corner 1", "Corner 2", "Corner 3", "Corner 4"])
		expect(trackParts(NAKAYAMA_3600).some((part) => part.kind === "gap")).toBe(false)
		// 2/3 of 3600 is 2400, on lap two's corner 2 (2225 to 2475).
		expect(derivedFacts(NAKAYAMA_3600)).toContain("Last spurt can start in corner 2, 75m before a straight")
	})

	it("says how little of the final corner is left at the spurt (CM 22, Tokyo dirt 1600)", () => {
		// 2/3 of 1600 is 1,066.7 m: corner 4 ends at 1,099 m, and the uphill
		// starts at 1,100 m, 33 m into the spurt.
		expect(derivedFacts(TOKYO_DIRT_1600)).toEqual([
			"Final corner from 875m",
			"Final straight 501m",
			"Last spurt can start in corner 4, 32m before the final straight",
			// Its uphill runs to 1,350 m, into the last 400 m: named once.
			"Uphill at the late-race start: Power helps",
		])
	})

	it("calls a course mostly downhill when no hill sits at the spurt", () => {
		// 650 of 1,200 m downhill, ending 150 m before the spurt.
		const mostlyDown = { ...CHUKYO_1200, slopes: [{ start: 0, length: 650, slope: -10000 }] }
		expect(derivedFacts(mostlyDown)).toContain("Mostly downhill: Wit helps")
		expect(derivedFacts(mostlyDown)).not.toContain("Downhill into the late race: Wit helps")
	})

	it("marks where the ground changes, and only then", () => {
		expect(surfaceParts(TOKYO_DIRT_1600)).toEqual([
			{ start: 0, end: 100, surface: "turf" },
			{ start: 100, end: 1600, surface: "dirt" },
		])
		expect(surfaceParts(SANTA_ANITA_2400).map((part) => part.surface)).toEqual(["turf", "dirt", "turf"])
		expect(surfaceParts(CHUKYO_1200)).toEqual([])
	})
})

describe("metres to positions", () => {
	it("turns a metre into a fraction of the race, clamped to the course", () => {
		expect(metreToFraction(550, 1200)).toBeCloseTo(0.4583, 4)
		expect(metreToFraction(-5, 1200)).toBe(0)
		expect(metreToFraction(1300, 1200)).toBe(1)
	})

	it("writes metres the way the course pairs do", () => {
		expect(formatMetres(1200)).toBe("1,200m")
		expect(formatMetres(412)).toBe("412m")
	})

	it("puts about a dozen round ticks on the ruler, the finish always among them", () => {
		expect(rulerTicks(1200)).toEqual([0, 100, 200, 300, 400, 500, 600, 700, 800, 900, 1000, 1100, 1200])
		expect(rulerTicks(3600)).toEqual([0, 400, 800, 1200, 1600, 2000, 2400, 2800, 3200, 3600])
		expect(rulerTicks(2500).at(-1)).toBe(2500)
		expect(rulerTicks(2100).at(-1)).toBe(2100)
		// A phone's strip asks for half as many steps.
		expect(rulerTicks(1200, 6)).toEqual([0, 200, 400, 600, 800, 1000, 1200])
		expect(rulerTicks(3600, 6)).toEqual([0, 1000, 2000, 3000, 3600])
	})

	it("puts a metre on a path by its share of the race, between two points", () => {
		// A plain line east, 1,001 points: point i at i / 1000 of the race.
		const line = Array.from({ length: 1001 }, (_, i) => [i, 0] as const)
		expect(pointAtMetre(line, 550, 1000)).toEqual([550, 0])
		// Chukyo 1200's 550 m is point 458.3, between 458 and 459 (the plan, PR 3).
		expect(pointAtMetre(line, 550, 1200)[0]).toBeCloseTo(458.33, 2)
	})

	it("moves each later pass a ring further in, blended across the corners before it", () => {
		const shape = schematicShape(NAKAYAMA_3600)
		const ringed = withLapRings(shape, NAKAYAMA_3600, 20)
		const moved = (metre: number) => {
			const index = Math.round((metre / 3600) * 1000)
			return Math.hypot(ringed[index][0] - shape[index][0], ringed[index][1] - shape[index][1])
		}
		// The start is lap one: untouched.
		expect(moved(0)).toBe(0)
		// Lap two's home straight (1,615 to 1,975 m), after corners 3 and 4: one ring.
		expect(moved(1800)).toBeCloseTo(20, 0)
		// The finish, after lap two's corners 3 and 4: two rings, the innermost.
		expect(moved(3600)).toBeCloseTo(40, 0)
		// Mid-way through a blend, part of a ring: the step is in the bend.
		expect(moved(1365)).toBeGreaterThan(0)
		expect(moved(1365)).toBeLessThan(20)
		const chukyo = schematicShape(CHUKYO_1200)
		expect(withLapRings(chukyo, CHUKYO_1200, 20)).toBe(chukyo)
	})

	it("keeps lap one's home straight on its own ring, parallel to the final straight (Kawasaki 2100)", () => {
		// The team, 2026-11-21: the step to the inner ring was blended along lap
		// one's home straight (600 to 1,000 m), so it ran at an angle to the
		// final straight. Every straight now holds one offset along its length.
		const shape = schematicShape(KAWASAKI_2100)
		const ringed = withLapRings(shape, KAWASAKI_2100, 20)
		const moved = (metre: number) => {
			const index = Math.round((metre / 2100) * 1000)
			return Math.hypot(ringed[index][0] - shape[index][0], ringed[index][1] - shape[index][1])
		}
		// Lap one's home straight: not moved, end to end.
		expect(moved(620)).toBeLessThan(0.5)
		expect(moved(980)).toBeLessThan(0.5)
		// The step happens in corners 1 and 2 (1,000 to 1,200 m)...
		expect(moved(1100)).toBeGreaterThan(2)
		expect(moved(1100)).toBeLessThan(18)
		// ...so the back straight and the final straight sit one whole ring in.
		expect(moved(1220)).toBeCloseTo(20, 0)
		expect(moved(1580)).toBeCloseTo(20, 0)
		expect(moved(1820)).toBeCloseTo(20, 0)
		expect(moved(2080)).toBeCloseTo(20, 0)
	})

	it("rings a course that turns a little under a full circle (Nakayama 2000's real shape: 357 degrees)", () => {
		// A circle run 357 degrees: the finish runs back over the start.
		const circle = Array.from({ length: 1001 }, (_, i) => {
			const angle = ((357 * i) / 1000) * (Math.PI / 180)
			return [500 * Math.cos(angle), 500 * Math.sin(angle)] as const
		})
		const course = { ...CHUKYO_1200, distance: 2000 }
		const ringed = withLapRings(circle, course, 20)
		expect(ringed).not.toBe(circle)
		const [x, y] = circle[1000]
		expect(Math.hypot(ringed[1000][0] - x, ringed[1000][1] - y)).toBeCloseTo(20, 0)
		// The start stays where it is.
		expect(ringed[0]).toEqual(circle[0])
	})

	it("stacks marker labels that would touch into a second lane, in the caller's order", () => {
		const markers: CourseMarker[] = [
			{ at: 900, kind: "spurt-start", label: "b" },
			{ at: 500, kind: "position-keep-end", label: "a" },
			{ at: 560, kind: "position-keep-end", label: "c" },
		]
		expect(markerLanes(markers, 1200)).toEqual([0, 0, 1])
	})
})

describe("the pointer's metre, back from a place", () => {
	it("reads a fraction of the strip back to the metre it came from, held to the race", () => {
		for (const metre of [0, 1, 533, 1199.5, 1200]) expect(fractionToMetre(metreToFraction(metre, 1200), 1200)).toBeCloseTo(metre, 6)
		expect(fractionToMetre(-0.2, 1200)).toBe(0)
		expect(fractionToMetre(1.4, 1200)).toBe(1200)
	})

	it("reads a point of the drawn track back to its metre, each lap on its own ring", () => {
		for (const course of [CHUKYO_1200, KAWASAKI_2100, NAKAYAMA_3600]) {
			const shape = withLapRings(schematicShape(course), course, 40)
			for (let metre = 0; metre <= course.distance; metre += 37) {
				const near = metreNearPoint(shape, pointAtMetre(shape, metre, course.distance), course.distance)
				// Two metres: where a ring steps out, its path crosses itself within a few.
				expect(Math.abs(near.metre - metre)).toBeLessThan(2)
				expect(near.away).toBeLessThan(0.01)
			}
		}
	})

	it("gives a point beside the track the nearest metre and how far off it is", () => {
		const line = Array.from({ length: 1001 }, (_, i) => [i, 0] as const)
		expect(metreNearPoint(line, [250.5, 30], 2000)).toEqual({ metre: 501, away: 30 })
		// Past the finish, the finish.
		expect(metreNearPoint(line, [1010, 0], 2000)).toEqual({ metre: 2000, away: 10 })
	})
})

describe("a race over its own ground, as one loop", () => {
	const lapsOf = (shape: Shape, distance: number) => lapGround(shape, distance).laps.map((lap) => [Math.round(lap.start), Math.round(lap.end)])

	it("leaves a race that never runs its own ground twice as it is, one lap", () => {
		const shape = schematicShape(CHUKYO_1200)
		const ground = lapGround(shape, 1200)
		expect(ground.shape).toBe(shape)
		expect(ground.laps).toEqual([{ start: 0, end: 1200 }])
		expect(ground.passes.every((members) => members.length === 1)).toBe(true)
	})

	it("counts a lap as one circuit from the gate, so no lap runs its own ground twice", () => {
		// Two laps for a race that only starts on its home straight, three where
		// the gate's stretch is run three times.
		for (const [course, count] of [[NAKAYAMA_2000, 2], [HANSHIN_2200, 2], [KAWASAKI_2100, 2], [NAKAYAMA_2500, 2], [NAKAYAMA_3600, 3]] as const) {
			const { laps, passes } = lapGround(schematicShape(course), course.distance)
			expect(laps).toHaveLength(count)
			// End to end, gate to finish.
			expect(laps[0].start).toBe(0)
			expect(laps.at(-1)!.end).toBe(course.distance)
			laps.slice(1).forEach((lap, n) => expect(lap.start).toBe(laps[n].end))
			passes.forEach((members, i) => {
				const metre = (index: number) => (index / 1000) * course.distance
				const start = Math.max(...laps.map((lap) => lap.start).filter((each) => each <= metre(i)))
				expect(members.filter((other) => other < i && metre(other) >= start)).toEqual([])
			})
		}
	})

	it("finds the laps on real paths, whose passes run a metre or two apart", () => {
		expect(lapsOf(KYOTO_3200_SHAPE, 3200)).toEqual([[0, 1830], [1830, 3200]])
		// The outer course, then the inner one.
		expect(lapsOf(HANSHIN_3200_SHAPE, 3200)).toEqual([[0, 2051], [2051, 3200]])
	})

	it("lays every later pass on the first one's line, and leaves ground run once where it is", () => {
		for (const shape of [KYOTO_3200_SHAPE, HANSHIN_3200_SHAPE]) {
			const { shape: loop, laps, passes } = lapGround(shape, 3200)
			const gaps: number[] = []
			loop.forEach((point, i) => {
				// 45 m either side: clear of where a pass joins the loop or parts from it, which is eased.
				const around = passes.slice(Math.max(0, i - 14), i + 15).map((members, k) => members[0] < Math.max(0, i - 14) + k)
				if (!around.includes(true)) expect(point).toEqual(shape[i])
				if (around.includes(false)) return
				if (metreNearPoint(shape, shape[i], 3200, { lap: laps[0] }).away < 3) gaps.push(metreNearPoint(loop, point, 3200, { lap: laps[0] }).away)
			})
			gaps.sort((a, b) => a - b)
			expect(gaps.length).toBeGreaterThan(100)
			// Centimetres on a track drawn 25 m wide; the last few, about to part, under a metre.
			expect(gaps[Math.floor(gaps.length / 2)]).toBeLessThan(0.1)
			expect(gaps.at(-1)).toBeLessThan(1)
			// No heap of points at the gate, nor a step anywhere: each still leads on to the next.
			for (let i = 1; i < loop.length; i++) {
				const step = Math.hypot(loop[i][0] - loop[i - 1][0], loop[i][1] - loop[i - 1][1])
				expect(step).toBeGreaterThan(2.5)
				expect(step).toBeLessThan(4)
			}
		}
	})

	it("reads a point of the loop as the pass on top, or as the shown lap's own", () => {
		const { shape, laps } = lapGround(KYOTO_3200_SHAPE, 3200)
		const at = (metre: number) => pointAtMetre(shape, metre, 3200)
		// Corner 3, on lap one (500 m) and lap two: the whole race shows lap two there.
		const later = metreNearPoint(shape, at(500), 3200, { onTop: 12 }).metre
		expect(later).toBeGreaterThan(laps[1].start)
		expect(metreNearPoint(shape, at(500), 3200, { lap: laps[0] }).metre).toBeCloseTo(500, 0)
		expect(metreNearPoint(shape, at(500), 3200, { lap: laps[1] }).metre).toBeCloseTo(later, 0)
		// The home straight's far end is run on lap one only: nothing on top of it.
		expect(metreNearPoint(shape, at(1500), 3200, { onTop: 12 }).metre).toBeCloseTo(1500, 0)
		expect(metreNearPoint(shape, at(1500), 3200, { lap: laps[1] }).away).toBeGreaterThan(50)
		// Beside the track, on no surface: still the later pass.
		const [x, y] = at(300)
		expect(metreNearPoint(shape, [x, y - 20], 3200, { onTop: 12 }).metre).toBeGreaterThan(laps[1].start)
	})

	it("gives a lap its share of a stretch, but not a scrap over the line", () => {
		const lap = { start: 1000, end: 2000 }
		expect(lapShare(900, 1200, null)).toEqual({ start: 900, end: 1200 })
		expect(lapShare(900, 1200, lap)).toEqual({ start: 1000, end: 1200 })
		expect(lapShare(1900, 2200, lap)).toEqual({ start: 1900, end: 2000 })
		expect(lapShare(200, 900, lap)).toBeNull()
		expect(lapShare(2000, 2100, lap)).toBeNull()
		// 4 m of it: the other lap's, which has the rest.
		expect(lapShare(1996, 2200, lap)).toBeNull()
		expect(lapShare(800, 1004, lap)).toBeNull()
		// Starting just before the line, it keeps the metre it is known by.
		expect(lapShare(994, 1300, lap)).toEqual({ start: 994, end: 1300 })
		// A stretch that short to begin with is all there is of it.
		expect(lapShare(1500, 1506, lap)).toEqual({ start: 1500, end: 1506 })
	})
})

describe("what is at a metre", () => {
	it("names the phase, the corner or straight and the hill, the later one on a boundary", () => {
		expect(courseAt(CHUKYO_1200, 0).names).toEqual(["Early-race", "Straight"])
		expect(courseAt(CHUKYO_1200, 550).names).toEqual(["Mid-race", "Corner 4", "Downhill 1%"])
		expect(courseAt(CHUKYO_1200, 800).names).toEqual(["Late-race", "Final straight", "Downhill 1%"])
		expect(courseAt(CHUKYO_1200, 1200).names).toEqual(["Last spurt", "Final straight"])
	})

	it("tells the laps apart, and says nothing of a stretch the game leaves out", () => {
		expect(courseAt(NAKAYAMA_3600, 300).names).toEqual(["Early-race", "Corner 1", "Uphill 1.5%"])
		expect(courseAt(NAKAYAMA_3600, 1980).names).toEqual(["Mid-race", "Corner 1", "Uphill 1.5%"])
		// Santa Anita opens with 200 m in neither list.
		expect(courseAt(SANTA_ANITA_2400, 100).names).toEqual(["Early-race"])
	})
})
