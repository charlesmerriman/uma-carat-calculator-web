import { useEffect, useRef } from "react"
import { draw, move, throwBurst, type Burst, type Particle } from "./particles"

/** A phone's 3x screen would triple the pixels of something that is only confetti. */
const MAX_SHARPNESS = 2
/** A frame longer than this is a stall, and the pieces wait for it rather than jump. */
const LONGEST_FRAME_MS = 50

/**
 * One show's loose pieces (particles.ts), over whatever it fills. Its loop starts
 * with the bursts it is given and stops by itself when the last piece is gone, so
 * an idle window costs nothing. Give it a `key` per show; unmounting it, or
 * hiding the tab, ends it on the spot. Nothing in it can be pressed or read out.
 */
export function ShowCanvas({ bursts, className = "" }: { bursts: Burst[]; className?: string }) {
	const canvasRef = useRef<HTMLCanvasElement>(null)

	useEffect(() => {
		const canvas = canvasRef.current
		// No drawing surface (a test, or a browser that ran out of them): no confetti, and nothing else changes.
		const context = canvas?.getContext?.("2d")
		if (!canvas || !context || bursts.length === 0) return
		const width = canvas.clientWidth
		const height = canvas.clientHeight
		const sharpness = Math.min(window.devicePixelRatio || 1, MAX_SHARPNESS)
		canvas.width = width * sharpness
		canvas.height = height * sharpness
		context.scale(sharpness, sharpness)

		const area = canvas.getBoundingClientRect()
		let waiting = bursts.map((burst): Burst => {
			const box = burst.over && canvas.parentElement?.querySelector(burst.over)?.getBoundingClientRect()
			return box ? { ...burst, x: (box.left + box.width / 2 - area.left) / width, y: (box.top + box.height / 2 - area.top) / height } : burst
		}).sort((one, other) => one.at - other.at)
		let live: Particle[] = []
		let last: number | null = null
		let clock = 0
		let frame = requestAnimationFrame(function next(now) {
			const passed = last === null ? 0 : now - last
			last = now
			clock += passed
			while (waiting.length > 0 && waiting[0].at <= clock) {
				live.push(...throwBurst(waiting[0], width, height))
				waiting = waiting.slice(1)
			}
			live = live.filter((particle) => move(particle, Math.min(passed, LONGEST_FRAME_MS) / 1000))
			context.clearRect(0, 0, width, height)
			for (const particle of live) draw(context, particle)
			if (live.length > 0 || waiting.length > 0) frame = requestAnimationFrame(next)
		})
		const stop = () => {
			cancelAnimationFrame(frame)
			context.clearRect(0, 0, width, height)
		}
		const onHidden = () => {
			if (document.hidden) stop()
		}
		document.addEventListener("visibilitychange", onHidden)
		return () => {
			stop()
			document.removeEventListener("visibilitychange", onHidden)
		}
	}, [bursts])

	return <canvas ref={canvasRef} aria-hidden="true" className={`pointer-events-none absolute inset-0 h-full w-full ${className}`} />
}
