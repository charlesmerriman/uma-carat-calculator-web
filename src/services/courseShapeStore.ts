/**
 * The course map's track view, as this device prefers it: a course that runs
 * over its own ground with its laps pulled apart ("Schematic") or as the one
 * loop it is ("Real shape"; components/course/CourseSection.tsx,
 * notes/course-real-shape-plan.md), and the surface coloured by race phase or by corners and
 * straights (the team, 2026-11-06). Per-device conveniences.
 *
 * External stores (useSyncExternalStore) like themeStore.ts, because /app is
 * prerendered and a render that reads localStorage throws in Node. The server
 * snapshot is the default ("apart", "phase"), so the build-time HTML and the
 * first hydrating render agree; a remembered choice takes over right after.
 */
import { useSyncExternalStore } from "react"

export type CourseLapsChoice = "apart" | "loop"
export type TrackColours = "phase" | "course"

/** The strip's row names: Phase colours the track like the Phase row, Course like the Course row. */
export const TRACK_COLOUR_OPTIONS: { value: TrackColours; label: string }[] = [{ value: "phase", label: "Phase" }, { value: "course", label: "Course" }]

/** One remembered choice: `fallback` unless storage holds `other`. */
function choiceStore<T extends string>(key: string, fallback: T, other: T) {
	const listeners = new Set<() => void>()
	let snapshot: T | null = null

	const read = (): T => {
		try {
			return localStorage.getItem(key) === other ? other : fallback
		} catch {
			// Storage blocked: the default, and a choice lasts this page's life.
			return fallback
		}
	}
	const subscribe = (listener: () => void) => {
		listeners.add(listener)
		return () => listeners.delete(listener)
	}

	const use = (): T => useSyncExternalStore(subscribe, () => (snapshot ??= read()), () => fallback)
	const set = (choice: T) => {
		snapshot = choice
		try {
			localStorage.setItem(key, choice)
		} catch {
			// Storage blocked: the choice lasts this page's life.
		}
		listeners.forEach((listener) => listener())
	}
	return { use, set }
}

// A key of its own: under the old one, `uma-course-map-shape`, "schematic" meant
// a different drawing (the oval worked out from the record), so nothing reads it now.
const laps = choiceStore<CourseLapsChoice>("uma-course-map-laps", "apart", "loop")
const colours = choiceStore<TrackColours>("uma-course-map-colours", "phase", "course")

export const useCourseLapsChoice = laps.use
export const setCourseLapsChoice = laps.set
export const useTrackColours = colours.use
export const setTrackColours = colours.set
