import { EASE_OUT, canPlay } from "../play"
import "./oguriEats.css"

/**
 * A LONG WAIT (Max). Up for some seconds, the page's loader stops turning, and a carrot
 * comes in along her own line. Four bites, a chew, and the next one is on its way, for as
 * long as the page takes. Nothing waits for her: the page lands in the middle of a carrot and she
 * hops off with what is left of it (oguriLeaves.ts takes `.oguri-eats` along).
 *
 * All of it is in a box over her. The picture under it goes on turning unseen: how long
 * she has been up is read from that turn.
 *
 * The carrot and the open mouth (oguriEats.css) are STAND-INS, not the team's drawings.
 */

/** This long on screen and it is a long wait. */
export const LONG_WAIT_MS = 4000
/** So much of the carrot goes with a bite, in pixels of her 80. */
const BITE = 14
const BITES = 4

const CARROT = `<svg viewBox="0 0 58 24" width="58" height="24">
<path d="M40 10 C44 2 51 1 57 3 C53 6 50 8 47 10 Z" fill="#6fb53c"/><path d="M41 12 C47 8 53 9 58 12 C53 15 47 16 41 13 Z" fill="#8fcf4e"/><path d="M40 14 C44 22 51 23 56 20 C52 17 49 15 46 13 Z" fill="#5fa332"/>
<path d="M1.2 13.4 C-.2 12.4 .2 10.6 2 10.2 C12 7.4 24 3.4 35 3.2 C41.5 3.2 44.4 7.4 44.4 12 C44.4 16.8 41.4 20.8 35 20.8 C23 20.6 11 17 1.2 13.4 Z" fill="#f5923e"/>
<path d="M2 13.6 C12 16 26 17 43.4 15.6 C42 18.8 39.4 20.8 35 20.8 C23 20.6 11 17 2 13.6 Z" fill="#e67a2b"/>
<path d="M13 8.2 C14.4 9.2 14.8 10.4 14.6 11.8 M24 5.6 C25.6 7 26.2 8.6 26 10.4 M33 15 C32.6 16.8 31.6 18 30.2 19" fill="none" stroke="#d2691e" stroke-width="1.3" stroke-linecap="round"/></svg>`

const at = (x: number): Keyframe => ({ transform: `translateX(${x}px)` })

/** Sits her down at once. Returns how to clear it away. */
export function oguriEats(spinner: HTMLImageElement): () => void {
	const her = spinner.parentElement
	const spin = spinner.getAnimations()[0]
	const turn = Number(spin?.effect?.getComputedTiming().duration)
	if (!canPlay() || !her || !(turn > 0)) return () => {}

	const box = document.createElement("div")
	box.className = "oguri-eats"
	box.setAttribute("aria-hidden", "true")
	const [face, mouth, plate] = [document.createElement("img"), document.createElement("i"), document.createElement("div")]
	face.src = spinner.src
	face.alt = ""
	// She is moved to another box to hop off: drawn in that frame too, or there is only a carrot.
	face.decoding = "sync"
	plate.className = "oguri-eats__plate"
	box.append(face, mouth, plate)
	her.append(box)
	spinner.style.visibility = "hidden"

	let isOver = false
	let timer = 0
	const wait = (ms: number) => new Promise<void>((done) => { timer = window.setTimeout(done, ms) })
	/** Nothing goes on once the page has landed, and the box is somebody else's by then. */
	const eat = async () => {
		// The turn she is in is finished first, a little past upright and back.
		const angle = ((Number(spin?.currentTime ?? 0) % turn) / turn) * 360
		const finish = 200 + (360 - angle) * 2
		face.animate([{ transform: `rotate(${angle}deg)` }, { transform: "rotate(368deg)", offset: 0.75 }, { transform: "rotate(360deg)" }], { duration: finish, easing: "ease-out" })
		await wait(finish + 120)
		while (!isOver) {
			plate.innerHTML = CARROT
			const carrot = plate.firstElementChild as SVGElement
			carrot.animate([{ ...at(110), opacity: 0 }, { opacity: 1, offset: 0.25 }, { ...at(-3), offset: 0.82 }, at(0)], { duration: 460, easing: EASE_OUT })
			await wait(570)
			for (let bite = 1; bite <= BITES && !isOver; bite++) {
				mouth.animate([{ transform: "scale(1, 0.1)", opacity: 1 }, { transform: "scale(1.05, 1.5)", opacity: 1, offset: 0.45 }, { transform: "scale(0.9, 0.1)", opacity: 1 }], { duration: 170, easing: "ease-in-out" })
				await wait(80)
				if (isOver) return
				carrot.animate([at(-(bite - 1) * BITE), { ...at(-bite * BITE - 2), offset: 0.7 }, at(-bite * BITE)], { duration: 130, easing: "ease-in" })
				carrot.style.transform = String(at(-bite * BITE).transform)
				// She bites down: the face gives from the chin and comes back.
				box.animate([{ transform: "none" }, { transform: "scale(1.05, 0.92)", offset: 0.4 }, { transform: "scale(0.985, 1.025)", offset: 0.75 }, { transform: "none" }], { duration: 240, easing: "ease-out" })
				await wait(270)
			}
			if (isOver) return
			carrot.remove()
			// Two chews before the next.
			box.animate([1, 0.955, 1.01, 0.96, 1].map((y) => ({ transform: `scale(${1 + (1 - y) * 0.5}, ${y})` })), { duration: 460, easing: "ease-in-out" })
			await wait(520)
		}
	}
	void eat()
	return () => {
		isOver = true
		window.clearTimeout(timer)
		spinner.style.visibility = ""
		// Hopping off she has it with her.
		if (her.contains(box)) box.remove()
	}
}
