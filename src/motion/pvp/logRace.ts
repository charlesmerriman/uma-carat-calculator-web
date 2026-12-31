import type { PvpRun } from "../../types/pvpRun"
import { EASE_OUT, afterAnswer, canPlay, inWindow } from "../play"
import { fly, type Flight } from "../fly"
import { createRoller } from "../roll"
import "./logRace.css"

/**
 * LOGGING A RACE. The winner's face goes from the cell that says she won to that
 * race's square, and the figures it changes roll. A loss is a small pop. Five
 * won out of five get one pass of light. A player does this eighty times an
 * event, so a tap is over within half a second and the next one never waits.
 *
 * The frame that answers measures everything once, then only holds what will
 * move where it starts (afterAnswer).
 */

const FLIGHT_MS = 300
const LAND_MS = 180
const ROLL_MS = 450
const GLEAM_MS = 400

const roller = createRoller()
let stopLast = () => {}

const slotOf = (run: PvpRun) => `${run.stage} ${run.day} ${run.ticket}`

/** The one race that was logged between two lists of runs, or null: a load, a ticket filled, a race cleared. */
function loggedRace(was: readonly PvpRun[], now: readonly PvpRun[]): { run: PvpRun; race: number; won: boolean } | null {
	const before = new Map(was.map((run) => [slotOf(run), run]))
	const logged = now.flatMap((run) => {
		const old = before.get(slotOf(run))
		if (!old || old === run) return []
		return run.races
			.filter(({ race, winner }) => {
				const had = old.races.find((entry) => entry.race === race)
				return !had || had.winner !== winner
			})
			.map(({ race, winner }) => ({ run, race, won: winner !== null }))
	})
	return logged.length === 1 ? logged[0] : null
}

/** After every draw of the page: roll what a change to the runs changed, and take the rest in as it is. */
export function runsDrawn(page: HTMLElement, was: readonly PvpRun[], now: readonly PvpRun[]): void {
	const figures = [...page.querySelectorAll<HTMLElement>("[data-figure]")]
	if (was === now) {
		roller.learn(figures)
		return
	}
	stopLast()
	const seen = figures.filter((figure) => inWindow(figure.getBoundingClientRect()))
	const logged = loggedRace(was, now)
	const row = logged && page.querySelector(`[data-run="${logged.run.day}-${logged.run.ticket}"]`)
	const squares = row?.querySelector<HTMLElement>("[data-pips]")
	const square = logged && squares?.children[logged.race - 1]
	const cell = logged && row?.querySelector(`[data-race="${logged.race}"] [aria-pressed="true"]`)
	const boxes = square && cell ? { from: cell.getBoundingClientRect(), to: square.getBoundingClientRect() } : null
	// On a phone the squares are often scrolled up behind the page's tabs: the cell answers by itself.
	const isSeen = boxes && square?.contains(document.elementFromPoint(boxes.to.x + boxes.to.width / 2, boxes.to.y + boxes.to.height / 2))

	roller.play([{ figures: seen, delay: 0, duration: ROLL_MS }])
	roller.learn(figures)
	if (!canPlay() || !logged || !squares || !boxes || !(square instanceof HTMLElement)) return
	const answers = isSeen ? square : cell?.firstElementChild
	if (!(answers instanceof HTMLElement) || (!isSeen && !logged.won)) return

	const { from, to } = boxes
	const flies = isSeen && logged.won && inWindow(from)
	const small = isSeen ? (logged.won ? "scale(1.22)" : "scale(0.6)") : "scale(0.7)"
	const playing: Array<Animation | Flight> = []
	const letGo = () => { answers.style.opacity = answers.style.transform = "" }
	if (flies) answers.style.opacity = "0"
	else answers.style.transform = small

	const land = () => {
		letGo()
		playing.push(isSeen && logged.won
			? answers.animate([{ transform: small }, { transform: "none" }], { duration: LAND_MS, easing: EASE_OUT })
			: answers.animate([{ transform: small }, { transform: "scale(1.13)", offset: 0.6 }, { transform: "none" }], { duration: LAND_MS, easing: "ease-out" }))
		if (!isSeen || logged.run.races.length < squares.children.length || logged.run.races.some(({ winner }) => winner === null)) return
		const gleam = document.createElement("span")
		gleam.className = "log-gleam"
		gleam.setAttribute("aria-hidden", "true")
		const light = document.createElement("b")
		gleam.append(light)
		squares.append(gleam)
		// From just off one end to just off the other: further out it would be moving with nothing to see.
		const pass = light.animate([{ transform: "translateX(-65%)" }, { transform: "translateX(65%)" }], { duration: GLEAM_MS, delay: LAND_MS, easing: "ease-in-out", fill: "both" })
		const gone = () => gleam.remove()
		pass.finished.then(gone, gone)
		playing.push(pass)
	}
	let isOver = false
	const callOff = afterAnswer(() => {
		if (!flies) return land()
		const start = new DOMRect(from.x + (from.width - to.width) / 2, from.y + (from.height - to.height) / 2, to.width, to.height)
		// Out of sight itself while the copy is made of it, which mustn't be.
		square.style.opacity = ""
		const flight = fly(square, start, to, { duration: FLIGHT_MS, lift: 28 })
		if (!flight) return land()
		square.style.opacity = "0"
		playing.push(flight)
		// The copy hangs over the page and not on it.
		addEventListener("scroll", stop, { capture: true, once: true, passive: true })
		void flight.done.then(() => { if (!isOver) land() })
	})
	const stop = () => {
		isOver = true
		callOff()
		letGo()
		for (const one of playing) if ("stop" in one) one.stop(); else one.cancel()
		removeEventListener("scroll", stop, true)
	}
	stopLast = stop
}
