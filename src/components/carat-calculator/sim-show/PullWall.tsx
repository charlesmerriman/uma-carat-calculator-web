import { useEffect, useRef } from "react"
import { PRISM } from "./particles"
import { isHeld, type PullTier } from "./pullTiers"
import { WALL_MS } from "./revealTimes"
import { tileMiddle, wallShape } from "./wall"

/** How long one tile takes to pop in. The rest of the wall's time is the sweep. */
const POP_MS = 130


/**
 * Every pull of a "Pull all", sweeping over the stage in order: plain for an R,
 * gold for an SR, the foil's colours for an SSR. One canvas, because two hundred elements
 * popping in is what a phone can't do smoothly. It stops drawing when the last
 * tile is in.
 */
export function PullWall({ tiers }: { tiers: PullTier[] }) {
	const canvasRef = useRef<HTMLCanvasElement>(null)

	useEffect(() => {
		const canvas = canvasRef.current
		const context = canvas?.getContext?.("2d")
		if (!canvas || !context) return
		const width = canvas.clientWidth
		const height = canvas.clientHeight
		const sharpness = Math.min(window.devicePixelRatio || 1, 2)
		canvas.width = width * sharpness
		canvas.height = height * sharpness
		context.scale(sharpness, sharpness)

		const style = getComputedStyle(canvas)
		// The stage's own colours (simShow.css), so every theme has its own.
		const plain = style.getPropertyValue("--sim-tile-low").trim()
		const gold = style.getPropertyValue("--sim-tile-middle").trim()
		const shape = wallShape(tiers.length, width, height)
		let first: number | null = null
		let frame = requestAnimationFrame(function next(now) {
			first ??= now
			const passed = now - first
			context.clearRect(0, 0, width, height)
			for (let index = 0; index < tiers.length; index++) {
				const age = (passed - (index / tiers.length) * (WALL_MS - POP_MS)) / POP_MS
				// The tiles come in order, so nothing after this one has started either.
				if (age <= 0) break
				const grown = Math.min(age, 1)
				const top = isHeld(tiers[index])
				const size = (shape.cell - Math.max(1, shape.cell * 0.14)) * (top ? 1.1 : 0.55 + 0.45 * grown)
				const { x, y } = tileMiddle(shape, index)
				context.globalAlpha = grown
				if (top) {
					const foil = context.createLinearGradient(x - size / 2, y - size / 2, x + size / 2, y + size / 2)
					;[PRISM[0], "#c9a6ff", PRISM[2], "#e4ff9a"].forEach((color, stop) => foil.addColorStop(stop / 3, color))
					context.fillStyle = foil
				} else {
					context.fillStyle = tiers[index] === "middle" ? gold : plain
				}
				context.beginPath()
				context.roundRect(x - size / 2, y - size / 2, size, size, size * 0.18)
				context.fill()
			}
			if (passed < WALL_MS) frame = requestAnimationFrame(next)
		})
		return () => cancelAnimationFrame(frame)
	}, [tiers])

	return <canvas ref={canvasRef} aria-hidden="true" className="sim-wall absolute inset-3 h-[calc(100%-1.5rem)] w-[calc(100%-1.5rem)]" />
}
