import { useEffect, type RefObject } from "react"
import { onceShown } from "../../motion/play"

/**
 * WHAT THE HOME PAGE PLAYS ONCE A SESSION. A script in index.html names what
 * hasn't played yet in `data-unplayed` on <html> before the first paint (motionStore's
 * test holds the keys together), and home.css does the rest. Here each is counted
 * as played, and its name is taken off once it is over.
 */
export const FIRST_LOOK_KEYS = { steps: "uma-planner-home-steps", carat: "uma-planner-home-carat" }
type Name = keyof typeof FIRST_LOOK_KEYS

const root = () => document.documentElement
const named = () => (root().dataset.unplayed ?? "").split(" ")

function played(name: Name): void {
	try {
		sessionStorage.setItem(FIRST_LOOK_KEYS[name], "1")
	} catch {
		// Blocked storage: index.html couldn't ask either, so nothing was named.
	}
}

/** Over, or its page has gone: what is left of it is how the page looks. */
function takeOff(name: Name): void {
	const left = named().filter((one) => one !== name).join(" ")
	if (left) root().dataset.unplayed = left
	else delete root().dataset.unplayed
}

/** The last picture starts 4 x 140 ms in and takes 340. */
const STEPS_MS = 950

/** The steps draw themselves once half of the list is in view. */
export function useStepsDraw(list: RefObject<HTMLElement | null>): void {
	useEffect(() => {
		const steps = list.current
		if (!steps || !named().includes("steps")) return
		const greys: Node[] = []
		let over = 0
		const done = () => {
			takeOff("steps")
			delete steps.dataset.plays
			for (const grey of greys) grey.parentNode?.removeChild(grey)
		}
		const observer = new IntersectionObserver(([{ isIntersecting }]) => {
			if (!isIntersecting) return
			observer.disconnect()
			played("steps")
			// The picture stays in grey under itself while it is drawn. Made here, not with the page, which would be later for it.
			for (const picture of steps.querySelectorAll(".home-step__icon > svg")) {
				const grey = picture.cloneNode(true) as SVGElement
				grey.classList.add("home-step__grey")
				// Each line of it is 1 long, whatever it is.
				for (const line of picture.children) line.setAttribute("pathLength", "1")
				picture.before(grey)
				greys.push(grey)
			}
			steps.dataset.plays = ""
			over = window.setTimeout(done, STEPS_MS)
		}, { threshold: 0.5 })
		observer.observe(steps)
		return () => {
			observer.disconnect()
			clearTimeout(over)
			if (over) done()
		}
	}, [list])
}

/**
 * The carat falls by itself as the page is first drawn. Opened from another page of the site it waits
 * out of sight (index.html says so) until this one is on the screen, which its layer would make late.
 */
export function useCaratFalls(carat: RefObject<HTMLElement | null>): void {
	useEffect(() => {
		const icon = carat.current
		const waits = named().includes("carat-waits")
		if (!icon || !(waits || named().includes("carat"))) return
		const callOff = waits ? onceShown(() => {
			root().dataset.unplayed = named().map((one) => (one === "carat-waits" ? "carat" : one)).join(" ")
			played("carat")
		}) : () => {}
		if (!waits) played("carat")
		const landed = () => takeOff("carat")
		icon.addEventListener("animationend", landed)
		return () => {
			callOff()
			icon.removeEventListener("animationend", landed)
			// Gone from the page: it doesn't fall again when they come back.
			if (!icon.isConnected) landed()
		}
	}, [carat])
}
