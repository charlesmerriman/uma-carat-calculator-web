/**
 * How wide the course's track is drawn, for its callouts to be laid out in.
 * They are HTML at a fixed size, so a layout made for the widest box and
 * squeezed into a narrower one runs chips into each other and off the edge: a
 * 358px layout on a 320px phone's 278, and the guide's 1,000px one on a tablet
 * or beside the Skills column. Before the element is measured (and where
 * nothing measures it), the widest.
 */
import { useCallback, useState } from "react"

// The box CourseTrack is laid out in when nobody says otherwise: a computer's.
const WIDEST_PX = 1000
// Only a phone's box is narrower than this (the desktop track starts at
// Tailwind's sm, 640px), and there the desktop track is hidden.
const DESKTOP_LEAST_PX = 480

export interface TrackWidths {
	/** For the desktop's track. A phone hides it, so there it keeps the widest and is never laid out again. */
	desktopPx: number
	/** For a phone's track, at most `phoneWidest`. */
	phonePx: number
}

/** The ref goes on the box both tracks fill. */
export function useTrackWidth(phoneWidest: number): [(element: HTMLElement | null) => (() => void) | undefined, TrackWidths] {
	const [width, setWidth] = useState(WIDEST_PX)
	// A ref callback: it measures as the element arrives, before the first paint, and again as it changes size.
	const ref = useCallback((element: HTMLElement | null) => {
		if (!element || typeof ResizeObserver === "undefined") return
		const measure = () => {
			const inside = Math.floor(element.getBoundingClientRect().width)
			// 0 while hidden.
			if (inside > 0) setWidth(Math.min(WIDEST_PX, inside))
		}
		measure()
		const observer = new ResizeObserver(measure)
		observer.observe(element)
		return () => observer.disconnect()
	}, [])
	return [ref, { desktopPx: width < DESKTOP_LEAST_PX ? WIDEST_PX : width, phonePx: Math.min(phoneWidest, width) }]
}
