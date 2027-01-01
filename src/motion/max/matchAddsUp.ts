import { formatPoints } from "../../utils/teamTrialsRating"
import { afterAnswer, canPlay, inWindow } from "../play"
import { createRoller } from "../roll"
import "./matchAddsUp.css"

/**
 * A MATCH THAT WAS JUST READ ADDS UP. The five races stand there with their points
 * from the first frame. Each race's points jump into the total, Sprint to Dirt, and
 * the total rolls to what that makes; then the Victory points, and it lands.
 *
 * The total a player sees meanwhile is a second figure over the real one, which
 * holds the match's own total all along: ending it is taking the second one away.
 * Any press, key or turn of the wheel does, and still does what it would have done.
 */

export interface MatchPoints {
	races: number[]
	/** 0 when the match was lost. */
	victory: number
	total: number
}

const WAIT_MS = 350
const APART_MS = 180
/** The Victory points, after the last race's. */
const VICTORY_MS = 150
const FLIGHT_MS = 300
const HOP_MS = 320
const ROLL_MS = 150
const LAST_ROLL_MS = 260
const LAND_MS = 340
const POINTS = 15
const ENDS = ["pointerdown", "keydown", "wheel", "touchmove"] as const

const HOPS: Keyframe[] = [{ transform: "none" }, { transform: "scale(1.03, 0.95)", offset: 0.2 }, { transform: "translateY(-6px)", offset: 0.5 }, { transform: "none" }]
const WORD: Keyframe[] = [{ transform: "none" }, { transform: "scale(1.16)", offset: 0.45 }, { transform: "none" }]
const NUDGE: Keyframe[] = [{ transform: "none" }, { transform: "translateY(-2px)", offset: 0.35 }, { transform: "none" }]
const LANDS: Keyframe[] = [{ transform: "none" }, { transform: "scale(1.1)", offset: 0.3 }, { transform: "scale(0.985)", offset: 0.65 }, { transform: "none" }]

const smooth = (t: number) => t * t * (3 - 2 * t)

/** From the middle of one box to the front of another in a bow, slow to leave, a little bigger on the way. */
function path(x: number, y: number): Keyframe[] {
	const up = Math.min(64, 26 + Math.hypot(x, y) * 0.07)
	return Array.from({ length: POINTS + 1 }, (_, point) => {
		const t = smooth(point / POINTS)
		const way = smooth(t)
		const bow = Math.sin(Math.PI * t)
		return { transform: `translate(${x * way}px, ${y * way - bow * up}px) scale(${0.78 + 0.3 * bow + 0.35 * t})` }
	})
}

/**
 * `match` is the banner (MatchReview.tsx), drawn and not yet painted. `onStart` comes when the first points leave.
 * Returns how to end it at once.
 */
export function addUp(match: HTMLElement, points: MatchPoints, onStart: () => void): () => void {
	const real = match.querySelector<HTMLElement>("[data-total]")
	const races = [...match.querySelectorAll<HTMLElement>("[data-race]")]
	const victory = match.querySelector<HTMLElement>("[data-victory]")
	if (!canPlay() || !real || !inWindow(real.getBoundingClientRect())) return () => {}

	const total = document.createElement("b")
	total.className = `${real.className} adds-up`
	total.dataset.figure = "start"
	total.setAttribute("aria-hidden", "true")
	total.append("0")
	// Over the real one: its offset parent is the one box it can hang in.
	Object.assign(total.style, { left: `${real.offsetLeft}px`, top: `${real.offsetTop}px` })
	real.after(total)
	real.style.opacity = "0"

	const roller = createRoller()
	roller.learn([total])
	const playing = new Set<Animation>()
	const inTheAir = new Set<HTMLElement>()
	const timers: Array<ReturnType<typeof setTimeout>> = []
	let isOver = false
	let sum = 0

	const play = (piece: Element | null, keyframes: Keyframe[], duration: number): Promise<unknown> => {
		if (!piece) return Promise.resolve()
		const animation = piece.animate(keyframes, { duration, easing: "ease-out" })
		playing.add(animation)
		return animation.finished.finally(() => playing.delete(animation))
	}
	const end = () => {
		if (isOver) return
		isOver = true
		callOff()
		for (const timer of timers) clearTimeout(timer)
		for (const name of ENDS) removeEventListener(name, end, true)
		for (const one of playing) one.cancel()
		for (const one of inTheAir) one.remove()
		roller.stop()
		real.style.opacity = ""
		total.remove()
	}

	const send = (from: Element, worth: number, isLast: boolean) => {
		const [a, b] = [from.getBoundingClientRect(), real.getBoundingClientRect()]
		const figure = document.createElement("b")
		figure.className = "g-num adds-up-points"
		figure.setAttribute("aria-hidden", "true")
		figure.textContent = formatPoints(worth)
		match.parentElement?.append(figure)
		inTheAir.add(figure)
		const [width, height] = [figure.offsetWidth, figure.offsetHeight]
		const [x, y] = [a.x + a.width / 2, a.y + a.height / 2]
		Object.assign(figure.style, { left: `${x - width / 2}px`, top: `${y - height / 2}px` })
		const flight = figure.animate(path(b.x + Math.min(70, b.width / 2) - x, b.y + b.height / 2 - y), { duration: FLIGHT_MS, fill: "both" })
		playing.add(flight)
		flight.finished.then(() => {
			playing.delete(flight)
			figure.remove()
			inTheAir.delete(figure)
			if (isOver) return
			sum = isLast ? points.total : sum + worth
			total.firstChild!.nodeValue = formatPoints(sum)
			roller.play([{ figures: [total], delay: 0, duration: isLast ? LAST_ROLL_MS : ROLL_MS }])
			void play(total, isLast ? LANDS : NUDGE, isLast ? LAND_MS : ROLL_MS).then(() => { if (isLast) end() }, () => {})
		}, () => {})
	}

	const hasVictory = points.victory > 0 && victory !== null
	const run = () => {
		onStart()
		races.forEach((race, nth) => {
			timers.push(setTimeout(() => {
				play(race, HOPS, HOP_MS).catch(() => {})
				play(race.querySelector("b"), WORD, HOP_MS).catch(() => {})
				send(race.querySelector("span") ?? race, points.races[nth], !hasVictory && nth === races.length - 1)
			}, nth * APART_MS))
		})
		if (hasVictory) timers.push(setTimeout(send, races.length * APART_MS + VICTORY_MS, victory, points.victory, true))
	}
	const callOff = afterAnswer(() => {
		for (const name of ENDS) addEventListener(name, end, { capture: true, passive: true })
		timers.push(setTimeout(run, WAIT_MS))
	})
	return end
}
