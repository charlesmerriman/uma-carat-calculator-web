/**
 * A course's laps on its real shape, and the one the reader picked. The guide's
 * map and the Timeline's drawer each keep their own pick, for as long as they
 * are on the page.
 */
import { useState } from "react"
import type { RaceCourse } from "../../types"
import { lapGround, type Shape } from "../../utils/courseGeometry"

export interface CourseLaps {
	/** How many laps it runs: 1 where it never runs its own ground twice, 0 with no real shape to tell by. */
	count: number
	/** The lap to draw on its own (0 is lap 1), or null for the whole race. */
	lap: number | null
	setLap: (lap: number | null) => void
}

export function useCourseLaps(course: RaceCourse, realShape: Shape | null): CourseLaps {
	// Kept with the course it was picked on, so another course (the page switching
	// event) opens on All laps with no effect to reset it.
	const [picked, setPicked] = useState<{ courseId: number; lap: number | null }>({ courseId: course.id, lap: null })
	return {
		// Memoised per shape (lapGround), so asking on every render costs a lookup.
		count: realShape ? lapGround(realShape, course.distance).laps.length : 0,
		lap: picked.courseId === course.id ? picked.lap : null,
		setLap: (lap) => setPicked({ courseId: course.id, lap }),
	}
}
