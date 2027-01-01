import { MOVE_MS, canPlay, onceShown } from "./play"
import { drawLine } from "./tick"
import "./savedTick.css"

/**
 * SAVING ENDS IN A TICK. Oguri finishes the turn she is in, upright, and turns
 * over like a coin; on her back is the tick, which stands a moment and goes.
 *
 * All of it is handed to the browser at once, so a page that is still busy with
 * the save's answer doesn't hold it up.
 */

const TURN_MS = 460
/** When the coin is edge on, as a part of its turn: the sides change places then. */
const EDGE = 0.42
/** She is nearly upright when the coin starts to turn. */
const EARLY_MS = 60

const coinAt = (degrees: number, scale: number) => `perspective(120px) rotateY(${degrees}deg) scale(${scale})`

/** Returns how to end it at once. `gone`: she and the tick have left. */
export function turnOver(coin: HTMLElement, stays: number, gone: () => void): (() => void) | undefined {
	const [oguri, tick] = [coin.querySelector("img"), coin.querySelector("svg")]
	if (!canPlay() || !oguri || !tick) return undefined
	// She goes on turning for the moment, and the tick waits behind her (savedTick.css).
	coin.dataset.turns = ""
	const running: Animation[] = []
	let endLine = () => {}
	let leaves = 0
	// Not in the frame that brings the message and the new figures: six things handed over there make it late.
	const callOff = onceShown(() => {
		// How far round she is, from the timing alone: asking the page would lay it out.
		const round = oguri.getAnimations()[0]?.effect?.getComputedTiming().progress ?? 0
		const upright = Math.max(120, (1 - round) * 576)
		const turns = upright - EARLY_MS
		const edge = turns + TURN_MS * EDGE
		const goes = turns + TURN_MS + stays
		// By opacity: `backface-visibility` needs a 3D scene, and WebKit showed both sides at once.
		const side = (face: Element, opacity: [number, number]) => face.animate({ opacity }, { duration: 1, delay: edge, fill: "both" })
		running.push(
			oguri.animate([{ transform: `rotate(${round}turn)` }, { transform: "rotate(1turn)" }], { duration: upright, easing: "cubic-bezier(0.3, 0.6, 0.5, 1)", fill: "forwards" }),
			coin.animate(
				[
					{ transform: coinAt(0, 1), easing: "cubic-bezier(0.5, 0, 0.8, 0.6)" },
					{ transform: coinAt(90, 1.12), offset: EDGE, easing: "cubic-bezier(0.2, 0.5, 0.3, 1)" },
					{ transform: coinAt(196, 1.04), offset: 0.8, easing: "ease-in-out" },
					{ transform: coinAt(180, 1) },
				],
				{ duration: TURN_MS, delay: turns, fill: "both" }
			),
			side(oguri, [1, 0]),
			side(tick, [0, 1]),
			tick.animate([{ scale: 1 }, { scale: 1.12, offset: 0.35, easing: "ease-in" }, { scale: 0 }], { duration: MOVE_MS, delay: goes, fill: "forwards", easing: "ease-out" })
		)
		endLine = drawLine(tick, edge)
		leaves = window.setTimeout(gone, goes + MOVE_MS)
	})
	return () => {
		callOff()
		clearTimeout(leaves)
		for (const animation of running) animation.cancel()
		endLine()
		delete coin.dataset.turns
	}
}
