/**
 * How a course that runs over its own ground is drawn, on the map's own row
 * (owner, 2026-12-27: in the Layers menu readers missed it): Schematic | Real
 * shape, and on Real shape a button per lap (CourseLapButtons). Nothing on a
 * course where both are one drawing (`choice` null: one lap, no real shape, or
 * the shape is still on its way). The choice is kept on the device
 * (courseShapeStore).
 */
import { setCourseLapsChoice, type CourseLapsChoice } from "../../services/courseShapeStore"
import CourseLapButtons from "./CourseLapButtons"
import Segmented from "./Segmented"
import type { CourseLaps } from "./useCourseLaps"

const SHAPE_OPTIONS: { value: CourseLapsChoice; label: string }[] = [{ value: "apart", label: "Schematic" }, { value: "loop", label: "Real shape" }]

/** Schematic | Real shape, on its own (a phone has the laps on a line under it). */
export function ShapeSwitch({ value }: { value: CourseLapsChoice }) {
	return <Segmented label="Track shape" value={value} onChange={setCourseLapsChoice} options={SHAPE_OPTIONS} />
}

/**
 * The lap buttons with their room kept while Schematic has no use for them, so
 * the row and the map under it stay where they are as they come and go.
 * `visibility` also takes the buttons away from the keyboard and a screen reader.
 */
export function HeldLapButtons({ choice, laps }: { choice: CourseLapsChoice; laps: CourseLaps }) {
	return <div style={{ visibility: choice === "loop" ? undefined : "hidden" }}><CourseLapButtons laps={laps} /></div>
}

/**
 * `holdLaps={false}`: no room kept for the laps. For the stuck bar, one line
 * whose spare room is the course's name and the lit skills'.
 */
export default function CourseShapeControls({ choice, laps, holdLaps = true, className = "" }: { choice: CourseLapsChoice | null; laps: CourseLaps; holdLaps?: boolean; className?: string }) {
	if (!choice) return null
	return (
		// The laps first: the switch then keeps its place at the right either way.
		<div className={`items-center gap-2 ${className}`}>
			{(holdLaps || choice === "loop") && <HeldLapButtons choice={choice} laps={laps} />}
			<ShapeSwitch value={choice} />
		</div>
	)
}
