/**
 * How the course map is drawn, at the top of the Layers menu (owner,
 * 2026-12-22: as three switches on the map's row they were most of its
 * buttons): Strip | Track | Both, and while a track is showing, the track's
 * color and shape.
 *
 * The map in place and the bar stuck to the top each keep their own view
 * (courseMapStore, `StuckView`), so the view comes in as a prop. The color and
 * the shape are one choice for both, kept on the device (courseShapeStore).
 */
import { setCourseShapeChoice, setTrackColours, TRACK_COLOUR_OPTIONS, useTrackColours, type CourseShapeChoice, type TrackColours } from "../../services/courseShapeStore"
import type { StuckView } from "../../services/courseMapStore"
import Segmented from "./Segmented"

const VIEW_OPTIONS: { value: StuckView; label: string }[] = [{ value: "strip", label: "Strip" }, { value: "track", label: "Track" }, { value: "both", label: "Both" }]
const SHAPE_OPTIONS: { value: CourseShapeChoice; label: string }[] = [{ value: "real", label: "Real shape" }, { value: "schematic", label: "Schematic" }]

export default function CourseViewChoices({ label, view, onView, shape }: {
	/** The view group's name for a screen reader ("Map view", or the stuck bar's). */
	label: string
	view: StuckView
	onView: (next: StuckView) => void
	/** The shape being drawn, or null for a course with no real shape (or one still loading): nothing to choose. */
	shape: CourseShapeChoice | null
}) {
	const colours = useTrackColours()
	return (
		// The short names are for the eye; each group carries its full name. Their
		// column has a set width, or the switches would shift as "Shape" arrives.
		<div className="grid grid-cols-[2.75rem_minmax(0,1fr)] items-center gap-x-3 gap-y-2 text-xs font-semibold text-gray-400">
			<span aria-hidden="true">View</span>
			<Segmented fill label={label} value={view} onChange={onView} options={VIEW_OPTIONS} />
			{view !== "strip" && (
				<>
					<span aria-hidden="true">Color</span>
					<Segmented<TrackColours> fill label="Track colors" value={colours} onChange={setTrackColours} options={TRACK_COLOUR_OPTIONS} />
				</>
			)}
			{/* Last, since it arrives with the shape's fetch: nothing above it moves under the pointer. */}
			{view !== "strip" && shape && (
				<>
					<span aria-hidden="true">Shape</span>
					<Segmented fill label="Track shape" value={shape} onChange={setCourseShapeChoice} options={SHAPE_OPTIONS} />
				</>
			)}
		</div>
	)
}
