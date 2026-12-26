/**
 * How wide a phone's track is drawn, for its callouts to be laid out in. They
 * are HTML at a fixed size, so a layout made for 358px and squeezed into a
 * 320px phone's 278 ran chips into each other and off the edge. Before the
 * element is measured (and where nothing measures it), the widest.
 */
import { useCallback, useState } from "react"

export function usePhoneTrackWidth(widest: number): [(element: HTMLElement | null) => (() => void) | undefined, number] {
	const [width, setWidth] = useState(widest)
	// A ref callback: it measures as the element arrives, before the first paint, and again as it changes size.
	const ref = useCallback((element: HTMLElement | null) => {
		if (!element || typeof ResizeObserver === "undefined") return
		const measure = () => {
			const inside = Math.floor(element.getBoundingClientRect().width)
			// 0 while hidden (a wider screen's CSS hides the phone's block).
			if (inside > 0) setWidth(Math.min(widest, inside))
		}
		measure()
		const observer = new ResizeObserver(measure)
		observer.observe(element)
		return () => observer.disconnect()
	}, [widest])
	return [ref, width]
}
