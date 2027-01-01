import { onceShown } from "./play"

/** One thing that moves: its way, the first keyframe where it is held until then, and how it goes. */
export type Move = readonly [element: HTMLElement, way: Keyframe[], how: KeyframeAnimationOptions]

/**
 * MANY THINGS SET OFF AT ONCE: held where they were in the frame that answers a press, and off
 * once that one is on the screen, 50 ms later. Each that moves gets a layer of its own, and forty
 * of them made in the answer's own frame hold it up by 5 ms, or 20 on a slow computer.
 *
 * It holds by inline style, so never use it on an element whose `transform`, `opacity` or
 * `clip-path` the page writes itself. Returns how to end it, wherever it is.
 */
export function setOff(moves: readonly Move[]): () => void {
	const letGo = () => { for (const [{ style }] of moves) style.transform = style.clipPath = style.opacity = "" }
	for (const [{ style }, [{ transform, clipPath, opacity }]] of moves) {
		style.transform = String(transform ?? "")
		style.clipPath = String(clipPath ?? "")
		style.opacity = String(opacity ?? "")
	}
	let running: Animation[] = []
	const callOff = onceShown(() => {
		letGo()
		running = moves.map(([element, way, how]) => element.animate(way, { fill: "backwards", ...how }))
	})
	return () => {
		callOff()
		letGo()
		for (const animation of running) animation.cancel()
	}
}
