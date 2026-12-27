/**
 * How the course map is drawn, at the top of the Layers menu (owner,
 * 2026-12-22, to clear the map's row): Strip | Track | Both, and while a track
 * is showing, the track's color. Its shape, Schematic | Real shape, was here too
 * until readers missed it; it is on the map's row (CourseShapeControls).
 *
 * The map in place and the bar stuck to the top each keep their own view
 * (courseMapStore, `StuckView`), so the view comes in as a prop. The color is
 * one choice for both, kept on the device (courseShapeStore).
 */
import { setTrackColours, TRACK_COLOUR_OPTIONS, useTrackColours, type TrackColours } from "../../services/courseShapeStore"
import type { StuckView } from "../../services/courseMapStore"
import Segmented from "./Segmented"

const VIEW_OPTIONS: { value: StuckView; label: string }[] = [{ value: "strip", label: "Strip" }, { value: "track", label: "Track" }, { value: "both", label: "Both" }]

export default function CourseViewChoices({ label, view, onView }: {
	/** The view group's name for a screen reader ("Map view", or the stuck bar's). */
	label: string
	view: StuckView
	onView: (next: StuckView) => void
}) {
	const colours = useTrackColours()
	return (
		// The short names are for the eye; each group carries its full name.
		<div className="grid grid-cols-[2.75rem_minmax(0,1fr)] items-center gap-x-3 gap-y-2 text-xs font-semibold text-gray-400">
			<span aria-hidden="true">View</span>
			<Segmented fill label={label} value={view} onChange={onView} options={VIEW_OPTIONS} />
			{view !== "strip" && (
				<>
					<span aria-hidden="true">Color</span>
					<Segmented<TrackColours> fill label="Track colors" value={colours} onChange={setTrackColours} options={TRACK_COLOUR_OPTIONS} />
				</>
			)}
		</div>
	)
}
