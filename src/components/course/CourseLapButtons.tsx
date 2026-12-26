/**
 * All laps | Lap 1 | Lap 2: which lap of the one loop is drawn, on a course
 * that runs over its own ground (useCourseLaps; notes/course-real-shape-plan.md).
 * Nothing on a course of one lap.
 */
import type { CourseLaps } from "./useCourseLaps"
import Segmented from "./Segmented"

export default function CourseLapButtons({ laps }: { laps: CourseLaps }) {
	if (laps.count < 2) return null
	return (
		<Segmented
			label="Lap"
			value={laps.lap === null ? "all" : String(laps.lap)}
			onChange={(next) => laps.setLap(next === "all" ? null : Number(next))}
			options={[
				{ value: "all", label: "All laps" },
				...Array.from({ length: laps.count }, (_, index) => ({ value: String(index), label: `Lap ${index + 1}` })),
			]}
		/>
	)
}
