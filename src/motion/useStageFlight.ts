import { useEffect, useRef } from "react"
import { useMotionCode } from "./play"

const loadStageFlight = () => import("./timeline/stageFlight")

/**
 * For a button that stages a banner anywhere but on the Timeline's own cards:
 * call it with the button as it is pressed, and the banner's pictures fly to the
 * Calculator's icon (timeline/stageFlight.ts). Which pictures: the nearest
 * `data-stages` round the button, and what is marked `data-stage-art` in it, or
 * every framed uma and card when nothing is.
 */
export function useStageFlight(): (button: HTMLElement) => void {
	const motion = useMotionCode(loadStageFlight)
	const current = useRef(motion)
	useEffect(() => {
		current.current = motion
		return () => motion?.landFlights()
	}, [motion])
	return (button) => current.current?.flyToCalculator(button)
}
