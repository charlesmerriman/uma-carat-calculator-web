/**
 * The course map's track view, as this device prefers it: the real shape or
 * the schematic (components/course/CourseSection.tsx; notes/course-map-plan.md,
 * "The toggle"), and the surface coloured by race phase or by corners and
 * straights (the team, 2026-11-06). Per-device conveniences.
 *
 * Two choiceStores (services/choiceStore.ts). Their server snapshot is the
 * default ("real", "phase"), so the build-time HTML and the first hydrating
 * render agree; a remembered choice takes over right after.
 */
import { choiceStore } from "./choiceStore"

export type CourseShapeChoice = "real" | "schematic"
export type TrackColours = "phase" | "course"

/** The strip's row names: Phase colours the track like the Phase row, Course like the Course row. */
export const TRACK_COLOUR_OPTIONS: { value: TrackColours; label: string }[] = [{ value: "phase", label: "Phase" }, { value: "course", label: "Course" }]

const shape = choiceStore<CourseShapeChoice>("uma-course-map-shape", "real", "schematic")
const colours = choiceStore<TrackColours>("uma-course-map-colours", "phase", "course")

export const useCourseShapeChoice = shape.use
export const setCourseShapeChoice = shape.set
export const useTrackColours = colours.use
export const setTrackColours = colours.set
