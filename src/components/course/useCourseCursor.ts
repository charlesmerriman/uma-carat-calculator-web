/**
 * Where the reader is pointing on the course map, shared by the drawings that
 * show it: point at the strip and the track marks the same metre, and the
 * other way round.
 *
 * WHY A STORE OF ITS OWN, and not state in CourseSection or a field in
 * courseMapStore: a pointer moves every frame. State in CourseSection would
 * redraw the whole block each time (the track's label layout, every layer
 * span), and courseMapStore's listeners measure the block on every change. So
 * the metre lives here, one cursor per map, and only the small pieces in
 * CourseCursor.tsx listen. The drawings themselves never re-render for it.
 *
 * It sits beside the skill hover (`preview`), never in it: that is WHICH SKILL
 * is under the pointer, this is WHICH METRE. Both can be on at once.
 */
import { useEffect, useId, useRef, useSyncExternalStore, type PointerEvent as ReactPointerEvent } from "react"

export interface CursorSpot {
	/** Whole metres, what the readout prints, so a move inside one metre changes nothing. */
	metre: number
	/** Which drawing is being pointed at (useCursorReader's id): it alone shows the words. */
	by: string
}

export interface CourseCursor {
	get: () => CursorSpot | null
	set: (next: CursorSpot | null) => void
	subscribe: (listener: () => void) => () => void
}

export function createCourseCursor(): CourseCursor {
	let spot: CursorSpot | null = null
	const listeners = new Set<() => void>()
	return {
		get: () => spot,
		set: (next) => {
			if (spot?.metre === next?.metre && spot?.by === next?.by) return
			spot = next
			listeners.forEach((listener) => listener())
		},
		subscribe: (listener) => {
			listeners.add(listener)
			return () => listeners.delete(listener)
		},
	}
}

/** One fact read off the cursor; the caller re-renders only when that fact changes. */
export function useCursor<T extends string | number | null>(cursor: CourseCursor, read: (spot: CursorSpot | null) => T): T {
	// Nobody is pointing at a prerendered page.
	return useSyncExternalStore(cursor.subscribe, () => read(cursor.get()), () => read(null))
}

// A finger that slid further than this was scrolling, not tapping.
const TAP_SLOP_PX = 10
/** On every drawing that reads the pointer: a tap outside them all takes the mark away. */
const READER = "data-course-reader"

/**
 * The pointer's side: handlers for a drawing's outer box. `metreAt` turns a
 * place on the screen into a metre, or null where the drawing has none.
 *
 * A mouse (or a pen) marks the spot while it is over the drawing. A FINGER
 * marks it with a tap, and the mark stays until a tap elsewhere: a drag has to
 * go on scrolling the phone's strip sideways and the page up and down, so it is
 * never read. `taps` false leaves a tap to the drawing's own use.
 */
export function useCursorReader(cursor: CourseCursor, metreAt: (clientX: number, clientY: number, touch: boolean) => number | null, taps = true) {
	const id = useId()
	const down = useRef<{ x: number; y: number } | null>(null)

	useEffect(() => {
		const clear = () => {
			if (cursor.get()?.by === id) cursor.set(null)
		}
		const onDown = (event: PointerEvent) => {
			if (!(event.target instanceof Element && event.target.closest(`[${READER}]`))) clear()
		}
		window.addEventListener("pointerdown", onDown, { passive: true })
		return () => {
			window.removeEventListener("pointerdown", onDown)
			// A drawing that goes away under the pointer (the stuck bar leaving, a
			// switch of view) hears no "pointer left", so its mark goes with it.
			clear()
		}
	}, [cursor, id])

	const mark = (event: ReactPointerEvent, touch: boolean) => {
		const metre = metreAt(event.clientX, event.clientY, touch)
		cursor.set(metre === null ? null : { metre: Math.round(metre), by: id })
	}
	return {
		id,
		handlers: {
			[READER]: "",
			onPointerMove: (event: ReactPointerEvent) => {
				if (event.pointerType !== "touch") mark(event, false)
			},
			onPointerLeave: (event: ReactPointerEvent) => {
				// A finger "leaves" the moment it lifts, which is when its mark is set.
				if (event.pointerType !== "touch") cursor.set(null)
			},
			onPointerDown: (event: ReactPointerEvent) => {
				down.current = { x: event.clientX, y: event.clientY }
			},
			// Never reached by a scroll: the browser cancels the pointer when it takes over.
			onPointerUp: (event: ReactPointerEvent) => {
				const from = down.current
				down.current = null
				if (event.pointerType !== "touch" || !taps || !from) return
				if (Math.hypot(event.clientX - from.x, event.clientY - from.y) <= TAP_SLOP_PX) mark(event, true)
			},
		},
	}
}
