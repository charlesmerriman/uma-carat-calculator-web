import { onceShown } from "./play"

/**
 * One thing that moves: its way, the first keyframe where it is held until then, and how it goes.
 * With a `letGo` it is the caller who holds it, in a cheaper way, and who lets go.
 */
export type Move = readonly [element: HTMLElement, way: Keyframe[], how: KeyframeAnimationOptions, letGo?: () => void]

/** How many that wait their turn set off in one frame: forty at once is a long task on a slow computer. */
const AT_A_TIME = 8

/**
 * MANY THINGS SET OFF AT ONCE: held where they were in the frame that answers a press, and off
 * once that one is on the screen, 50 ms later. Each that moves gets a layer of its own, and forty
 * of them made in the answer's own frame hold it up by 5 ms, or 20 on a slow computer.
 *
 * One with a `delay` is held until its turn comes and only then gets its layer, a few in a frame.
 *
 * It holds by inline style, so never use it on an element whose `transform`, `opacity` or
 * `clip-path` the page writes itself. `allOff` is called once, when nothing is held any more. Returns
 * how to end it, wherever it is.
 */
export function setOff(moves: readonly Move[], allOff = () => {}): () => void {
	const letGo = ([{ style }, , , own]: Move) => {
		if (own) own()
		else style.transform = style.clipPath = style.opacity = ""
	}
	for (const [{ style }, [{ transform, clipPath, opacity }], , own] of moves) {
		if (own) continue
		// Nobody sees where one is that isn't seen, and a place to hold it in is more to lay out.
		style.transform = opacity === 0 ? "" : String(transform ?? "")
		style.clipPath = String(clipPath ?? "")
		style.opacity = String(opacity ?? "")
	}
	const turnOf = ([, , { delay = 0 }]: Move) => delay
	const running: Animation[] = []
	const go = (move: Move) => {
		letGo(move)
		running.push(move[0].animate(move[1], { fill: "backwards", ...move[2], delay: 0 }))
	}
	let frame = 0
	const callOff = onceShown(() => {
		const began = performance.now()
		for (const move of moves) if (turnOf(move) <= 0) go(move)
		const waiting = moves.filter((move) => turnOf(move) > 0).sort((one, other) => turnOf(one) - turnOf(other))
		const next = () => {
			for (let count = 0; count < AT_A_TIME && waiting.length > 0 && turnOf(waiting[0]) <= performance.now() - began; count++) go(waiting.shift()!)
			if (waiting.length > 0) frame = requestAnimationFrame(next)
			else allOff()
		}
		next()
	})
	return () => {
		callOff()
		cancelAnimationFrame(frame)
		moves.forEach(letGo)
		allOff()
		for (const animation of running) animation.cancel()
	}
}
