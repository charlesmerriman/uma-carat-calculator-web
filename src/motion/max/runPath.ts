/**
 * The way she runs along the forecast (runner.ts plays it), worked out before she
 * sets off, so the browser can move her and the line by itself.
 */
import { heightAt, type Corner } from "../forecast"

export const RUN_MS = 2_900
/** One step of the run is a frame; the browser gets every other one and draws the rest. */
const FRAMES = Math.round(RUN_MS / (1000 / 60))
const KEEP_EVERY = 2
/** How much of the way down to a lower line she falls in a frame. */
const FALL = 0.34

export interface RunStep {
	/** 0 to 1 through the run. */
	at: number
	t: number
	/** Where her feet are, in carats: behind the line for a moment after a drop. */
	ground: number
}

/** Off the gate at a steady pace, easing off at the line. */
const pace = (at: number) => (1 - (1 - at) ** 1.35) * 0.92 + at * at * 0.08

/** The free carats on a day; on a banner's day, what is left after its pulls. */
export function caratsOn(line: readonly Corner[], t: number): number {
	const thatDay = line.filter((corner) => corner.t === t)
	return (thatDay[thatDay.length - 1] ?? heightAt(line, t)).value
}

export function runSteps(line: readonly Corner[], start: number, end: number): RunStep[] {
	const steps: RunStep[] = []
	let ground = caratsOn(line, start)
	for (let frame = 0; frame <= FRAMES; frame++) {
		const at = frame / FRAMES
		const t = frame === FRAMES ? end : start + (end - start) * pace(at)
		ground += (caratsOn(line, t) - ground) * FALL
		if (frame === FRAMES) ground = caratsOn(line, end)
		if (frame % KEEP_EVERY === 0 || frame === FRAMES) steps.push({ at, t, ground })
	}
	return steps
}

/** When she reaches a date, 0 to 1 through the run. */
export function reaches(steps: readonly RunStep[], t: number): number {
	const next = steps.findIndex((step) => step.t >= t)
	if (next <= 0) return next === 0 ? 0 : 1
	const [a, b] = [steps[next - 1], steps[next]]
	return a.at + ((t - a.t) / (b.t - a.t)) * (b.at - a.at)
}
