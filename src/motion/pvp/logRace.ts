import type { PvpRun } from "../../types/pvpRun"
import { EASE_OUT, MOVE_MS, afterAnswer, canPlay, inWindow } from "../play"
import { fly, type Flight } from "../fly"
import { createRoller } from "../roll"
import { dayDrawn, dayGone } from "./dayPays"
import { squaresDrawn, turnOver, type Arrived } from "./racesArrive"
import "./logRace.css"

/**
 * LOGGING A RACE. The winner's face goes from the cell that says she won to that
 * race's square, and every figure it changes rolls as she lands: the page marks
 * them all (`Figure` in RunsView), and the ones in the window turn together. What
 * a race adds beside them (`data-beside`, `data-pay`) comes with them. A loss is a
 * small pop, and nothing waits. Five won out of five get one pass of light. A
 * player does this eighty times an event, so the next tap never waits either.
 * What a whole day pays is dayPays.ts.
 *
 * A race that nobody tapped came in by itself, and its square turns over
 * (racesArrive.ts), with the same figures after it.
 *
 * The frame that answers measures everything once, then only holds what will
 * move where it starts (afterAnswer).
 */

const FLIGHT_MS = 300
const LAND_MS = 180
/** The flight starts a frame or so after the press, and the figures turn as it lands. */
const LANDS_MS = FLIGHT_MS + 32
const GLEAM_MS = 400

const roller = createRoller()
/** What stood beside a figure at an earlier draw: only a new one comes in. */
const known = new WeakSet<Element>()
let stopLast = () => {}

const slotOf = (run: PvpRun) => `${run.stage} ${run.day} ${run.ticket}`

/** What a run says. Read again from the server it is the same one, saved at another time. */
const saysOf = (run: PvpRun | undefined) => JSON.stringify(run && { ...run, updated_at: "" })

/** The runs that are not what they were. */
function changedRuns(was: readonly PvpRun[], now: readonly PvpRun[]): Array<{ run: PvpRun; old: PvpRun | undefined }> {
	const before = new Map(was.map((run) => [slotOf(run), run]))
	return now.flatMap((run) => {
		const old = before.get(slotOf(run))
		return old !== run && saysOf(old) !== saysOf(run) ? [{ run, old }] : []
	})
}

interface Logged {
	run: PvpRun
	race: number
	won: boolean
}

/** The races that say something else now, in the order they were run. Not one that was cleared. */
function loggedRaces(changed: ReturnType<typeof changedRuns>, isNew: boolean): Logged[] {
	return changed.flatMap(({ run, old }) => {
		if (!old && !isNew) return []
		return run.races
			.filter(({ race, winner }) => {
				const had = old?.races.find((entry) => entry.race === race)
				return !had || had.winner !== winner
			})
			.map(({ race, winner }) => ({ run, race, won: winner !== null }))
	}).sort((one, other) => orderOf(one) - orderOf(other))
}
const orderOf = ({ run, race }: Logged) => (run.day ?? 9) * 100 + (run.ticket ?? 9) * 10 + race

/** What a race put beside its ticket's figures comes up with them. It is there from the first frame, out of sight. */
function comeIn(added: HTMLElement[], delay: number): void {
	for (const one of added) one.style.opacity = "0"
	afterAnswer(() => {
		for (const one of added) {
			one.style.opacity = ""
			one.animate([{ opacity: 0, transform: "translateY(6px)" }, { opacity: 1, transform: "none" }], { duration: MOVE_MS, delay, easing: EASE_OUT, fill: "backwards" })
		}
	})
}

/** The page is gone: nothing goes on without it. */
export function runsGone(): void {
	stopLast()
	dayGone()
	roller.stop()
}

/** After every draw of the page: roll what a change to the runs changed, and take the rest in as it is. `isTapped`: the player just logged it here. */
export function runsDrawn(page: HTMLElement, was: readonly PvpRun[], now: readonly PvpRun[], isTapped: boolean): void {
	squaresDrawn(page)
	const figures = [...page.querySelectorAll<HTMLElement>("[data-figure]")]
	const beside = [...page.querySelectorAll<HTMLElement>("[data-run] :is([data-beside], [data-pay])")]
	const added = beside.filter((one) => !known.has(one))
	for (const one of added) known.add(one)
	const changed = was === now ? [] : changedRuns(was, now)
	// One cleared or added is a change too, though no run that is here now was another one.
	if (changed.length === 0 && was.length === now.length) {
		roller.learn(figures)
		dayDrawn(page)
		return
	}
	stopLast()
	dayDrawn(page, changed.length === 1 ? changed[0].run : null)
	const seen = figures.filter((figure) => inWindow(figure.getBoundingClientRect()))
	const races = loggedRaces(changed, !isTapped)
	if (!isTapped && races.length > 0 && canPlay()) {
		const arrived = races.flatMap(({ run, race }): Arrived[] => {
			const row = page.querySelector<HTMLElement>(`[data-run="${run.day}-${run.ticket}"]`)
			return row ? [{ row, race }] : []
		})
		const { shownAt, stop } = turnOver(arrived, afterAnswer)
		stopLast = stop
		// A ticket's own count goes with its squares, the day's and the event's with the last one.
		const last = Math.max(0, ...shownAt.values())
		const due = (piece: Element) => shownAt.get(piece.closest<HTMLElement>("[data-run]")!) ?? last
		roller.play(seen.map((figure) => ({ figures: [figure], delay: due(figure) })))
		roller.learn(figures)
		for (const one of added) if (shownAt.size > 0) comeIn([one], due(one))
		return
	}
	const logged = races.length === 1 ? races[0] : null
	const row = logged && page.querySelector(`[data-run="${logged.run.day}-${logged.run.ticket}"]`)
	const squares = row?.querySelector<HTMLElement>("[data-pips]")
	const square = logged && squares?.children[logged.race - 1]
	const cell = logged && row?.querySelector(`[data-race="${logged.race}"] [aria-pressed="true"]`)
	const boxes = square && cell ? { from: cell.getBoundingClientRect(), to: square.getBoundingClientRect() } : null
	// On a phone the squares are often scrolled up behind the page's tabs: the cell answers by itself.
	const isSeen = boxes && square?.contains(document.elementFromPoint(boxes.to.x + boxes.to.width / 2, boxes.to.y + boxes.to.height / 2))

	const flies = !!logged?.won && !!boxes && !!isSeen && inWindow(boxes.from)
	const lands = flies ? LANDS_MS : 0

	roller.play([{ figures: seen, delay: lands }])
	roller.learn(figures)
	if (!canPlay() || !logged) return
	const comes = added.filter((one) => row?.contains(one))
	if (comes.length > 0) comeIn(comes, lands)
	if (!squares || !boxes || !(square instanceof HTMLElement)) return
	const answers = isSeen ? square : cell?.firstElementChild
	if (!(answers instanceof HTMLElement) || (!isSeen && !logged.won)) return

	const { from, to } = boxes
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
